/**
 * polaroid-wall.ts
 * Scroll horizontal con la rueda del mouse, con inercia y bucle sin saltos.
 * Las polaroids cuelgan de su pinza y se balancean como péndulos al moverse la tira.
 * Se importa desde PolaroidWall.astro.
 */

// ---- sensación del balanceo (tocá acá) ----
const W0 = 7; // frecuencia natural (rad/s): más alto = oscila más rápido
const ZETA = 0.52; // amortiguación: más alto = se frena antes
const SWAY = 0.12; // cuánto la sacude el cambio de velocidad (inercia)
const LEAN = 0.0001; // cuánto se inclina hacia atrás mientras la tira se mueve
const MAX = 0.21; // ángulo máximo en radianes (~15°): "levemente"
const L = 120; // largo del péndulo en px

function initPolaroidWall() {
  document.querySelectorAll<HTMLElement>("[data-pwall]").forEach((wall) => {
    if (wall.dataset.ready) return;
    wall.dataset.ready = "1";

    const stage = wall.querySelector<HTMLElement>(".pwall__stage")!;
    const track = wall.querySelector<HTMLElement>("[data-track]")!;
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
    addEventListener("resize", render);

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
