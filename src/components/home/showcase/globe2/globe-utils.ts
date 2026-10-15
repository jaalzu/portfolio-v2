import { useEffect, useState } from "react";

export type RGB = { r: number; g: number; b: number };
type V3 = [number, number, number];
type LatLng = { lat: number; lng: number };

/* ---------- Ubicaciones ---------- */
export const ME: LatLng = { lat: -27.4511, lng: -58.9867 }; // Resistencia, Chaco
export const VISITOR: LatLng = { lat: 40.4168, lng: -3.7038 }; // Madrid (ficticio)

const RAD = Math.PI / 180;

/* ---------- Geo ---------- */
function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const dLat = (b.lat - a.lat) * RAD;
  const dLng = (b.lng - a.lng) * RAD;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export const distanceKm = haversineKm(ME, VISITOR);

export const fmtKm = (n: number) =>
  Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");

function toVec(p: LatLng): V3 {
  const la = p.lat * RAD;
  const ln = p.lng * RAD;
  return [
    Math.cos(la) * Math.sin(ln),
    Math.sin(la),
    Math.cos(la) * Math.cos(ln),
  ];
}

function slerp(a: V3, b: V3, t: number): V3 {
  const dot = Math.min(
    1,
    Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]),
  );
  const om = Math.acos(dot);
  const s = Math.sin(om);
  if (s < 1e-6) return a;
  const k1 = Math.sin((1 - t) * om) / s;
  const k2 = Math.sin(t * om) / s;
  return [a[0] * k1 + b[0] * k2, a[1] * k1 + b[1] * k2, a[2] * k1 + b[2] * k2];
}

function vecToLatLng(v: V3): LatLng {
  return { lat: Math.asin(v[1]) / RAD, lng: Math.atan2(v[0], v[2]) / RAD };
}

/** punto sobre el círculo máximo entre ME (t=0) y VISITOR (t=1) */
export const pointAlong = (t: number): LatLng =>
  vecToLatLng(slerp(toVec(ME), toVec(VISITOR), t));

/** alias por compatibilidad con versiones viejas de GlobeCobe */
export const midpoint: LatLng = pointAlong(0.5);

/* ---------- Paleta desde tokens CSS ---------- */
// WebGL no entiende oklch() ni var(). Resolvemos el token con getComputedStyle
// y lo pasamos por un canvas 1x1, que sí lo parsea y nos devuelve RGB.
let probeCtx: CanvasRenderingContext2D | null = null;

function resolveToken(name: string): RGB {
  const probe = document.createElement("span");
  probe.style.color = `var(${name})`;
  document.documentElement.appendChild(probe);
  const computed = getComputedStyle(probe).color;
  probe.remove();

  if (!probeCtx) {
    const c = document.createElement("canvas");
    c.width = c.height = 1;
    probeCtx = c.getContext("2d", { willReadFrequently: true });
  }
  const ctx = probeCtx!;
  ctx.clearRect(0, 0, 1, 1);
  ctx.fillStyle = "#000";
  ctx.fillStyle = computed;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return { r: r / 255, g: g / 255, b: b / 255 };
}

export interface Palette {
  surface2: RGB;
  surface3: RGB;
  primary: RGB;
  border: RGB;
  muted: RGB;
  isLight: boolean;
}

function readPalette(): Palette {
  return {
    surface2: resolveToken("--color-surface-2"),
    surface3: resolveToken("--color-surface-3"),
    primary: resolveToken("--color-primary"),
    border: resolveToken("--color-border"),
    muted: resolveToken("--color-text-muted"),
    isLight: document.documentElement.dataset.theme === "light",
  };
}

export const rgbArr = (c: RGB): V3 => [c.r, c.g, c.b];

/** Se actualiza cuando cambia data-tint o data-theme en <html> */
export function usePalette(): Palette | null {
  const [palette, setPalette] = useState<Palette | null>(null);
  useEffect(() => {
    const read = () => setPalette(readPalette());
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-tint", "data-theme"],
    });
    return () => mo.disconnect();
  }, []);
  return palette;
}
