// useWireGlobe.ts
import { useEffect, useRef, type RefObject } from "react";
import {
  DOT_STEP,
  buildDots,
  clamp,
  drawGlobe,
  easeInOut,
  makeRoute,
  type Mark,
  type Route,
  type View,
} from "./globe-render";
import {
  ME,
  NEAR_KM,
  haversineKm,
  pointBetween,
  type Palette,
  type Visitor,
} from "./globe-utils";

const FOCUS = 0.5; // 0 = Chaco, 0.5 = punto medio, 1 = visitante
const INTRO_MS = 1800;

interface Args {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  meRef: RefObject<HTMLElement | null>;
  userRef: RefObject<HTMLElement | null>;
  palette: Palette | null;
  visitor: Visitor | null;
}

/** "me" lleva la bandera centrada; "user" lleva el pin con la punta en el punto */
const ANCHOR: Record<Mark["id"], string> = {
  me: "-50%, -50%",
  user: "-50%, -100%",
};

const isArgentina = (point: { lat: number; lng: number } | null) =>
  point !== null &&
  point.lat >= -55 &&
  point.lat <= -21 &&
  point.lng >= -74 &&
  point.lng <= -53;

export function useWireGlobe({
  canvasRef,
  meRef,
  userRef,
  palette,
  visitor,
}: Args) {
  // lo último, sin re-crear el efecto de setup
  const latest = useRef({ palette, visitor });
  latest.current = { palette, visitor };

  const api = useRef({ arrive: () => {}, schedule: () => {} });

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

    const view: View = { yaw: -ME.lng, pitch: clamp(-ME.lat, -75, 75) };
    const dots = buildDots(DOT_STEP);
    let route: Route | null = null;
    let progress = 0;
    let inView = false;
    let introStarted = false;
    let touched = false;
    let alive = true;
    let size = 0;
    let dpr = 1;

    const els = { me: meRef, user: userRef };
    const place = (m: Mark) => {
      const el = els[m.id].current;
      if (!el) return;
      const argentinaNudge =
        m.id === "user" && isArgentina(latest.current.visitor)
          ? " translateY(3px)"
          : "";
      el.style.transform = `translate(${m.x}px, ${m.y}px) translate(${ANCHOR[m.id]})${argentinaNudge}`;
      el.style.opacity = m.visible ? "1" : "0";
    };

    const draw = () => {
      const pal = latest.current.palette;
      if (!pal || !size) return;
      drawGlobe(ctx, {
        size,
        dpr,
        view,
        palette: pal,
        route,
        progress,
        dots,
      }).forEach(place);
      canvas.style.opacity = "1";
    };

    let pending = 0;
    const schedule = () => {
      if (pending) return;
      pending = requestAnimationFrame(() => {
        pending = 0;
        draw();
      });
    };

    const tween = (ms: number, delay: number, step: (k: number) => void) => {
      const t0 = performance.now() + delay;
      const loop = (now: number) => {
        if (!alive) return;
        const k = clamp((now - t0) / ms, 0, 1);
        step(k);
        draw();
        if (k < 1) requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    };

    // El recorrido se anima una vez: hay visitante Y la card está en pantalla
    const tryIntro = () => {
      if (!route || !inView || introStarted) return;
      introStarted = true;
      if (reduce) {
        progress = 1;
        schedule();
        return;
      }
      tween(INTRO_MS, 300, (k) => (progress = easeInOut(k)));
    };

    const arrive = () => {
      const v = latest.current.visitor;
      if (!v) return;
      const near = haversineKm(ME, v) < NEAR_KM;
      route = near ? null : makeRoute(v);
      progress = 0;
      introStarted = false;

      if (!touched) {
        const f = near ? ME : pointBetween(ME, v, FOCUS);
        const to = { yaw: -f.lng, pitch: clamp(-f.lat, -75, 75) };
        const from = { ...view };
        const dYaw = ((to.yaw - from.yaw + 540) % 360) - 180; // camino corto
        if (reduce) {
          Object.assign(view, to);
        } else {
          tween(900, 0, (k) => {
            if (touched) return;
            const e = easeInOut(k);
            view.yaw = from.yaw + dYaw * e;
            view.pitch = from.pitch + (to.pitch - from.pitch) * e;
          });
        }
      }
      tryIntro();
      schedule();
    };
    api.current = { arrive, schedule };

    const resize = () => {
      const w = canvas.clientWidth;
      if (!w) return;
      size = w;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = canvas.height = Math.round(w * dpr);
      schedule();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();

    const io = new IntersectionObserver(
      ([e]) => {
        inView = e.isIntersecting;
        if (inView) tryIntro();
      },
      { threshold: 0.3 },
    );
    io.observe(canvas);

    // Drag: único movimiento manual
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    const down = (e: PointerEvent) => {
      dragging = touched = true;
      lastX = e.clientX;
      lastY = e.clientY;
      canvas.style.cursor = "grabbing";
    };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      view.yaw += (e.clientX - lastX) * 0.35;
      view.pitch = clamp(view.pitch - (e.clientY - lastY) * 0.35, -75, 75);
      lastX = e.clientX;
      lastY = e.clientY;
      schedule();
    };
    const up = () => {
      dragging = false;
      canvas.style.cursor = "grab";
    };
    canvas.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerup", up, { passive: true });
    window.addEventListener("pointercancel", up, { passive: true });

    arrive(); // si el visitante ya estaba resuelto (cache)

    return () => {
      alive = false;
      if (pending) cancelAnimationFrame(pending);
      io.disconnect();
      ro.disconnect();
      canvas.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [canvasRef, meRef, userRef]);

  useEffect(() => api.current.arrive(), [visitor]);
  useEffect(() => api.current.schedule(), [palette]);
}
