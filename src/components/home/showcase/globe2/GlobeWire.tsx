import { useEffect, useRef } from "react";
import {
  geoDistance,
  geoEquirectangular,
  geoGraticule,
  geoInterpolate,
  geoOrthographic,
  geoPath,
  geoRotation,
} from "d3-geo";
import land from "./land.json";
import "../component-card.css";
import "./globe.css";
import "./wire-globe.css";
import GlobeMeta from "./GlobeMeta";
import {
  ME,
  NEAR_KM,
  haversineKm,
  pointBetween,
  usePalette,
  useVisitor,
  type RGB,
  type Visitor,
} from "./globe-utils";

/** Hacia dónde mira al llegar el visitante: 0 = Chaco, 0.5 = punto medio, 1 = visitante */
const FOCUS = 0.5;
/** Duración de la animación del recorrido */
const INTRO_MS = 1800;
/** "dots": puntos de tierra, se ve el otro lado a través del globo
 *  "lines": contornos de continentes + grilla */
const LAND_STYLE: "dots" | "lines" = "dots";
/** Separación entre puntos en grados (menos = más densos) */
const DOT_STEP = 2.4;

const RAD = Math.PI / 180;
const TAU = Math.PI * 2;
const N = 96; // segmentos del arco

const rgba = (c: RGB, a: number) =>
  `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`;
const easeInOut = (x: number) =>
  x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Puntos [lng, lat] sobre tierra, sacados del mismo GeoJSON (sin requests) */
function buildDots(step: number): [number, number][] {
  const W = 720;
  const H = 360;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const cctx = c.getContext("2d", { willReadFrequently: true })!;
  const proj = geoEquirectangular().fitSize([W, H], { type: "Sphere" } as any);
  cctx.fillStyle = "#fff";
  cctx.beginPath();
  geoPath(proj, cctx)(land as any);
  cctx.fill();
  const px = cctx.getImageData(0, 0, W, H).data;
  const out: [number, number][] = [];
  for (let lat = -88; lat <= 88; lat += step) {
    const lngStep = step / Math.max(Math.cos(lat * RAD), 0.1);
    for (let lng = -180; lng < 180; lng += lngStep) {
      const x = Math.floor(((lng + 180) / 360) * W) % W;
      const y = clamp(Math.floor(((90 - lat) / 180) * H), 0, H - 1);
      if (px[(y * W + x) * 4 + 3] > 128) out.push([lng, lat]);
    }
  }
  return out;
}

/** Bandera de Argentina inline: sin requests ni dependencias */
function ArFlag() {
  return (
    <svg className="wire__flag" viewBox="0 0 16 12" aria-hidden="true">
      <rect width="16" height="12" fill="#74acdf" />
      <rect y="4" width="16" height="4" fill="#fff" />
      <circle cx="8" cy="6" r="1.3" fill="#f6b40e" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg
      className="wire__pin"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
}

const graticule = geoGraticule().step([15, 15])();
const A: [number, number] = [ME.lng, ME.lat];

type Route = {
  B: [number, number];
  at: (t: number) => [number, number];
  lift: number;
  /** cantidad de puntos de la línea punteada */
  count: number;
};
const makeRoute = (v: Visitor): Route => {
  const B: [number, number] = [v.lng, v.lat];
  const angle = geoDistance(A, B);
  return {
    B,
    at: geoInterpolate(A, B),
    lift: 0.05 + 0.22 * (angle / Math.PI),
    count: Math.max(8, Math.round(angle * 26)),
  };
};

export default function GlobeWire() {
  const palette = usePalette();
  const paletteRef = useRef(palette);
  paletteRef.current = palette;

  const { visitor, status } = useVisitor();
  const visitorRef = useRef<Visitor | null>(null);
  visitorRef.current = visitor;
  const arriveRef = useRef<() => void>(() => {});

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const meRef = useRef<HTMLSpanElement>(null);
  const userRef = useRef<HTMLSpanElement>(null);
  const scheduleRef = useRef<() => void>(() => {});

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Arranca mirando a Chaco; cuando llega el visitante gira hacia la ruta
    const view = { yaw: -ME.lng, pitch: clamp(-ME.lat, -75, 75) };
    let rt: Route | null = null;
    let progress = 0;
    let inView = false;
    let introStarted = false;
    let touched = false;
    let alive = true;
    let size = 0;
    let dpr = 1;
    const dotPts = LAND_STYLE === "dots" ? buildDots(DOT_STEP) : [];
    const dotBuf = new Float32Array(dotPts.length * 3);

    // "center": la bandera queda centrada en el punto; "tip": la punta del pin toca el punto
    const place = (
      el: HTMLElement | null,
      x: number,
      y: number,
      visible: boolean,
      k = 1,
      anchor: "center" | "tip" = "tip",
    ) => {
      if (!el) return;
      el.style.transform = `translate(${x}px, ${y}px) translate(-50%, ${
        anchor === "tip" ? "-100%" : "-50%"
      })`;
      el.style.opacity = visible ? String(k) : "0";
    };

    const draw = () => {
      const pal = paletteRef.current;
      if (!pal || !size) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);

      const cx = size / 2;
      const R = size * 0.4;
      const line = pal.muted;

      const proj = () => geoOrthographic().translate([cx, cx]).scale(R);
      const front = proj().rotate([view.yaw, view.pitch]);
      const back = proj().rotate([view.yaw + 180, -view.pitch]);
      const free = proj().rotate([view.yaw, view.pitch]).clipAngle(null);
      const center: [number, number] = [-view.yaw, -view.pitch];

      // Vidrio: transparente al centro, se carga hacia el borde
      const g = ctx.createRadialGradient(cx, cx, R * 0.55, cx, cx, R);
      g.addColorStop(0, rgba(line, 0));
      g.addColorStop(1, rgba(line, 0.12));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cx, R, 0, TAU);
      ctx.fill();

      if (LAND_STYLE === "lines") {
        // Hemisferio de atrás, visto a través del vidrio (espejado)
        ctx.save();
        ctx.translate(size, 0);
        ctx.scale(-1, 1);
        const pb = geoPath(back, ctx);
        ctx.lineWidth = 0.75;
        ctx.strokeStyle = rgba(line, 0.1);
        ctx.beginPath();
        pb(graticule);
        ctx.stroke();
        ctx.strokeStyle = rgba(line, 0.2);
        ctx.beginPath();
        pb(land as any);
        ctx.stroke();
        ctx.restore();

        // Hemisferio de adelante
        const pf = geoPath(front, ctx);
        ctx.lineWidth = 0.75;
        ctx.strokeStyle = rgba(line, 0.14);
        ctx.beginPath();
        pf(graticule);
        ctx.stroke();

        ctx.beginPath();
        pf(land as any);
        ctx.fillStyle = rgba(line, 0.08);
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = rgba(line, 0.8);
        ctx.stroke();
      } else {
        // Puntos: los de atrás se ven tenues a través del globo
        const rot = geoRotation([view.yaw, view.pitch]);
        for (let i = 0; i < dotPts.length; i++) {
          const [l, p] = rot(dotPts[i]);
          const lr = l * RAD;
          const pr = p * RAD;
          const cp = Math.cos(pr);
          dotBuf[i * 3] = cx + R * cp * Math.sin(lr);
          dotBuf[i * 3 + 1] = cx - R * Math.sin(pr);
          dotBuf[i * 3 + 2] = cp * Math.cos(lr);
        }
        const dr = Math.max(1, size * 0.0042);
        for (const isFrontPass of [false, true]) {
          ctx.fillStyle = rgba(line, isFrontPass ? 0.8 : 0.2);
          const rr = isFrontPass ? dr : dr * 0.8;
          ctx.beginPath();
          for (let i = 0; i < dotPts.length; i++) {
            if (dotBuf[i * 3 + 2] > 0 !== isFrontPass) continue;
            const x = dotBuf[i * 3];
            const y = dotBuf[i * 3 + 1];
            ctx.moveTo(x + rr, y);
            ctx.arc(x, y, rr, 0, TAU);
          }
          ctx.fill();
        }
      }

      // Borde + anillo orbital
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = rgba(line, 0.6);
      ctx.beginPath();
      ctx.arc(cx, cx, R, 0, TAU);
      ctx.stroke();
      ctx.save();
      ctx.setLineDash([2, 5]);
      ctx.lineWidth = 1;
      ctx.strokeStyle = rgba(line, 0.28);
      ctx.beginPath();
      ctx.arc(cx, cx, R + 7, 0, TAU);
      ctx.stroke();
      ctx.restore();

      /* ---------- Ruta ---------- */
      const toScreen = (
        lng: number,
        lat: number,
        h: number,
      ): [number, number] => {
        const p = free([lng, lat])!;
        return [cx + (p[0] - cx) * (1 + h), cx + (p[1] - cx) * (1 + h)];
      };
      const isFront = (lng: number, lat: number, h: number) => {
        const d = geoDistance([lng, lat], center);
        return d < Math.PI / 2 || (1 + h) * Math.sin(d) > 1;
      };

      // Línea de puntos sobre el círculo máximo; cada punto aparece cuando el recorrido llega a él
      if (rt) {
        const { at, lift, count } = rt;
        for (let i = 1; i < count; i++) {
          const t = i / count;
          if (t > progress) break;
          const h = lift * Math.sin(Math.PI * t);
          const [lng, lat] = at(t);
          const [x, y] = toScreen(lng, lat, h);
          ctx.fillStyle = rgba(pal.primary, isFront(lng, lat, h) ? 1 : 0.22);
          ctx.beginPath();
          ctx.arc(x, y, 1.7, 0, TAU);
          ctx.fill();
        }
      }

      /* ---------- Marcas: mi bandera y el pin del visitante (HTML, sin punto) ---------- */
      const marks: [[number, number], HTMLElement | null, "center" | "tip"][] =
        [[A, meRef.current, "center"]];
      if (rt) marks.push([rt.B, userRef.current, "tip"]);
      else place(userRef.current, 0, 0, false);

      for (const [[lng, lat], el, anchor] of marks) {
        const [x, y] = toScreen(lng, lat, 0);
        place(
          el,
          x,
          y,
          geoDistance([lng, lat], center) < Math.PI / 2,
          1,
          anchor,
        );
      }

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
    scheduleRef.current = schedule;

    // Animación genérica: step(k) con k de 0 a 1, redibuja en cada frame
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

    // El recorrido se anima una vez: cuando hay visitante Y la card está en pantalla
    const tryIntro = () => {
      if (!rt || !inView || introStarted) return;
      introStarted = true;
      if (reduce) {
        progress = 1;
        schedule();
        return;
      }
      tween(INTRO_MS, 300, (k) => {
        progress = easeInOut(k);
      });
    };

    // Llegó (o cambió) el visitante: arma la ruta y gira hacia ella
    arriveRef.current = () => {
      const v = visitorRef.current;
      if (!v) return;
      const near = haversineKm(ME, v) < NEAR_KM;
      rt = near ? null : makeRoute(v);
      progress = 0;
      introStarted = false;

      if (!touched) {
        const f = near ? ME : pointBetween(ME, v, FOCUS);
        const to = { yaw: -f.lng, pitch: clamp(-f.lat, -75, 75) };
        const from = { ...view };
        const dYaw = ((to.yaw - from.yaw + 540) % 360) - 180; // camino corto
        if (reduce) {
          view.yaw = to.yaw;
          view.pitch = to.pitch;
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

    const resize = () => {
      const w = canvas.clientWidth;
      if (!w) return;
      size = w;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(w * dpr);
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

    // Drag: único movimiento "manual" del globo
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    const down = (e: PointerEvent) => {
      dragging = true;
      touched = true;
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

    // Si el visitante ya estaba resuelto (cache / navegación), arma la ruta ya
    arriveRef.current();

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
  }, []);

  // Llegó el visitante
  useEffect(() => {
    arriveRef.current();
  }, [visitor]);

  // Cambio de tinte/tema: solo redibuja
  useEffect(() => {
    scheduleRef.current();
  }, [palette]);

  const km = visitor ? haversineKm(ME, visitor) : null;

  return (
    <>
      <div className="cc__stage">
        <div className="wire">
          <canvas
            ref={canvasRef}
            className="wire__canvas"
            aria-label="Globo con la ruta entre Chaco y el visitante"
          />
          <span
            ref={meRef}
            className="wire__label"
            role="img"
            aria-label="Chaco, Argentina"
          >
            <ArFlag />
          </span>
          <span ref={userRef} className="wire__label" aria-hidden="true">
            <PinIcon />
          </span>
        </div>
      </div>
      <GlobeMeta km={km} status={status} />
    </>
  );
}
