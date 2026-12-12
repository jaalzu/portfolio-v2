import { useEffect, useState } from "react";

export type RGB = { r: number; g: number; b: number };
type V3 = [number, number, number];
export type LatLng = { lat: number; lng: number };

/* ---------- Ubicaciones ---------- */
export const ME: LatLng = { lat: -27.4511, lng: -58.9867 }; // Resistencia, Chaco

const RAD = Math.PI / 180;

/* ---------- Geo ---------- */
export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const dLat = (b.lat - a.lat) * RAD;
  const dLng = (b.lng - a.lng) * RAD;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** 10116 -> "10.116" (es) o "10,116" (en) */
export const fmtKm = (n: number, sep = ".") =>
  Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, sep);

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

/** punto sobre el círculo máximo entre a (t=0) y b (t=1) */
export const pointBetween = (a: LatLng, b: LatLng, t: number): LatLng =>
  vecToLatLng(slerp(toVec(a), toVec(b), t));

/* ---------- Visitante real (geolocalización por IP) ---------- */
export type Visitor = LatLng;

/** Debajo de esta distancia se considera "mismo lugar" y no se dibuja arco */
export const NEAR_KM = 50;

const GEO_URL = "https://get.geojs.io/v1/ip/geo.json"; // HTTPS + CORS, sin key
const CACHE_KEY = "visitor-geo";

let visitorPromise: Promise<Visitor | null> | null = null;

/** Coordenadas válidas y que no sean (0,0): muchas APIs devuelven eso cuando no saben */
const validCoords = (v: unknown): v is Visitor => {
  if (typeof v !== "object" || v === null) return false;
  const { lat, lng } = v as Record<string, unknown>;
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    !(lat === 0 && lng === 0)
  );
};

function readCache(): Visitor | null {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    const v: unknown = raw ? JSON.parse(raw) : null;
    return validCoords(v) ? v : null;
  } catch {
    return null; // storage bloqueado o JSON roto
  }
}

function writeCache(v: Visitor) {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify(v));
  } catch {
    /* storage no disponible: no pasa nada */
  }
}

function fetchVisitor(): Promise<Visitor | null> {
  visitorPromise ??= (async () => {
    if (import.meta.env.DEV) {
      const q = new URLSearchParams(location.search).get("geo");
      if (q) {
        const [lat, lng] = q.split(",").map(Number);
        const v = { lat, lng };
        if (validCoords(v)) return v;
      }
    }

    const cached = readCache();
    if (cached) return cached;

    const ctrl = new AbortController();
    const timeout = setTimeout(() => ctrl.abort(), 4000);
    try {
      const res = await fetch(GEO_URL, { signal: ctrl.signal });
      if (!res.ok) return null;
      const d: { latitude?: string; longitude?: string } = await res.json();
      const v = {
        lat: parseFloat(d.latitude ?? ""),
        lng: parseFloat(d.longitude ?? ""),
      };
      if (!validCoords(v)) return null;
      writeCache(v);
      return v;
    } catch {
      return null; // adblock, sin red, timeout…
    } finally {
      clearTimeout(timeout);
    }
  })();
  return visitorPromise;
}

/** null mientras carga o si falla: el componente decide qué mostrar */
export function useVisitor(): {
  visitor: Visitor | null;
  status: "loading" | "ready" | "unavailable";
} {
  const [state, setState] = useState<{
    visitor: Visitor | null;
    status: "loading" | "ready" | "unavailable";
  }>({ visitor: null, status: "loading" });

  useEffect(() => {
    let alive = true;
    fetchVisitor().then((v) => {
      if (alive)
        setState(
          v
            ? { visitor: v, status: "ready" }
            : { visitor: null, status: "unavailable" },
        );
    });
    return () => {
      alive = false;
    };
  }, []);

  return state;
}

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
  primary: RGB;
  red: RGB;
  muted: RGB;
  border: RGB;
  borderSoft: RGB;
  surface: RGB;
}

function readPalette(): Palette {
  return {
    primary: resolveToken("--color-primary"),
    red: resolveToken("--color-red"),
    muted: resolveToken("--color-text-muted"),
    border: resolveToken("--color-border"),
    borderSoft: resolveToken("--color-border-softer"),
    surface: resolveToken("--color-surface-2"),
  };
}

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
