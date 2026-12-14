// dot-field.ts
// Campo de dots reactivo (hover + click + arrastre) con look "en construcción".
// Lee el color de `--color-primary` desde CSS (ver dot-field.css).

type Ripple = { x: number; y: number; t: number; amp: number; life?: number };
type Pt = { x: number; y: number };

const hash = (a: number, b: number, c: number): number => {
  const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return s - Math.floor(s);
};

const noise = (x: number, y: number, t: number): number =>
  (Math.sin(x * 0.35 + t * 0.8) +
    Math.sin(y * 0.5 - t * 0.6) +
    Math.sin((x + y) * 0.22 + t * 0.4)) /
  3;

const smooth = (x: number) => x * x * (3 - 2 * x);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

// interpolación suave que pasa por todos los puntos (Catmull-Rom)
const catmull = (
  p0: number,
  p1: number,
  p2: number,
  p3: number,
  u: number,
): number =>
  0.5 *
  (2 * p1 +
    (-p0 + p2) * u +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u +
    (-p0 + 3 * p1 - 3 * p2 + p3) * u * u * u);

export interface DotFieldOptions {
  /** Separación entre dots en px. Más chico = más denso. */
  cell?: number;
  /** Radio de influencia del cursor en px. */
  radius?: number;
  /** Zona invisible alrededor del campo donde el hover ya empieza a entrar. */
  margin?: number;
}

export function initDotField(
  root: HTMLElement,
  opts: DotFieldOptions = {},
): () => void {
  const canvas = root.querySelector<HTMLCanvasElement>("canvas");
  const ctx = canvas?.getContext("2d");
  if (!canvas || !ctx) return () => {};

  const cell = Number(root.dataset.cell) || opts.cell || 8;
  const R = Number(root.dataset.radius) || opts.radius || 70;
  const margin = Number(root.dataset.margin) || opts.margin || 56;
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  let W = 0;
  let H = 0;
  let dpr = 1;
  let color = "#6d5efc";
  let frameCount = 0;
  let raf = 0;
  let visible = true;

  // cursor suavizado + intensidad que entra/sale con ease
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  let strength = 0; // intensidad actual (0..1), se acerca sola a `target`
  let target = 0; // intensidad objetivo según la distancia al campo
  let armed = true; // una "entrada" por visita
  let lastEntry = -10;
  let hasPos = false;
  const ripples: Ripple[] = [];

  // presionar + arrastrar
  let pressed = false;
  let press = 0; // 0..1 con ease
  const lastTrail: Pt = { x: 0, y: 0 };

  // mantener apretado: todos los dots se juntan en el cursor; al soltar, explotan
  let pressT = 0;
  let gather = 0; // 0..1: cuánto se juntaron
  const blast = { on: false, t0: 0, g0: 0, cx: 0, cy: 0 };

  // cursor fantasma: aparece solo, deambula por el campo y hace "bum" (click)
  const ambient = root.dataset.ambient !== "false" && !reduceMotion;
  const ghost = {
    pts: [] as Pt[],
    t0: 0,
    dur: 8,
    on: false,
    clicked: false,
  };
  let scheduled = false;
  let nextGhost = 0;

  const readColor = () => {
    const c = getComputedStyle(canvas).color;
    if (c) color = c;
  };

  const resize = () => {
    dpr = window.devicePixelRatio || 1;
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    canvas.width = Math.max(1, Math.floor(W * dpr));
    canvas.height = Math.max(1, Math.floor(H * dpr));
    readColor();
    if (reduceMotion) draw(performance.now() / 1000);
  };

  const onMove = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    // distancia del cursor al rectángulo (0 si está adentro)
    const ox = Math.max(r.left - e.clientX, 0, e.clientX - r.right);
    const oy = Math.max(r.top - e.clientY, 0, e.clientY - r.bottom);
    const d = Math.hypot(ox, oy);
    const k = Math.max(0, 1 - d / margin);
    target = k * k * (3 - 2 * k); // smoothstep

    mouse.tx = e.clientX - r.left;
    mouse.ty = e.clientY - r.top;
    if (!hasPos) {
      mouse.x = mouse.tx;
      mouse.y = mouse.ty;
      hasPos = true;
    }

    const now = performance.now() / 1000;

    // arrastrando: va dejando ondas cortas a su paso
    if (pressed) {
      const dd = Math.hypot(mouse.tx - lastTrail.x, mouse.ty - lastTrail.y);
      if (dd > 18) {
        lastTrail.x = mouse.tx;
        lastTrail.y = mouse.ty;
        ripples.push({
          x: mouse.tx,
          y: mouse.ty,
          t: now,
          amp: 0.28,
          life: 0.9,
        });
        if (ripples.length > 40) ripples.shift();
      }
    }

    if (target > 0.5 && armed && now - lastEntry > 1.5) {
      armed = false;
      lastEntry = now;
    }
    if (target === 0) {
      armed = true;
      hasPos = false;
    }
    if (reduceMotion) draw(now);
  };

  const onLeaveWindow = () => {
    target = 0;
    armed = true;
    hasPos = false;
  };

  const onDown = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    const inside =
      e.clientX >= r.left &&
      e.clientX <= r.right &&
      e.clientY >= r.top &&
      e.clientY <= r.bottom;
    if (!inside) return;
    onMove(e);
    pressed = true;
    pressT = performance.now() / 1000;
    lastTrail.x = e.clientX - r.left;
    lastTrail.y = e.clientY - r.top;
    ripples.push({
      x: lastTrail.x,
      y: lastTrail.y,
      t: performance.now() / 1000,
      amp: 1,
    });
    if (reduceMotion) draw(performance.now() / 1000);
  };

  const onUp = (e: PointerEvent) => {
    if (
      pressed &&
      !reduceMotion &&
      e.type !== "pointercancel" &&
      gather > 0.12
    ) {
      // soltar tras mantener apretado: pum, explotan
      const now = performance.now() / 1000;
      blast.on = true;
      blast.t0 = now;
      blast.g0 = gather;
      blast.cx = mouse.x;
      blast.cy = mouse.y;
      ripples.push({ x: mouse.x, y: mouse.y, t: now, amp: 1 });
      gather = 0;
    }
    pressed = false;
    // en touch no hay hover: al soltar, el efecto se va solo
    if (e.pointerType !== "mouse") onLeaveWindow();
  };

  // recorrido del fantasma: entra por un costado, deambula y termina donde hace el click
  const startGhost = (t: number) => {
    const ltr = Math.random() < 0.5;
    const pts: Pt[] = [
      { x: ltr ? -R * 0.4 : W + R * 0.4, y: Math.random() * H },
    ];
    const wander = 4 + Math.floor(Math.random() * 2); // 4 o 5 paradas
    for (let n = 0; n < wander; n++) {
      pts.push({
        x: W * (0.08 + Math.random() * 0.84),
        y: H * (0.1 + Math.random() * 0.8),
      });
    }
    pts.push({
      x: W * (0.15 + Math.random() * 0.7),
      y: H * (0.2 + Math.random() * 0.6),
    });
    ghost.pts = pts;
    ghost.dur = 1.6 * (pts.length - 1);
    ghost.t0 = t;
    ghost.on = true;
    ghost.clicked = false;
  };

  function draw(t: number) {
    if (!ctx) return;

    // easing de entrada/salida: nada aparece de golpe
    strength += (target - strength) * 0.07;
    if (Math.abs(target - strength) < 0.001) strength = target;
    press += ((pressed ? 1 : 0) - press) * 0.15;
    if (Math.abs((pressed ? 1 : 0) - press) < 0.001) press = pressed ? 1 : 0;
    // se va juntando de a poco mientras se mantiene apretado
    gather =
      pressed && !reduceMotion ? smooth(clamp01((t - pressT - 0.12) / 1.2)) : 0;
    mouse.x += (mouse.tx - mouse.x) * 0.12;
    mouse.y += (mouse.ty - mouse.y) * 0.12;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = color;

    for (let k = ripples.length - 1; k >= 0; k--) {
      if (t - ripples[k].t > (ripples[k].life ?? 1.8)) ripples.splice(k, 1);
    }
    if (blast.on && t - blast.t0 > 2) blast.on = false;

    // --- cursor fantasma, de vez en cuando ---
    let gx = 0;
    let gy = 0;
    let gk = 0;
    if (ambient) {
      if (!scheduled) {
        scheduled = true;
        nextGhost = t + 4;
      }
      const idle = strength < 0.05; // si hay un mouse real, no molesta

      if (ghost.on) {
        const p = (t - ghost.t0) / ghost.dur;
        if (p >= 1 || !idle) {
          ghost.on = false;
          nextGhost = t + 9 + Math.random() * 6;
        } else {
          const segs = ghost.pts.length - 1;
          const f = Math.min(p, 0.9999) * segs;
          const si = Math.floor(f);
          const u0 = f - si;
          // se frena un poco en cada parada, como una mano
          const u = 0.55 * u0 + 0.45 * smooth(u0);
          const P = ghost.pts;
          const a0 = P[Math.max(si - 1, 0)];
          const a1 = P[si];
          const a2 = P[si + 1];
          const a3 = P[Math.min(si + 2, segs)];
          gx = catmull(a0.x, a1.x, a2.x, a3.x, u);
          gy = catmull(a0.y, a1.y, a2.y, a3.y, u) + Math.sin(p * 18) * 2.5;
          gk = Math.min(1, p / 0.1, (1 - p) / 0.12) * 0.9;
          if (!ghost.clicked && p > 0.8) {
            // el "bum" del click, después de pasear
            ghost.clicked = true;
            ripples.push({ x: gx, y: gy, t, amp: 0.85 });
          }
        }
      } else if (idle && t > nextGhost) {
        startGhost(t);
      }
    }

    const cols = Math.floor(W / cell);
    const rows = Math.floor(H / cell);
    const ox = (W - cols * cell) / 2 + cell / 2;
    const oy = (H - rows * cell) / 2 + cell / 2;
    const flick = Math.floor(t * 5);
    const sources: { x: number; y: number; k: number; p: number }[] = [];
    if (strength > 0.005)
      sources.push({ x: mouse.x, y: mouse.y, k: strength, p: press });
    if (gk > 0.005) sources.push({ x: gx, y: gy, k: gk, p: 0 });

    for (let i = 0; i < cols; i++) {
      const fx = i / cols;
      // se deshace hacia la derecha
      const fade = Math.min(1, fx * 6 + 0.35) * Math.pow(1 - fx, 0.6);

      for (let j = 0; j < rows; j++) {
        if (hash(i, j, 2) > 0.965) continue; // dead pixels

        const x = ox + i * cell;
        const y = oy + j * cell;
        const v = noise(i * 0.9, j * 1.3, t * 1.1) * 0.5 + 0.5;

        let s = Math.max(0.8, (v - 0.1) * cell * 0.5);
        // base bien visible
        let a = (0.5 + 0.5 * v) * (fade + 0.3);
        if (hash(i, j, flick) < 0.04) a *= 0.35;

        let dx = 0;
        let dy = 0;

        const h9 = hash(i, j, 9); // cada dot tiene su propio ritmo
        if (gather > 0.001) {
          // todos tiran hacia el cursor y se amontonan
          const gi = clamp01(gather * 1.25 - h9 * 0.25);
          dx += (mouse.x - x) * gi * 0.94 + (Math.random() - 0.5) * gi * 2.2;
          dy += (mouse.y - y) * gi * 0.94 + (Math.random() - 0.5) * gi * 2.2;
          s *= 1 - 0.25 * gi;
          a += gi * 0.15;
        }
        if (blast.on) {
          // explosión: salen disparados, se pasan de su lugar y vuelven
          const age = t - blast.t0;
          const tau = age * (0.85 + 0.3 * h9);
          const g0i = clamp01(blast.g0 * 1.25 - h9 * 0.25);
          const f = Math.exp(-3.2 * tau) * Math.cos(7 * tau);
          dx += (blast.cx - x) * g0i * 0.94 * f;
          dy += (blast.cy - y) * g0i * 0.94 * f;
          s += Math.max(0, -f) * g0i * 3;
          a += g0i * 0.35 * Math.exp(-4 * age);
        }

        for (const src of sources) {
          const mx = x - src.x;
          const my = y - src.y;
          const d = Math.hypot(mx, my);
          const Re = R * (1 + 0.35 * src.p); // al presionar, abarca más
          if (d < Re) {
            const k = Math.pow(1 - d / Re, 2) * src.k;
            s += k * (2 + 2.5 * src.p);
            a += k * (0.28 + 0.3 * src.p);
            const n = d || 1;
            // hover: empuja. Presionado: atrae hacia el cursor (sin pasarse)
            let amt = k * 5 * (1 - 2.2 * src.p);
            if (amt < 0) amt = Math.max(amt, -d * 0.85);
            dx += (mx / n) * amt;
            dy += (my / n) * amt;
            if (src.p > 0.01) {
              // temblor al apretar
              dx += (Math.random() - 0.5) * k * src.p * 2.5;
              dy += (Math.random() - 0.5) * k * src.p * 2.5;
            }
          }
        }

        for (const r of ripples) {
          const age = t - r.t;
          const life = r.life ?? 1.8;
          const rx = x - r.x;
          const ry = y - r.y;
          const d = Math.hypot(rx, ry);
          const q = (d - age * 220) / 18;
          const wv = Math.exp(-q * q) * Math.max(0, 1 - age / life) * r.amp;
          if (wv > 0.01) {
            s += wv * 4;
            a += wv;
            const n = d || 1;
            dx += (rx / n) * wv * 6;
            dy += (ry / n) * wv * 6;
          }
        }

        a = Math.min(1, a);
        if (a < 0.03) continue;

        ctx.globalAlpha = a;
        ctx.beginPath();
        ctx.arc(x + dx, y + dy, Math.max(0.45, s / 2), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const loop = (ms: number) => {
    if (visible) {
      if (++frameCount % 30 === 0) readColor(); // sigue cambios de tema
      draw(ms / 1000);
    }
    raf = requestAnimationFrame(loop);
  };

  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
  });
  io.observe(canvas);

  // se escucha en document: así el hover "viene de antes" de tocar el campo
  document.addEventListener("pointermove", onMove, { passive: true });
  document.addEventListener("pointerdown", onDown, { passive: true });
  document.addEventListener("pointerup", onUp, { passive: true });
  document.addEventListener("pointercancel", onUp, { passive: true });
  document.documentElement.addEventListener("pointerleave", onLeaveWindow);

  resize();
  if (!reduceMotion) raf = requestAnimationFrame(loop);

  return () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
    io.disconnect();
    document.removeEventListener("pointermove", onMove);
    document.removeEventListener("pointerdown", onDown);
    document.removeEventListener("pointerup", onUp);
    document.removeEventListener("pointercancel", onUp);
    document.documentElement.removeEventListener("pointerleave", onLeaveWindow);
  };
}
