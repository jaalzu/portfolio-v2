// dot-field.ts
// Campo de dots reactivo (hover + click + arrastre), variante "Desfasado":
// cada columna cambia a saltos, en su propio momento.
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

export interface DotFieldOptions {
  /** Separación entre dots en px. Más chico = más denso. */
  cell?: number;
  /** Radio de influencia del cursor en px. */
  radius?: number;
  /** Zona invisible alrededor del campo donde el hover ya empieza a entrar. */
  margin?: number;
  /** Cuadros por segundo del cambio a saltos. Más alto = más dinámico. */
  fps?: number;
  /** true: las ondas del click se dibujan como una capa encima y no mueven los dots de fondo. */
  overlay?: boolean;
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
  const fps = Number(root.dataset.fps) || opts.fps || 10;
  const overlay =
    root.dataset.overlay != null
      ? root.dataset.overlay === "true"
      : (opts.overlay ?? false);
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
  let strength = 0;
  let target = 0;
  let armed = true;
  let lastEntry = -10;
  let hasPos = false;
  const ripples: Ripple[] = [];

  // presionar + arrastrar
  let pressed = false;
  let press = 0;
  const lastTrail: Pt = { x: 0, y: 0 };

  // mantener apretado: todos los dots se juntan en el cursor; al soltar, explotan
  let pressT = 0;
  let gather = 0;
  const blast = { on: false, t0: 0, g0: 0, cx: 0, cy: 0 };

  const readColor = () => {
    const c = getComputedStyle(canvas).color;
    if (c) color = c;
  };

  const mo = new MutationObserver(readColor);
  mo.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-tint", "data-theme", "style"],
  });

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
    const ox = Math.max(r.left - e.clientX, 0, e.clientX - r.right);
    const oy = Math.max(r.top - e.clientY, 0, e.clientY - r.bottom);
    const d = Math.hypot(ox, oy);
    const k = Math.max(0, 1 - d / margin);
    target = k * k * (3 - 2 * k);

    mouse.tx = e.clientX - r.left;
    mouse.ty = e.clientY - r.top;
    if (!hasPos) {
      mouse.x = mouse.tx;
      mouse.y = mouse.ty;
      hasPos = true;
    }

    const now = performance.now() / 1000;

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
    if (e.pointerType !== "mouse") onLeaveWindow();
  };

  function draw(t: number) {
    if (!ctx) return;

    strength += (target - strength) * 0.07;
    if (Math.abs(target - strength) < 0.001) strength = target;
    press += ((pressed ? 1 : 0) - press) * 0.15;
    if (Math.abs((pressed ? 1 : 0) - press) < 0.001) press = pressed ? 1 : 0;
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

    const cols = Math.floor(W / cell);
    const rows = Math.floor(H / cell);
    const ox = (W - cols * cell) / 2 + cell / 2;
    const oy = (H - rows * cell) / 2 + cell / 2;
    const sources: { x: number; y: number; k: number; p: number }[] = [];
    if (strength > 0.005)
      sources.push({ x: mouse.x, y: mouse.y, k: strength, p: press });

    for (let i = 0; i < cols; i++) {
      // Desfasado: cada columna tiene su propio reloj (corrido hasta 1 s)
      // y cambia a `fps` cuadros por segundo.
      const T = Math.floor((t + hash(i, 0, 1)) * fps) / fps;

      for (let j = 0; j < rows; j++) {
        const x = ox + i * cell;
        const y = oy + j * cell;
        const v = noise(i * 0.9, j * 1.3, T * 0.7) * 0.5 + 0.5;
        const l = Math.floor(v * 3.99) / 3; // 4 niveles: 0, 1/3, 2/3, 1

        let s = 0.8 + l * cell * 0.4;
        let a = 0.2 + 0.7 * l;

        let dx = 0;
        let dy = 0;

        // capa de ondas encima (solo si overlay): no toca los dots de fondo
        let os = 0;
        let oa = 0;
        let odx = 0;
        let ody = 0;

        const h9 = hash(i, j, 9);
        if (gather > 0.001) {
          const gi = clamp01(gather * 1.25 - h9 * 0.25);
          dx += (mouse.x - x) * gi * 0.94 + (Math.random() - 0.5) * gi * 2.2;
          dy += (mouse.y - y) * gi * 0.94 + (Math.random() - 0.5) * gi * 2.2;
          s *= 1 - 0.25 * gi;
          a += gi * 0.15;
        }
        if (blast.on) {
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
          const Re = R * (1 + 0.35 * src.p);
          if (d < Re) {
            const k = Math.pow(1 - d / Re, 2) * src.k;
            s += k * (2 + 2.5 * src.p);
            a += k * (0.28 + 0.3 * src.p);
            const n = d || 1;
            let amt = k * 5 * (1 - 2.2 * src.p);
            if (amt < 0) amt = Math.max(amt, -d * 0.85);
            dx += (mx / n) * amt;
            dy += (my / n) * amt;
            if (src.p > 0.01) {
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
            const n = d || 1;
            if (overlay) {
              os += wv * 4;
              oa += wv;
              odx += (rx / n) * wv * 6;
              ody += (ry / n) * wv * 6;
            } else {
              s += wv * 4;
              a += wv;
              dx += (rx / n) * wv * 6;
              dy += (ry / n) * wv * 6;
            }
          }
        }

        a = Math.min(1, a);
        if (a >= 0.03) {
          ctx.globalAlpha = a;
          ctx.beginPath();
          ctx.arc(x + dx, y + dy, Math.max(0.45, s / 2), 0, Math.PI * 2);
          ctx.fill();
        }
        if (oa > 0.03) {
          // dot extra encima, en su lugar de la grilla
          ctx.globalAlpha = Math.min(1, oa);
          ctx.beginPath();
          ctx.arc(
            x + odx,
            y + ody,
            Math.max(0.6, (1.6 + os) / 2),
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
      }
    }
  }

  const loop = (ms: number) => {
    if (visible) {
      if (++frameCount % 30 === 0) readColor();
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
    mo.disconnect();
    document.removeEventListener("pointermove", onMove);
    document.removeEventListener("pointerdown", onDown);
    document.removeEventListener("pointerup", onUp);
    document.removeEventListener("pointercancel", onUp);
    document.documentElement.removeEventListener("pointerleave", onLeaveWindow);
  };
}
