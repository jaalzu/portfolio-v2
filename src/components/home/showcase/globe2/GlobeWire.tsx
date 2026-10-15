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
  VISITOR,
  distanceKm,
  fmtKm,
  pointAlong,
  usePalette,
  type RGB,
} from "./globe-utils";

/** Hacia dónde mira al inicio: 0 = Chaco, 0.5 = punto medio, 1 = visitante */
const FOCUS = 0.5;
/** Duración de la animación inicial del recorrido */
const INTRO_MS = 1800;

/** "dots": puntos de tierra, se ve el otro lado a través del globo (estilo Originkit)
 *  "lines": contornos de continentes + grilla (estilo alambre) */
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

const graticule = geoGraticule().step([15, 15])();
const A: [number, number] = [ME.lng, ME.lat];
const B: [number, number] = [VISITOR.lng, VISITOR.lat];
const route = geoInterpolate(A, B);
const lift = 0.05 + 0.22 * (geoDistance(A, B) / Math.PI);

export default function GlobeWire() {
  const palette = usePalette();
  const paletteRef = useRef(palette);
  paletteRef.current = palette;

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const meRef = useRef<HTMLSpanElement>(null);
  const userRef = useRef<HTMLSpanElement>(null);
  const kmRef = useRef<HTMLSpanElement>(null);
  const scheduleRef = useRef<() => void>(() => {});

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

    const f = pointAlong(FOCUS);
    const view = { yaw: -f.lng, pitch: clamp(-f.lat, -75, 75) };
    let progress = reduce ? 1 : 0;
    let size = 0;
    let dpr = 1;
    const dotPts = LAND_STYLE === "dots" ? buildDots(DOT_STEP) : [];
    const dotBuf = new Float32Array(dotPts.length * 3);

    const place = (
      el: HTMLElement | null,
      x: number,
      y: number,
      visible: boolean,
      k = 1,
    ) => {
      if (!el) return;
      el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -150%)`;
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

      const upto = Math.floor(progress * N);
      const pts: { x: number; y: number; f: boolean }[] = [];
      for (let i = 0; i <= upto; i++) {
        const t = i / N;
        const h = lift * Math.sin(Math.PI * t);
        const [lng, lat] = route(t);
        const [x, y] = toScreen(lng, lat, h);
        pts.push({ x, y, f: isFront(lng, lat, h) });
      }
      if (progress > 0 && progress < 1) {
        const h = lift * Math.sin(Math.PI * progress);
        const [lng, lat] = route(progress);
        const [x, y] = toScreen(lng, lat, h);
        pts.push({ x, y, f: isFront(lng, lat, h) });
      }

      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (const [w, a] of [
        [5, 0.14],
        [1.75, 1],
      ] as const) {
        ctx.lineWidth = w;
        for (let i = 1; i < pts.length; i++) {
          const s = pts[i - 1];
          const e = pts[i];
          ctx.strokeStyle = rgba(pal.primary, (s.f && e.f ? 1 : 0.22) * a);
          ctx.beginPath();
          ctx.moveTo(s.x, s.y);
          ctx.lineTo(e.x, e.y);
          ctx.stroke();
        }
      }

      if (progress > 0 && progress < 1 && pts.length) {
        const hd = pts[pts.length - 1];
        ctx.fillStyle = rgba(pal.primary, hd.f ? 1 : 0.3);
        ctx.beginPath();
        ctx.arc(hd.x, hd.y, 3, 0, TAU);
        ctx.fill();
      }

      /* ---------- Pines + labels ---------- */
      const pins: [[number, number], HTMLElement | null][] = [
        [A, meRef.current],
        [B, userRef.current],
      ];
      for (const [[lng, lat], el] of pins) {
        const [x, y] = toScreen(lng, lat, 0);
        const fr = geoDistance([lng, lat], center) < Math.PI / 2;
        ctx.strokeStyle = rgba(pal.primary, fr ? 0.4 : 0.12);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(x, y, 9, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = rgba(pal.primary, fr ? 1 : 0.3);
        ctx.beginPath();
        ctx.arc(x, y, 3.5, 0, TAU);
        ctx.fill();
        place(el, x, y, fr);
      }

      const [pl, pt] = route(0.5);
      const [kx, ky] = toScreen(pl, pt, lift);
      place(
        kmRef.current,
        kx,
        ky + 8,
        isFront(pl, pt, lift),
        progress > 0.98 ? 1 : 0,
      );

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

    // El recorrido se anima una vez, cuando la card entra en pantalla
    let introRaf = 0;
    let io: IntersectionObserver | null = null;
    if (!reduce) {
      io = new IntersectionObserver(
        ([e]) => {
          if (!e.isIntersecting) return;
          io?.disconnect();
          const start = performance.now() + 300;
          const step = (now: number) => {
            const k = clamp((now - start) / INTRO_MS, 0, 1);
            progress = easeInOut(k);
            draw();
            if (k < 1) introRaf = requestAnimationFrame(step);
          };
          introRaf = requestAnimationFrame(step);
        },
        { threshold: 0.3 },
      );
      io.observe(canvas);
    }

    // Drag: único movimiento del globo
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    const down = (e: PointerEvent) => {
      dragging = true;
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

    return () => {
      if (pending) cancelAnimationFrame(pending);
      if (introRaf) cancelAnimationFrame(introRaf);
      io?.disconnect();
      ro.disconnect();
      canvas.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, []);

  // Cambio de tinte/tema: solo redibuja (no hay que recrear nada)
  useEffect(() => {
    scheduleRef.current();
  }, [palette]);

  return (
    <>
      <div className="cc__stage">
        <div className="wire">
          <canvas
            ref={canvasRef}
            className="wire__canvas"
            aria-label="Globo con la ruta entre Chaco y el visitante"
          />
          <span ref={meRef} className="wire__label">
            Chaco
          </span>
          <span ref={userRef} className="wire__label">
            <span className="lang-es">Vos</span>
            <span className="lang-en">You</span>
          </span>
          <span ref={kmRef} className="wire__label wire__label--km">
            {fmtKm(distanceKm)} km
          </span>
        </div>
      </div>
      <GlobeMeta />
    </>
  );
}
