// globe-render.ts
import {
  geoDistance,
  geoEquirectangular,
  geoGraticule,
  geoInterpolate,
  geoOrthographic,
  geoPath,
  geoRotation,
  type GeoSphere,
} from "d3-geo";
import { land } from "./land";
import { ME, type Palette, type RGB, type Visitor } from "./globe-utils";

/** "dots": puntos de tierra (se ve el otro lado) · "lines": contornos + grilla */
export const LAND_STYLE: "dots" | "lines" = "dots";
export const DOT_STEP = 2.4;

const RAD = Math.PI / 180;
const TAU = Math.PI * 2;

export const rgba = (c: RGB, a: number) =>
  `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`;
export const easeInOut = (x: number) =>
  x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2;
export const clamp = (v: number, a: number, b: number) =>
  Math.max(a, Math.min(b, v));

export type View = { yaw: number; pitch: number };
export type LngLat = [number, number];

export type Route = {
  B: LngLat;
  at: (t: number) => LngLat;
  lift: number;
  count: number;
};

export interface Dots {
  pts: LngLat[];
  buf: Float32Array;
}

export interface Scene {
  size: number;
  dpr: number;
  view: View;
  palette: Palette;
  route: Route | null;
  progress: number;
  dots: Dots;
}

export interface Mark {
  id: "me" | "user";
  x: number;
  y: number;
  visible: boolean;
}

const A: LngLat = [ME.lng, ME.lat];
const graticule = geoGraticule().step([15, 15])();
const SPHERE: GeoSphere = { type: "Sphere" };

export const makeRoute = (v: Visitor): Route => {
  const B: LngLat = [v.lng, v.lat];
  const angle = geoDistance(A, B);
  return {
    B,
    at: geoInterpolate(A, B),
    lift: 0.05 + 0.22 * (angle / Math.PI),
    count: Math.max(8, Math.round(angle * 26)),
  };
};

/** Puntos [lng, lat] sobre tierra, sacados del mismo GeoJSON (sin requests) */
export function buildDots(step: number): Dots {
  if (LAND_STYLE !== "dots") return { pts: [], buf: new Float32Array(0) };

  const W = 720;
  const H = 360;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const cctx = c.getContext("2d", { willReadFrequently: true })!;
  const proj = geoEquirectangular().fitSize([W, H], SPHERE);
  cctx.fillStyle = "#fff";
  cctx.beginPath();
  geoPath(proj, cctx)(land);
  cctx.fill();
  const px = cctx.getImageData(0, 0, W, H).data;

  const pts: LngLat[] = [];
  for (let lat = -88; lat <= 88; lat += step) {
    const lngStep = step / Math.max(Math.cos(lat * RAD), 0.1);
    for (let lng = -180; lng < 180; lng += lngStep) {
      const x = Math.floor(((lng + 180) / 360) * W) % W;
      const y = clamp(Math.floor(((90 - lat) / 180) * H), 0, H - 1);
      if (px[(y * W + x) * 4 + 3] > 128) pts.push([lng, lat]);
    }
  }
  return { pts, buf: new Float32Array(pts.length * 3) };
}

/* ---------- capas ---------- */

function drawGlass(
  ctx: CanvasRenderingContext2D,
  cx: number,
  R: number,
  line: RGB,
) {
  const g = ctx.createRadialGradient(cx, cx, R * 0.55, cx, cx, R);
  g.addColorStop(0, rgba(line, 0));
  g.addColorStop(1, rgba(line, 0.12));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cx, R, 0, TAU);
  ctx.fill();
}

function drawLines(
  ctx: CanvasRenderingContext2D,
  size: number,
  proj: () => ReturnType<typeof geoOrthographic>,
  view: View,
  line: RGB,
) {
  const front = proj().rotate([view.yaw, view.pitch]);
  const back = proj().rotate([view.yaw + 180, -view.pitch]);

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
  pb(land);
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
  pf(land);
  ctx.fillStyle = rgba(line, 0.08);
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = rgba(line, 0.8);
  ctx.stroke();
}

function drawDots(
  ctx: CanvasRenderingContext2D,
  size: number,
  cx: number,
  R: number,
  view: View,
  dots: Dots,
  line: RGB,
) {
  const { pts, buf } = dots;
  const rot = geoRotation([view.yaw, view.pitch]);
  for (let i = 0; i < pts.length; i++) {
    const [l, p] = rot(pts[i]);
    const lr = l * RAD;
    const pr = p * RAD;
    const cp = Math.cos(pr);
    buf[i * 3] = cx + R * cp * Math.sin(lr);
    buf[i * 3 + 1] = cx - R * Math.sin(pr);
    buf[i * 3 + 2] = cp * Math.cos(lr);
  }
  const dr = Math.max(1, size * 0.0042);
  // los de atrás se ven tenues a través del globo
  for (const isFrontPass of [false, true]) {
    ctx.fillStyle = rgba(line, isFrontPass ? 0.8 : 0.2);
    const rr = isFrontPass ? dr : dr * 0.8;
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      if (buf[i * 3 + 2] > 0 !== isFrontPass) continue;
      const x = buf[i * 3];
      const y = buf[i * 3 + 1];
      ctx.moveTo(x + rr, y);
      ctx.arc(x, y, rr, 0, TAU);
    }
    ctx.fill();
  }
}

function drawRim(
  ctx: CanvasRenderingContext2D,
  cx: number,
  R: number,
  line: RGB,
) {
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
}

/* ---------- entrada principal ---------- */

export function drawGlobe(ctx: CanvasRenderingContext2D, s: Scene): Mark[] {
  const { size, dpr, view, palette, route, progress, dots } = s;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);

  const cx = size / 2;
  const R = size * 0.4;
  const line = palette.muted;

  const proj = () => geoOrthographic().translate([cx, cx]).scale(R);
  const free = proj().rotate([view.yaw, view.pitch]).clipAngle(null);
  const center: LngLat = [-view.yaw, -view.pitch];

  drawGlass(ctx, cx, R, line);
  if (LAND_STYLE === "lines") drawLines(ctx, size, proj, view, line);
  else drawDots(ctx, size, cx, R, view, dots, line);
  drawRim(ctx, cx, R, line);

  /* ---- ruta ---- */
  const toScreen = (lng: number, lat: number, h: number): LngLat => {
    const p = free([lng, lat])!;
    return [cx + (p[0] - cx) * (1 + h), cx + (p[1] - cx) * (1 + h)];
  };
  const isFront = (lng: number, lat: number, h: number) => {
    const d = geoDistance([lng, lat], center);
    return d < Math.PI / 2 || (1 + h) * Math.sin(d) > 1;
  };

  if (route) {
    const { at, lift, count } = route;
    const steps = Math.min(240, Math.max(60, Math.round(count * 2)));

    const point = (t: number): [number, number, boolean] => {
      const h = lift * Math.sin(Math.PI * t);
      const [lng, lat] = at(t);
      const [x, y] = toScreen(lng, lat, h);
      return [x, y, isFront(lng, lat, h)];
    };

    // Línea continua (no punteada), separada en hemisferio visible/oculto
    const strokeRun = (front: boolean) => {
      if (progress <= 0) return;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= steps; i++) {
        const t = (i / steps) * progress;
        const [x, y, isFrontPt] = point(t);
        if (isFrontPt !== front) {
          started = false;
          continue;
        }
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.lineWidth = front ? 1.6 : 1.1;
      ctx.strokeStyle = rgba(palette.red, front ? 0.95 : 0.22);
      ctx.stroke();
    };

    strokeRun(false);
    strokeRun(true);

    // Punto final rojo
    if (progress > 0.995) {
      const [x, y] = toScreen(route.B[0], route.B[1], 0);
      if (isFront(route.B[0], route.B[1], 0)) {
        ctx.fillStyle = rgba(palette.red, 1);
        ctx.beginPath();
        ctx.arc(x, y, 3, 0, TAU);
        ctx.fill();
      }
    }
  }

  /* ---- marcas (las posiciona el hook en el DOM) ---- */
  const mark = (id: Mark["id"], [lng, lat]: LngLat, show = true): Mark => {
    const [x, y] = toScreen(lng, lat, 0);
    return {
      id,
      x,
      y,
      visible: show && geoDistance([lng, lat], center) < Math.PI / 2,
    };
  };
  return [
    mark("me", A),
    route ? mark("user", route.B) : mark("user", A, false),
  ];
}
