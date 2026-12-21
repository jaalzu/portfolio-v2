/**
 * Pixel scene: a tree made of small squares that grows from the ground when
 * the page loads, with a small world around it (hills, grass, flowers,
 * mushrooms, rocks, a sun or moon, clouds and butterflies).
 * Drawn on a fixed, full-viewport canvas, every square the same size.
 *
 * It is black and white (one ink color, squares at different opacities).
 * When the pointer moves over the page, the squares near it turn into small
 * digits and then fade back. Each digit is the square's own opacity, 0 to 9
 * (the trunk is a 9, the faint meadow is a 1 or a 2). No extra colors.
 *
 * Color comes from one CSS variable set on the canvas (see PixelTree.astro):
 *   --tree-ink   every square
 */

export interface PixelTreeOptions {
  align?: "left" | "center" | "right";
  /** Seconds the growth takes. */
  duration?: number;
  /** Same seed, same tree. Random when omitted. */
  seed?: number;
  /** Multiplies the size of everything. 1 is the default size. */
  scale?: number;
}

type Kind = "wood" | "twig" | "leaf" | "ground" | "decor" | "sun" | "moon";

export interface Cell {
  x: number;
  y: number;
  t: number;
  kind: Kind;
  /** Opacity of the square. */
  a: number;
  /** A solid square (a blossom or a flower center). */
  acc: boolean;
  /** Phase of the leaf twinkle. */
  ph: number;
  /** 0 to 1, how much the pointer has turned the square into a digit. */
  heat: number;
  /** Clock time when a fallen leaf grows back. 0 when the leaf is in place. */
  gone: number;
  /** A star in the night sky: it twinkles a little. */
  star?: boolean;
}

export interface Cloud {
  cells: [number, number][];
  x: number;
  y: number;
  v: number;
  w: number;
}

export interface Scene {
  cells: Cell[];
  clouds: Cloud[];
  endT: number;
  cols: number;
  rows: number;
  ground: number;
  /** Tree-time when the sun or moon, the stars and the clouds appear, all together. */
  skyT: number;
}

// The tree is generated on its own small grid, then moved into the scene.
const COLS = 84;
const ROWS = 116;
const GROUND = 107;
const CX = 42;
const TREE_ROWS = 76; // rows from the top of the crown to the roots
const SPEED = 15; // cells per tree-second
const STEP = 0.5;
const MAXD = 3;
const SPROUT = 0.3;
const LAT = [0, 2, 2, 0]; // side branches per depth
const POP = 0.6;
const FLASH = 0.5;
const GROUND_ALPHA = 0.5; // the meadow is fainter so the tree stands out
const HOVER_PX = 80; // radius of the hover glow, in css pixels
const HEAT_PEAK = 1;
const HEAT_FADE = 0.35; // per second
const TREE_DELAY = 1.4; // the tree starts once the ground has finished

function mulberry32(a: number): () => number {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const wrap = (a: number): number => {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
};
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

function noiseFns(seed: number): {
  hash: (ix: number, iy: number) => number;
  vnoise: (x: number, y: number) => number;
} {
  const hash = (ix: number, iy: number): number => {
    let h =
      Math.imul(ix, 374761393) ^
      Math.imul(iy, 668265263) ^
      Math.imul(seed, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
  const vnoise = (x: number, y: number): number => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy);
    const b = hash(ix + 1, iy);
    const c = hash(ix, iy + 1);
    const d = hash(ix + 1, iy + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  return { hash, vnoise };
}

// Leaves sit above the limbs, so the crown reads as one bushy mass. Only the trunk stays on top.
const RANK: Record<Kind, number> = {
  ground: 1,
  decor: 1.2,
  sun: 1.2,
  moon: 1.2,
  twig: 2.5,
  leaf: 2.8,
  wood: 3,
};

/** The tree alone, on its own grid. Roots end at row GROUND + 1. */
function buildTree(seed: number): { cells: Cell[]; endT: number } {
  const rand = mulberry32(seed * 7919 + 13);
  const { hash, vnoise } = noiseFns(seed);

  const map = new Map<number, Cell>();

  function put(x: number, y: number, t: number, kind: Kind): void {
    if (x < 1 || x >= COLS - 1 || y < 16 || y >= ROWS) return;
    if ((kind === "wood" || kind === "twig") && y > GROUND + 1) return;
    const k = y * COLS + x;
    const e = map.get(k);
    if (!e) {
      map.set(k, { x, y, t, kind, a: 1, acc: false, ph: 0, heat: 0, gone: 0 });
      return;
    }
    if (RANK[kind] > RANK[e.kind]) {
      e.kind = kind;
      e.t = t;
    } else if (RANK[kind] === RANK[e.kind] && t < e.t) {
      e.t = t;
    }
  }

  function disc(
    cx: number,
    cy: number,
    r: number,
    t: number,
    kind: Kind,
  ): void {
    const mx = Math.round(cx);
    const my = Math.round(cy);
    if (r < 0.85) {
      put(mx, my, t, kind);
      return;
    }
    const R = Math.ceil(r);
    for (let dy = -R; dy <= R; dy++)
      for (let dx = -R; dx <= R; dx++)
        if (dx * dx + dy * dy <= r * r + 0.3) put(mx + dx, my + dy, t, kind);
  }

  interface Tip {
    x: number;
    y: number;
    t: number;
    R: number;
  }
  const tips: Tip[] = [];

  function grow(
    x: number,
    y: number,
    ang: number,
    len: number,
    r0: number,
    depth: number,
    t0: number,
  ): void {
    const n = Math.max(2, Math.round(len / STEP));
    const r1 = Math.max(0.45, r0 * (depth === 0 ? 0.55 : 0.62));
    const nl = depth < LAT.length ? LAT[depth] : 0;
    // The trunk stays clean: its side limbs start near the top.
    const s0 = depth === 0 ? 0.72 : 0.36;
    const lat: { i: number; side: number }[] = [];
    let side = rand() < 0.5 ? -1 : 1;
    for (let j = 0; j < nl; j++) {
      lat.push({
        i: Math.floor((s0 + (0.92 - s0) * ((j + rand() * 0.8) / nl)) * n),
        side,
      });
      side = -side;
    }
    for (let i = 0; i <= n; i++) {
      let r = r0 + (r1 - r0) * (i / n);
      if (depth === 0) r += Math.max(0, 1.2 - i * STEP * 0.32);
      const t = t0 + (i * STEP) / SPEED;
      disc(x, y, r, t, depth >= 1 ? "twig" : "wood");
      for (const L of lat) {
        if (L.i === i) {
          grow(
            x,
            y,
            ang + L.side * (0.75 + rand() * 0.5 - depth * 0.08),
            len * (0.42 + rand() * 0.12),
            Math.max(0.5, r * 0.62),
            depth + 1,
            t,
          );
        }
      }
      ang += (rand() - 0.5) * (depth >= 2 ? 0.28 : 0.16);
      ang += wrap(-Math.PI / 2 - ang) * (Math.sin(ang) < 0 ? 0.018 : 0.01);
      if (y < 38 && Math.sin(ang) < 0) ang += Math.cos(ang) >= 0 ? 0.05 : -0.05;
      if ((x < 6 && Math.cos(ang) < 0) || (x > COLS - 6 && Math.cos(ang) > 0)) {
        ang += wrap(-Math.PI / 2 - ang) * 0.12;
      }
      x += Math.cos(ang) * STEP;
      y += Math.sin(ang) * STEP;
    }
    const tEnd = t0 + (n * STEP) / SPEED;
    if (depth === 0) {
      // The trunk opens into a fan of limbs that spread wide, like an umbrella.
      const fan = [-1.0, -0.5, 0.02, 0.5, 1.0];
      const lens = [20, 19, 16, 19, 20];
      fan.forEach((o, i) =>
        grow(
          x,
          y,
          ang + o + (rand() - 0.5) * 0.18,
          lens[i] * (0.92 + rand() * 0.16),
          r1 * 0.9,
          1,
          tEnd,
        ),
      );
    } else if (depth < MAXD) {
      grow(
        x,
        y,
        ang - (0.35 + rand() * 0.4),
        len * (0.55 + rand() * 0.13),
        r1 * 0.9,
        depth + 1,
        tEnd,
      );
      grow(
        x,
        y,
        ang + (0.35 + rand() * 0.4),
        len * (0.55 + rand() * 0.13),
        r1 * 0.9,
        depth + 1,
        tEnd,
      );
    } else {
      tips.push({ x, y, t: tEnd, R: 3 + rand() * 2 });
    }
  }

  function canopy(cx: number, cy: number, R: number, t0: number): void {
    const m = Math.ceil(R + 2);
    const mx = Math.round(cx);
    const my = Math.round(cy);
    for (let dy = -m; dy <= m; dy++) {
      for (let dx = -m; dx <= m; dx++) {
        const d = Math.hypot(dx, dy) / R;
        const e = d + (vnoise((mx + dx) * 0.45, (my + dy) * 0.45) - 0.5) * 0.8;
        if (e > 1) continue;
        if (d > 0.55 && rand() < (d - 0.55) * 0.9) continue;
        // small gaps inside the blossom, so thin branches show through
        if (d > 0.2 && vnoise((mx + dx) * 0.8 + 40, (my + dy) * 0.8) < 0.32)
          continue;
        put(mx + dx, my + dy, t0 + d * 0.7 + rand() * 0.2, "leaf");
      }
    }
  }

  // A wide dome of foliage, dense on top and thinner underneath so the
  // limbs show through. Clumps come from two layers of noise.
  function crown(t0: number, t1: number): void {
    const cy = 61;
    const rx = 37;
    const ryUp = 26;
    const ryDn = 18;
    for (let y = cy - ryUp - 4; y <= cy + ryDn + 4; y++) {
      for (let x = CX - rx - 4; x <= CX + rx + 4; x++) {
        const dy = y - cy;
        const e = Math.hypot((x - CX) / rx, dy / (dy < 0 ? ryUp : ryDn));
        const n =
          0.5 * vnoise(x * 0.35, y * 0.35) +
          0.5 * vnoise(x * 0.9 + 7, y * 0.9 + 3);
        if (e + (n - 0.5) * 0.75 > 1) continue;
        const low = clamp01(dy / ryDn);
        if (vnoise(x * 0.8 + 40, y * 0.8) < 0.06 + 0.14 * low) continue;
        put(
          x,
          y,
          t0 + (t1 - t0) * Math.min(1, e) * 0.9 + rand() * 0.25,
          "leaf",
        );
      }
    }
  }

  const TRUNK = 30;
  grow(
    CX,
    GROUND - 1,
    -Math.PI / 2 + (rand() - 0.5) * 0.1,
    TRUNK,
    2.4,
    0,
    SPROUT,
  );
  const tFork = SPROUT + TRUNK / SPEED;
  let tLast = tFork + 1;
  for (const tip of tips) tLast = Math.max(tLast, tip.t);
  crown(tFork + 0.3, tLast);
  for (const tip of tips) canopy(tip.x, tip.y, tip.R, tip.t);

  const cells = [...map.values()];
  let endT = 0;
  for (const c of cells) {
    const j = hash(c.x * 7 + 3, c.y * 13 + 5);
    c.ph = hash(c.x * 3 + 1, c.y * 5 + 2) * 6.283;
    if (c.t > endT) endT = c.t;
    if (c.kind === "wood") {
      c.a = 0.95;
    } else if (c.kind === "twig") {
      c.a = 0.75;
    } else {
      const h = clamp01((GROUND - c.y - 15) / 65);
      const v =
        0.5 * vnoise(c.x * 0.14, c.y * 0.14) +
        0.5 * h +
        (0.12 * (CX - c.x)) / CX +
        (j - 0.5) * 0.24;
      c.a = 0.2 + 0.6 * clamp01(v);
      c.acc = hash(c.x * 11 + 7, c.y * 17 + 3) < 0.05 + 0.13 * h;
      if (c.acc) c.a = 0.95;
    }
  }
  return { cells, endT };
}

/** The whole scene on a grid of cols x rows. The tree stands at column treeCx. */
export function build(
  seed: number,
  cols: number,
  rows: number,
  treeCx: number,
): Scene {
  const tree = buildTree(seed);
  const rnd = mulberry32(seed * 131 + 7);
  const { hash, vnoise } = noiseFns(seed + 99);
  const ground = rows - 7;
  const dx0 = treeCx - CX;
  const dy0 = ground - GROUND;

  const map = new Map<number, Cell>();

  for (const c of tree.cells) {
    c.x += dx0;
    c.y += dy0;
    c.t += TREE_DELAY;
    if (c.x < 0 || c.x >= cols || c.y < 0 || c.y >= rows) continue;
    map.set(c.y * cols + c.x, c);
  }

  function put(
    x: number,
    y: number,
    t: number,
    kind: Kind,
    a: number,
    acc = false,
    star = false,
  ): void {
    if (x < 0 || x >= cols || y < 0 || y >= rows) return;
    if (kind === "ground" || kind === "decor") a *= GROUND_ALPHA;
    // The moon gets its own key space, so it can sit on the same squares as the sun.
    const k = y * cols + x + (kind === "moon" ? cols * rows : 0);
    const e = map.get(k);
    if (!e) {
      map.set(k, {
        x,
        y,
        t,
        kind,
        a,
        acc,
        ph: hash(x * 3 + 1, y * 5 + 2) * 6.283,
        heat: 0,
        gone: 0,
        star,
      });
      return;
    }
    if (RANK[kind] > RANK[e.kind]) {
      e.kind = kind;
      e.t = t;
      e.a = a;
      e.acc = acc;
    } else if (RANK[kind] === RANK[e.kind] && t < e.t) {
      e.t = t;
    }
  }

  // Gentle hills, flat near the trunk. Low amplitude so the ground stays even.
  const surf = (x: number): number =>
    ground -
    Math.round(
      (vnoise(x * 0.04, 7) - 0.5) * 2 * Math.min(1, Math.abs(x - treeCx) / 24),
    );
  const away = (x: number): number => Math.abs(x - treeCx);
  const pickX = (minAway: number): number => {
    for (let i = 0; i < 12; i++) {
      const x = 3 + Math.floor(rnd() * (cols - 6));
      if (away(x) > minAway) return x;
    }
    return 3 + Math.floor(rnd() * (cols - 6));
  };

  // Meadow: spreads from the trunk outward, fast, before the tree grows.
  const lean = (i: number, h: number, dir: number): number =>
    Math.round((i / h) * dir * 1.4);
  // flowers curve instead of leaning in a straight diagonal
  const bend = (i: number, h: number, dir: number): number =>
    Math.round(Math.pow(i / h, 2) * dir * 2);
  const gT = (x: number): number => (away(x) / Math.max(1, cols / 2)) * 0.6;

  for (let x = 0; x < cols; x++) {
    const s = surf(x);
    const tg = gT(x);
    put(x, s, tg, "ground", 0.3 + 0.15 * hash(x * 5 + 1, 9));
    if (rnd() < 0.3) put(x, s + 1, tg + 0.03, "ground", 0.2);
  }
  // Only short grass: 1 or 2 squares tall. No tall weeds.
  for (let x = 0; x < cols; x++) {
    if (away(x) < 3) continue;
    const s = surf(x);
    const tg = gT(x);
    const patch = vnoise(x * 0.12, 21); // some stretches are lusher than others
    if (rnd() > 0.4 + 0.5 * patch) continue;
    const h = 1 + Math.floor(rnd() * 2);
    const dir = rnd() < 0.5 ? -1 : 1;
    const a = 0.35 + 0.3 * rnd();
    for (let i = 1; i <= h; i++) {
      put(x + lean(i, h, dir), s - i, tg + i * 0.04 + rnd() * 0.1, "ground", a);
    }
  }

  // Decoration (mushrooms and flowers) shows up after the tree has finished.
  const decorT = tree.endT + TREE_DELAY + 0.2;
  const spread = (x: number): number => (away(x) / Math.max(1, cols / 2)) * 1.0;

  // Mushrooms.
  const shrooms = Math.floor(cols / 45) + 1;
  for (let n = 0; n < shrooms; n++) {
    const x0 = pickX(8);
    const s = surf(x0);
    const t = decorT + rnd() * 1.2;
    put(x0, s - 1, t, "decor", 0.6);
    put(x0, s - 2, t + 0.05, "decor", 0.6);
    for (let dx = -2; dx <= 2; dx++)
      put(x0 + dx, s - 3, t + 0.1, "decor", 0.75);
    for (let dx = -1; dx <= 1; dx++)
      put(x0 + dx, s - 4, t + 0.15, "decor", 0.75);
    put(x0, s - 4, t + 0.15, "decor", 0.95, true);
  }

  // Flowers: shorter, curved stems, three shapes (the stiff tulip is gone).
  const flowers = Math.floor(cols / 5);
  for (let n = 0; n < flowers; n++) {
    const x0 = pickX(5);
    const s = surf(x0);
    const shape = Math.floor(rnd() * 3);
    const h = 2 + Math.floor(rnd() * 4);
    const dir = rnd() < 0.5 ? -1 : 1;
    const t = decorT + spread(x0) + rnd() * 0.8;
    for (let i = 1; i <= h; i++)
      put(x0 + bend(i, h, dir), s - i, t + i * 0.05, "decor", 0.55);
    const hx = x0 + bend(h, h, dir);
    const hy = s - h - 1;
    const tt = t + h * 0.05 + 0.3;
    if (shape === 0) {
      // daisy
      put(hx, hy, tt, "decor", 0.95, true);
      put(hx - 1, hy, tt + 0.02, "decor", 0.8);
      put(hx + 1, hy, tt + 0.02, "decor", 0.8);
      put(hx, hy - 1, tt + 0.04, "decor", 0.8);
      put(hx, hy + 1, tt + 0.04, "decor", 0.8);
    } else if (shape === 1) {
      // dandelion
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (
            Math.abs(dx) + Math.abs(dy) <= 2 &&
            (dx === 0 && dy === 0 ? true : rnd() < 0.75)
          ) {
            put(
              hx + dx,
              hy - 1 + dy,
              tt + 0.02 * (Math.abs(dx) + Math.abs(dy)),
              "decor",
              0.45,
            );
          }
        }
      }
      put(hx, hy - 1, tt, "decor", 0.95, true);
    } else {
      // cluster of buds
      put(hx, hy, tt, "decor", 0.95, true);
      put(hx - 2, hy + 1, tt + 0.05, "decor", 0.95, true);
      put(hx + 2, hy + 1, tt + 0.1, "decor", 0.95, true);
      put(hx - 1, hy + 2, tt + 0.05, "decor", 0.55);
      put(hx + 1, hy + 2, tt + 0.1, "decor", 0.55);
    }
  }

  // The sky (sun or moon, stars, clouds) shows up all together, right after
  // the ground, the tree and the decoration have finished.
  let skyT = 0;
  for (const c of map.values()) skyT = Math.max(skyT, c.t);
  skyT += 0.4;

  // Sun (light theme) and crescent moon with stars (dark theme), same spot.
  const sx = Math.round(cols * 0.86);
  const sy = Math.round(rows * 0.13);
  for (let dy = -6; dy <= 6; dy++) {
    for (let dx = -6; dx <= 6; dx++) {
      const d = Math.hypot(dx, dy);
      if (d <= 6)
        put(sx + dx, sy + dy, skyT + d * 0.02, "sun", 0.42 - (d / 6) * 0.14);
      if (d <= 6 && Math.hypot(dx - 3, dy + 1.5) > 5.2)
        put(sx + dx, sy + dy, skyT + d * 0.02, "moon", 0.85 - (d / 6) * 0.15);
    }
  }
  // A faint halo around the crescent: one ring of squares that fades out.
  const cres = (dx: number, dy: number): boolean =>
    Math.hypot(dx, dy) <= 6 && Math.hypot(dx - 3, dy + 1.5) > 5.2;
  const crescent: [number, number][] = [];
  for (let dy = -6; dy <= 6; dy++)
    for (let dx = -6; dx <= 6; dx++) if (cres(dx, dy)) crescent.push([dx, dy]);
  for (let dy = -9; dy <= 9; dy++) {
    for (let dx = -9; dx <= 9; dx++) {
      if (cres(dx, dy)) continue;
      let m = 99;
      for (const [qx, qy] of crescent)
        m = Math.min(m, Math.hypot(dx - qx, dy - qy));
      if (m < 2.8)
        put(sx + dx, sy + dy, skyT + m * 0.03, "moon", 0.2 * (1 - m / 2.8));
    }
  }
  for (let k = 0; k < 8; k++) {
    const ang = (k * Math.PI) / 4;
    for (const r of [8.5, 10.5]) {
      put(
        Math.round(sx + Math.cos(ang) * r),
        Math.round(sy + Math.sin(ang) * r),
        skyT + r * 0.005,
        "sun",
        0.3,
      );
    }
  }
  const skyH = Math.max(6, Math.round(ground * 0.34));
  for (let k = 0; k < Math.round(cols / 8); k++) {
    // slightly pushed toward the left and right edges
    const u = rnd() * 2 - 1;
    const sxn = 0.5 + 0.5 * Math.sign(u) * Math.pow(Math.abs(u), 0.75);
    put(
      2 + Math.floor(sxn * (cols - 4)),
      2 + Math.floor(rnd() * skyH),
      skyT + rnd() * 0.15,
      "moon",
      0.35 + 0.3 * rnd(),
      false,
      true,
    );
  }

  // Clouds drift across the sky.
  const clouds: Cloud[] = [];
  const nClouds = Math.min(7, Math.max(3, Math.round(cols / 55)));
  const skyTop = Math.round(rows * 0.05);
  const skyBottom = Math.max(skyTop + 4, Math.round(ground * 0.32));
  for (let n = 0; n < nClouds; n++) {
    const w = 12 + rnd() * 14;
    const h = 3 + rnd() * 2.5;
    const bumps = [0.2, 0.45, 0.72].map((f) => ({
      ex: w * f,
      rx: w * (0.2 + rnd() * 0.08),
      ry: h * (0.55 + rnd() * 0.4),
    }));
    const cc: [number, number][] = [];
    for (let dx = 0; dx <= w; dx++) {
      for (let dy = -Math.ceil(h); dy <= 0; dy++) {
        if (
          bumps.some(
            (b) =>
              Math.pow((dx - b.ex) / b.rx, 2) + Math.pow(dy / b.ry, 2) <= 1,
          )
        )
          cc.push([dx, dy]);
      }
    }
    clouds.push({
      cells: cc,
      x: rnd() * (cols + 40) - 20,
      y: skyTop + Math.round(rnd() * (skyBottom - skyTop)),
      v: 0.35 + rnd() * 0.5,
      w: Math.ceil(w),
    });
  }

  const cells = [...map.values()];
  cells.sort((a, b) => a.t - b.t);
  const last = cells[cells.length - 1];
  return {
    cells,
    clouds,
    // extra room so the slow fade-in of clouds and butterflies can finish
    endT: (last ? last.t : 0) + 1.5,
    cols,
    rows,
    ground,
    skyT,
  };
}

const DIGITS = "0123456789";

const easeOutBack = (t: number): number => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

// Tiny pixel butterfly: wings open, then wings folded.
const BUTTERFLY_OPEN: [number, number][] = [
  [-2, -1],
  [-1, -1],
  [1, -1],
  [2, -1],
  [-2, 0],
  [-1, 0],
  [0, 0],
  [1, 0],
  [2, 0],
  [-1, 1],
  [1, 1],
];
const BUTTERFLY_CLOSED: [number, number][] = [
  [-1, -1],
  [1, -1],
  [0, 0],
  [0, 1],
];

interface Petal {
  x: number;
  y: number;
  vx: number;
  vy: number;
  a: number;
  ph: number;
  fade: number;
  landed: boolean;
}
interface Butterfly {
  cx: number;
  cy: number;
  amp: number;
  drift: number;
  ph: number;
  ph2: number;
}

/** Starts the animation on the canvas. Returns a function that stops it. */
export function initPixelTree(
  canvas: HTMLCanvasElement,
  opts: PixelTreeOptions = {},
): () => void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};
  const g: CanvasRenderingContext2D = ctx;

  // The scene is longer now (ground, then tree, then the rest), so 5s by default.
  const duration = Math.max(0.8, opts.duration ?? 5);
  const seed = opts.seed ?? 1000 + Math.floor(Math.random() * 9000);
  console.info(`[pixel-tree] seed ${seed}`);
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let ink = "#888888";
  let dark = true;
  let scene: Scene | null = null;
  let sceneKey = "";
  let leaves: Cell[] = [];
  let flutter: Butterfly[] = [];
  let petals: Petal[] = [];
  // Shooting star (dark theme only): the first one after ~10 seconds on the page.
  let shoot: {
    x: number;
    y: number;
    vx: number;
    vy: number;
    age: number;
  } | null = null;
  let nextShoot = 10;
  let raf = 0;
  let start = 0;
  let lastT = 0;
  let clock = 0;
  let spawn = 0;
  let done = false;
  let cs = 1;
  let ox = 0;
  let oy = 0;
  let dpr = 1;
  let px = -1e9;
  let py = -1e9;
  let tx = -1e9;
  let ty = -1e9;

  function readColors(): void {
    const style = getComputedStyle(canvas);
    ink = style.getPropertyValue("--tree-ink").trim() || ink;
    dark = document.documentElement.dataset.theme !== "light";
  }

  function layout(): void {
    const W = canvas.width;
    const H = canvas.height;
    dpr = W / Math.max(1, canvas.clientWidth);
    const narrow = canvas.clientWidth < 700;
    // The tree takes about half the screen height; never wider than the screen.
    const byHeight = Math.min(
      10 * dpr,
      Math.max(4 * dpr, (H * 0.48) / TREE_ROWS),
    );
    cs = Math.min(byHeight, (W * 0.95) / 84) * (opts.scale ?? 1);
    const cols = Math.ceil(W / cs) + 1;
    const rows = Math.ceil(H / cs) + 1;
    ox = 0;
    oy = H - rows * cs;
    const align = narrow ? "center" : (opts.align ?? "center");
    const treeCx = Math.round(
      align === "left" ? cols * 0.3 : align === "right" ? cols * 0.7 : cols / 2,
    );
    const key = `${cols}x${rows}@${treeCx}`;
    if (key === sceneKey && scene) return;
    sceneKey = key;
    scene = build(seed, cols, rows, treeCx);
    const gr = scene.ground;
    // Leaves that can fall: canopy squares with nothing under them, so they
    // really come off the underside of the tree.
    const taken = new Set<number>();
    for (const c of scene.cells)
      if (c.kind === "leaf") taken.add(c.y * cols + c.x);
    leaves = scene.cells.filter(
      (c) =>
        c.kind === "leaf" &&
        c.y < gr - 14 &&
        !taken.has((c.y + 1) * cols + c.x),
    );
    const nFly = Math.min(4, Math.max(2, Math.round(cols / 50)));
    flutter = [];
    for (let i = 0; i < nFly; i++) {
      flutter.push({
        cx: Math.random() * cols,
        cy: gr - 7 - Math.random() * 6,
        amp: 6 + Math.random() * 12,
        drift: (Math.random() < 0.5 ? -1 : 1) * (0.4 + Math.random() * 0.5),
        ph: Math.random() * 6.28,
        ph2: Math.random() * 6.28,
      });
    }
  }

  function drawCells(sim: number, dt: number): void {
    if (!scene) return;
    const cells = scene.cells;
    const R = HOVER_PX * dpr;
    const pointer = px > -1e8;
    const twinkle = done && !reduce;
    g.font = `${Math.max(7 * dpr, cs * 1.15)}px ui-monospace, Menlo, Consolas, monospace`;
    g.textAlign = "center";
    g.textBaseline = "middle";

    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (c.t > sim) break;
      if ((c.kind === "sun" && dark) || (c.kind === "moon" && !dark)) continue;

      // A leaf that fell is hidden until it grows back.
      let back = 1;
      if (c.gone) {
        const q = clock - c.gone;
        if (q < 0) continue;
        if (q < 0.8) back = q / 0.8;
      }

      const age = sim - c.t;
      // Sky and decoration fade in softly; ground and tree pop with a bounce.
      const soft = c.kind === "decor" || c.kind === "sun" || c.kind === "moon";
      const fadeIn = soft ? clamp01(age / 1.2) : 1;
      const cx = ox + (c.x + 0.5) * cs;
      const cy = oy + (c.y + 0.5) * cs;

      let k = soft ? 1 : age >= POP ? 1 : easeOutBack(age / POP);
      if (twinkle && c.kind === "leaf")
        k *= 1 + 0.08 * Math.sin(clock * 1.6 + c.ph);
      k *= back;
      const s = cs * 0.8 * k;
      const x = cx - s / 2;
      const y = cy - s / 2;

      g.fillStyle = ink;
      g.globalAlpha = c.a * fadeIn;
      if (g.globalAlpha > 0.01) g.fillRect(x, y, s, s);
      if (!soft && age < FLASH) {
        g.globalAlpha = (1 - age / FLASH) * 0.9;
        g.fillRect(x, y, s, s);
      }
    }
    g.globalAlpha = 1;
  }

  /** Clouds and butterflies. They appear together with the sun or moon and the stars. */
  function drawSky(dt: number, sim: number): void {
    if (!scene) return;
    const sc = scene;
    const k = clamp01((sim - sc.skyT) / 1.5);
    if (k <= 0) return;
    const s = cs * 0.8;
    g.fillStyle = ink;

    // Clouds.
    g.globalAlpha = 0.16 * k;
    for (const cl of sc.clouds) {
      cl.x += cl.v * dt;
      if (cl.x > sc.cols + 10) cl.x = -cl.w - 10;
      const bx = Math.round(cl.x);
      for (const [dx, dy] of cl.cells) {
        g.fillRect(
          ox + (bx + dx + 0.1) * cs,
          oy + (cl.y + dy + 0.1) * cs,
          s,
          s,
        );
      }
    }

    // Butterflies drifting low over the meadow.
    g.globalAlpha = 0.4 * k;
    for (const b of flutter) {
      b.cx += b.drift * dt;
      if (b.cx > sc.cols + 6) b.cx = -6;
      else if (b.cx < -6) b.cx = sc.cols + 6;
      const bx = Math.round(
        b.cx +
          Math.sin(clock * 0.35 + b.ph) * b.amp +
          Math.sin(clock * 0.9 + b.ph2) * 2,
      );
      const by = Math.round(
        b.cy +
          Math.sin(clock * 0.5 + b.ph2) * 4 +
          Math.sin(clock * 2.3 + b.ph) * 0.8,
      );
      const shape =
        Math.floor(clock * 5 + b.ph * 3) % 2 === 0
          ? BUTTERFLY_OPEN
          : BUTTERFLY_CLOSED;
      for (const [dx, dy] of shape) {
        g.fillRect(ox + (bx + dx + 0.1) * cs, oy + (by + dy + 0.1) * cs, s, s);
      }
    }
    g.globalAlpha = 1;
  }

  function drawExtras(dt: number): void {
    if (!scene) return;
    const sc = scene;
    g.fillStyle = ink;

    // Falling leaves. Each one comes off a real square of the canopy, which
    // disappears and grows back a few seconds later.
    spawn += dt;
    while (spawn > 0.9) {
      spawn -= 0.9;
      if (petals.length >= 14 || !leaves.length) continue;
      for (let tries = 0; tries < 6; tries++) {
        const c = leaves[Math.floor(Math.random() * leaves.length)];
        if (c.gone && clock < c.gone + 1) continue;
        c.gone = clock + 8 + Math.random() * 5;
        petals.push({
          x: c.x,
          y: c.y + 1,
          vx: (Math.random() - 0.4) * 1.5,
          vy: 0.3 + Math.random(),
          a: Math.max(0.5, c.a),
          ph: Math.random() * 6.28,
          fade: 0,
          landed: false,
        });
        break;
      }
    }
    const ps = cs * 0.7;
    for (const p of petals) {
      if (!p.landed) {
        p.vy = Math.min(p.vy + 3 * dt, 3.2);
        p.x += (p.vx + Math.sin(clock * 1.6 + p.ph) * 2.2) * dt;
        p.y += p.vy * dt;
        if (p.y >= sc.ground - 1) {
          p.y = sc.ground - 1;
          p.landed = true;
        }
      } else {
        p.fade += dt / 1.2;
      }
      const gx = Math.round(p.x);
      const gy = Math.round(p.y);
      const cx = ox + (gx + 0.5) * cs;
      const cy = oy + (gy + 0.5) * cs;
      g.globalAlpha = Math.max(0, 1 - p.fade) * p.a;
      g.fillStyle = ink;
      g.fillRect(cx - ps / 2, cy - ps / 2, ps, ps);
    }
    petals = petals.filter((p) => p.fade < 1);

    // Shooting star: a short diagonal streak with a fading tail.
    if (dark && !reduce) {
      if (!shoot && clock >= nextShoot) {
        const dir = Math.random() < 0.5 ? -1 : 1;
        shoot = {
          x:
            sc.cols *
            (dir < 0 ? 0.4 + Math.random() * 0.5 : 0.1 + Math.random() * 0.5),
          y: 3 + Math.random() * sc.ground * 0.14,
          vx: dir * (34 + Math.random() * 10),
          vy: 12 + Math.random() * 8,
          age: 0,
        };
      }
      if (shoot) {
        const LIFE = 1.1;
        shoot.age += dt;
        shoot.x += shoot.vx * dt;
        shoot.y += shoot.vy * dt;
        const k = shoot.age / LIFE;
        if (k >= 1) {
          shoot = null;
          nextShoot = clock + 12 + Math.random() * 10;
        } else {
          const sp = Math.hypot(shoot.vx, shoot.vy);
          const ux = shoot.vx / sp;
          const uy = shoot.vy / sp;
          const q = cs * 0.8;
          g.fillStyle = ink;
          for (let i = 0; i < 10; i++) {
            g.globalAlpha = 0.9 * (1 - i / 10) * (1 - k);
            const gx = Math.round(shoot.x - ux * i);
            const gy = Math.round(shoot.y - uy * i);
            g.fillRect(ox + (gx + 0.1) * cs, oy + (gy + 0.1) * cs, q, q);
          }
        }
      }
    }
    g.globalAlpha = 1;
  }

  function fit(): void {
    const d = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(canvas.clientWidth * d);
    canvas.height = Math.round(canvas.clientHeight * d);
    layout();
    if (reduce && scene) {
      g.clearRect(0, 0, canvas.width, canvas.height);
      drawCells(Infinity, 0);
    }
  }

  function frame(now: number): void {
    if (!start) start = now;
    const dt = Math.min(0.05, lastT ? (now - lastT) / 1000 : 0);
    lastT = now;
    clock += dt;

    // The glow follows the pointer a little behind it, which keeps it calm.
    if (tx > -1e8) {
      if (px < -1e8) {
        px = tx;
        py = ty;
      } else {
        const k = Math.min(1, dt * 3);
        px += (tx - px) * k;
        py += (ty - py) * k;
      }
    } else {
      px = -1e9;
      py = -1e9;
    }

    if (scene) {
      const sim = ((now - start) / 1000 / duration) * scene.endT;
      if (!done && sim >= scene.endT) {
        done = true;
      }
      g.clearRect(0, 0, canvas.width, canvas.height);
      const at = done ? Infinity : sim;
      drawCells(at, dt);
      drawSky(dt, at);
      if (done) drawExtras(dt);
    }
    raf = requestAnimationFrame(frame);
  }

  const onMove = (e: PointerEvent): void => {
    const rect = canvas.getBoundingClientRect();
    const d = canvas.width / Math.max(1, canvas.clientWidth);
    tx = (e.clientX - rect.left) * d;
    ty = (e.clientY - rect.top) * d;
  };
  const onLeave = (): void => {
    tx = -1e9;
    ty = -1e9;
  };

  readColors();
  fit();

  const resize = new ResizeObserver(fit);
  resize.observe(canvas);
  // The theme toggle changes CSS variables through these attributes.
  const theme = new MutationObserver(() => {
    readColors();
    if (reduce && scene) {
      g.clearRect(0, 0, canvas.width, canvas.height);
      drawCells(Infinity, 0);
    }
  });
  theme.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme", "data-theme-pref", "data-tint"],
  });

  if (reduce) {
    done = true;
  } else {
    raf = requestAnimationFrame(frame);
  }

  return () => {
    cancelAnimationFrame(raf);
    resize.disconnect();
    theme.disconnect();
  };
}
