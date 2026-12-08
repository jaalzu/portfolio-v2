/**
 * polaroid-wall.ts
 * Scroll horizontal con la rueda del mouse, con inercia y bucle sin saltos.
 * Las polaroids cuelgan de su pinza y se balancean como péndulos al moverse la tira.
 * Luces navideñas de un solo color (--light) con secuencias; el botón las rota.
 * Se importa desde PolaroidWall.astro.
 */

// ---- sensación del balanceo (tocá acá) ----
const W0 = 7; // frecuencia natural (rad/s): más alto = oscila más rápido
const ZETA = 0.52; // amortiguación: más alto = se frena antes
const SWAY = 0.12; // cuánto la sacude el cambio de velocidad (inercia)
const LEAN = 0.0001; // cuánto se inclina hacia atrás mientras la tira se mueve
const MAX = 0.21; // ángulo máximo en radianes (~15°): "levemente"
const L = 120; // largo del péndulo en px

// ---- luces ----
const GROUP = 12; // los patrones se repiten cada 12 focos (divisible por 2, 3, 4, 6)
const BULBS_PER_PHOTO = 2; // focos por foto (aprox.; se redondea a múltiplos de GROUP)

type Preset = { es: string; en: string; anim: string };
const PRESETS: Preset[] = [
  { es: "Fija", en: "Steady", anim: "steady" },
  { es: "Persecución", en: "Chase", anim: "chase" },
  { es: "Alternadas", en: "Alternate", anim: "alt" },
  { es: "Ola", en: "Wave", anim: "wave" },
  { es: "Respirar", en: "Breathe", anim: "breathe" },
  { es: "Parpadeo", en: "Blink", anim: "blink" },
  { es: "Titilar", en: "Twinkle", anim: "twinkle" },
];

function initPolaroidWall() {
  document.querySelectorAll<HTMLElement>("[data-pwall]").forEach((wall) => {
    if (wall.dataset.ready) return;
    wall.dataset.ready = "1";

    const stage = wall.querySelector<HTMLElement>(".pwall__stage")!;
    const track = wall.querySelector<HTMLElement>("[data-track]")!;
    const string = wall.querySelector<HTMLElement>(".pwall__string")!;
    const btn = wall.querySelector<HTMLButtonElement>("[data-lights-btn]");
    const power = wall.querySelector<HTMLButtonElement>("[data-lights-power]");
    const powerText = wall.querySelector<HTMLElement>("[data-power-text]");
    const items = track.querySelectorAll(".pwall__item");
    const repeat = Number(wall.dataset.repeat) || 4;
    const per = items.length / repeat;

    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

    // un péndulo por polaroid; cada una con frecuencia apenas distinta
    // para que no se muevan todas al unísono
    const polas = [...track.querySelectorAll<HTMLElement>(".pwall__polaroid")];
    const sim = polas.map((_, i) => ({
      th: 0, // ángulo
      w: 0, // velocidad angular
      f: 0.88 + 0.24 * ((i * 0.6180339) % 1),
    }));

    let target = 0;
    let current = 0;
    let raf = 0;

    // estado para estimar velocidad y aceleración de la tira
    let last = 0;
    let prevCur = 0;
    let prevV = 0;
    let accS = 0;

    // ancho de un ciclo completo (un set de fotos)
    const cycle = () => {
      const first = items[0] as HTMLElement;
      const second = items[1] as HTMLElement | undefined;
      const step = second
        ? second.offsetLeft - first.offsetLeft
        : first.offsetWidth;
      return step * per;
    };

    // ---------- luces ----------
    let preset = 0;
    let on = true;
    let builtKey = "";

    const applyPreset = () => {
      const p = PRESETS[preset];
      wall.dataset.lights = on ? p.anim : "off";
      if (btn) {
        btn.setAttribute(
          "aria-label",
          `Secuencia / Sequence: ${p.es} / ${p.en}`,
        );
      }
      if (power) {
        power.setAttribute("aria-label", on ? "Off" : "On");
        power.setAttribute("aria-pressed", String(on));
      }
      if (powerText) powerText.textContent = on ? "Off" : "On";
    };

    const buildBulbs = () => {
      const c = cycle();
      const first = items[0] as HTMLElement;
      const pin0 = first.offsetLeft + first.offsetWidth / 2;
      // cantidad por ciclo: múltiplo de GROUP para que el bucle no tenga costura
      const count = Math.max(
        GROUP,
        Math.round((per * BULBS_PER_PHOTO) / GROUP) * GROUP,
      );
      const sp = c / count;
      const total = track.offsetWidth;

      // si nada cambió, no reconstruimos (así no se reinician las animaciones)
      const key = `${sp.toFixed(2)}|${total}`;
      if (key === builtKey) return;
      builtKey = key;

      const kMin = Math.floor(-pin0 / sp - 0.5);
      const kMax = Math.ceil((total - pin0) / sp);

      string.textContent = "";
      const frag = document.createDocumentFragment();

      for (let k = kMin; k <= kMax; k++) {
        const x = pin0 + (k + 0.5) * sp; // justo entre pinzas
        if (x < 0 || x > total) continue;
        const idx = ((k % GROUP) + GROUP) % GROUP;
        const el = document.createElement("i");
        el.className = "pwall__bulb";
        el.style.left = `${x}px`;
        el.style.setProperty("--ph", (idx / GROUP).toFixed(4)); // fase 0..1
        el.style.setProperty("--p", String(idx % 2)); // paridad
        el.style.setProperty("--r", ((idx * 0.618034) % 1).toFixed(3)); // "azar" estable
        el.innerHTML = '<b class="pwall__glass"></b>';
        frag.appendChild(el);
      }
      string.appendChild(frag);
    };

    btn?.addEventListener("click", () => {
      preset = (preset + 1) % PRESETS.length;
      on = true;
      applyPreset();
    });

    power?.addEventListener("click", () => {
      on = !on;
      applyPreset();
    });

    // ---------- tira ----------
    const render = () => {
      const c = cycle();
      const x = ((current % c) + c) % c;
      track.style.transform = `translateX(${-x}px)`;
    };

    const loop = (now: number) => {
      const dt = last ? Math.min((now - last) / 1000, 1 / 30) : 1 / 60;
      last = now;

      current += (target - current) * 0.12;
      render();

      let live = false;

      if (!reduce) {
        // velocidad y aceleración de la tira (suavizada para que no tiemble)
        const v = (current - prevCur) / dt;
        prevCur = current;
        const a = (v - prevV) / dt;
        prevV = v;
        accS += (a - accS) * 0.35;

        // la pinza se mueve en sentido contrario a `current`
        const vp = -v;
        const ap = -accS;

        for (let i = 0; i < sim.length; i++) {
          const s = sim[i];
          const w0 = W0 * s.f;
          const eq = LEAN * vp; // ángulo de reposo mientras hay "viento"
          const acc =
            -w0 * w0 * (s.th - eq) - 2 * ZETA * w0 * s.w + (SWAY * ap) / L;

          s.w += acc * dt;
          s.th += s.w * dt;

          if (s.th > MAX) {
            s.th = MAX;
            if (s.w > 0) s.w = 0;
          } else if (s.th < -MAX) {
            s.th = -MAX;
            if (s.w < 0) s.w = 0;
          }

          polas[i].style.rotate = `${s.th}rad`;
          if (Math.abs(s.th) > 5e-4 || Math.abs(s.w) > 2e-3) live = true;
        }
      }

      // sigue mientras la tira se mueva o alguna polaroid siga oscilando
      if (Math.abs(target - current) > 0.1 || live) {
        raf = requestAnimationFrame(loop);
      } else {
        raf = 0;
        last = 0;
        sim.forEach((s, i) => {
          s.th = 0;
          s.w = 0;
          polas[i].style.rotate = "0rad";
        });
      }
    };

    render();
    buildBulbs();
    applyPreset();
    addEventListener("resize", () => {
      render();
      buildBulbs();
    });

    // la rueda solo actúa con el mouse encima
    stage.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        target += e.deltaY + e.deltaX;
        if (!raf) {
          last = 0;
          prevCur = current;
          prevV = 0;
          accS = 0;
          raf = requestAnimationFrame(loop);
        }
      },
      { passive: false },
    );
  });
}

initPolaroidWall();
document.addEventListener("astro:page-load", initPolaroidWall);
