/**
 * Pixel scene: a tree made of small squares that grows from the ground when
 * the page loads, with a small world around it (hills, grass, flowers,
 * mushrooms, a sun or moon, clouds and butterflies).
 * Drawn on a fixed, full-viewport canvas.
 *
 * Every color comes from a CSS variable set on the canvas (see PixelTree.astro):
 * --tree-<tone>, one per entry in TONES. A missing one falls back to --tree-ink.
 * The variables are re-read while the animation runs, so a site theme or tint
 * that changes them also recolors the scene.
 *
 * When --tree-ink is itself a color (not black, white or gray), the site is in
 * its RGB mode and every square, the tree included, uses that one color.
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

const TONES = [
  "trunk",
  "branch",
  "leaf-1",
  "leaf-2",
  "leaf-3",
  "blossom-1",
  "blossom-2",
  "grass-1",
  "grass-2",
  "stem",
  "petal-1",
  "petal-2",
  "petal-3",
  "center",
  "cap",
  "cap-dot",
  "stalk",
  "sun",
  "moon",
  "star",
  "cloud",
  "butterfly-1",
  "butterfly-2",
] as const;
export type Tone = (typeof TONES)[number];

type Kind = "wood" | "twig" | "leaf" | "ground" | "decor" | "sun" | "moon";

export interface Cell {
  x: number;
  y: number;
  t: number;
  kind: Kind;
  tone: Tone;
  /** Opacity of the square. */
  a: number;
  /** Phase of the leaf twinkle. */
  ph: number;
  /** What a click paints. Tree squares have none: they are always colored. */
  obj?: string;
  /** Clock time when a fallen leaf grows back. 0 when the leaf is in place. */
  gone: number;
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
      // tone and opacity are set once the whole tree exists
      map.set(k, { x, y, t, kind, tone: "trunk", a: 1, ph: 0, gone: 0 });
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
      for (const dir of [-1, 1]) {
        grow(
          x,
          y,
          ang + dir * (0.35 + rand() * 0.4),
          len * (0.55 + rand() * 0.13),
          r1 * 0.9,
          depth + 1,
          tEnd,
        );
      }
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
      c.tone = "trunk";
    } else if (c.kind === "twig") {
      c.a = 0.75;
      c.tone = "branch";
    } else {
      const h = clamp01((GROUND - c.y - 15) / 65);
      const v =
        0.5 * vnoise(c.x * 0.14, c.y * 0.14) +
        0.5 * h +
        (0.12 * (CX - c.x)) / CX +
        (j - 0.5) * 0.24;
      c.a = 0.2 + 0.6 * clamp01(v);
      c.tone = c.a < 0.42 ? "leaf-1" : c.a < 0.6 ? "leaf-2" : "leaf-3";
      if (hash(c.x * 11 + 7, c.y * 17 + 3) < 0.05 + 0.13 * h) {
        c.a = 0.95;
        c.tone = j < 0.65 ? "blossom-1" : "blossom-2";
      }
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

  let obj = ""; // the thing being built
  // The sun and the moon are painted in three parts: top, middle and bottom.
  const band = (dy: number): number => (dy < -2 ? 0 : dy <= 2 ? 1 : 2);

  function put(
    x: number,
    y: number,
    t: number,
    kind: Kind,
    a: number,
    tone: Tone,
  ): void {
    if (x < 0 || x >= cols || y < 0 || y >= rows) return;
    // The moon gets its own key space, so it can sit on the same squares as the sun.
    const k = y * cols + x + (kind === "moon" ? cols * rows : 0);
    const e = map.get(k);
    if (!e) {
      const ph = hash(x * 3 + 1, y * 5 + 2) * 6.283;
      map.set(k, { x, y, t, kind, tone, a, ph, gone: 0, obj });
      return;
    }
    if (RANK[kind] > RANK[e.kind]) {
      e.kind = kind;
      e.t = t;
      e.a = a;
      e.tone = tone;
      e.obj = obj;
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
  const grass = (x: number): Tone =>
    hash(x * 7, 31) < 0.5 ? "grass-1" : "grass-2";

  for (let x = 0; x < cols; x++) {
    const s = surf(x);
    const tg = gT(x);
    obj = `grass:${Math.floor((x - treeCx) / 8)}`;
    put(x, s, tg, "ground", 0.6 + 0.3 * hash(x * 5 + 1, 9), grass(x));
    if (rnd() < 0.3) put(x, s + 1, tg + 0.03, "ground", 0.45, "grass-1");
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
    const a = 0.6 + 0.35 * rnd();
    obj = `grass:${Math.floor((x - treeCx) / 8)}`;
    for (let i = 1; i <= h; i++) {
      const t = tg + i * 0.04 + rnd() * 0.1;
      put(x + lean(i, h, dir), s - i, t, "ground", a, grass(x));
    }
  }

  // Decoration (mushrooms and flowers) shows up after the tree has finished.
  const decorT = tree.endT + TREE_DELAY + 0.2;
  const spread = (x: number): number => (away(x) / Math.max(1, cols / 2)) * 1.0;

  // Mushrooms.
  const shrooms = Math.floor(cols / 45) + 1;
  for (let n = 0; n < shrooms; n++) {
    const x0 = pickX(8);
    obj = `mushroom:${n}`;
    const s = surf(x0);
    const t = decorT + rnd() * 1.2;
    put(x0, s - 1, t, "decor", 0.9, "stalk");
    put(x0, s - 2, t + 0.05, "decor", 0.9, "stalk");
    for (let dx = -2; dx <= 2; dx++)
      put(x0 + dx, s - 3, t + 0.1, "decor", 1, "cap");
    for (let dx = -1; dx <= 1; dx++)
      put(x0 + dx, s - 4, t + 0.15, "decor", 1, dx ? "cap" : "cap-dot");
  }

  // Flowers: shorter, curved stems, three shapes. Each one picks a petal color.
  const petalTones: Tone[] = ["petal-1", "petal-2", "petal-3"];
  const flowers = Math.floor(cols / 5);
  for (let n = 0; n < flowers; n++) {
    const x0 = pickX(5);
    obj = `flower:${n}`;
    const s = surf(x0);
    const shape = Math.floor(rnd() * 3);
    const h = 2 + Math.floor(rnd() * 4);
    const dir = rnd() < 0.5 ? -1 : 1;
    const t = decorT + spread(x0) + rnd() * 0.8;
    const petal = petalTones[Math.floor(hash(x0, n) * 3)];
    for (let i = 1; i <= h; i++)
      put(x0 + bend(i, h, dir), s - i, t + i * 0.05, "decor", 0.85, "stem");
    const hx = x0 + bend(h, h, dir);
    const hy = s - h - 1;
    const tt = t + h * 0.05 + 0.3;
    if (shape === 0) {
      // daisy
      put(hx, hy, tt, "decor", 1, "center");
      put(hx - 1, hy, tt + 0.02, "decor", 0.95, petal);
      put(hx + 1, hy, tt + 0.02, "decor", 0.95, petal);
      put(hx, hy - 1, tt + 0.04, "decor", 0.95, petal);
      put(hx, hy + 1, tt + 0.04, "decor", 0.95, petal);
    } else if (shape === 1) {
      // dandelion (the center goes first: a later put cannot repaint a square)
      put(hx, hy - 1, tt, "decor", 1, "center");
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const d = Math.abs(dx) + Math.abs(dy);
          if (d > 0 && d <= 2 && rnd() < 0.75)
            put(hx + dx, hy - 1 + dy, tt + 0.02 * d, "decor", 0.8, petal);
        }
      }
    } else {
      // cluster of buds
      put(hx, hy, tt, "decor", 1, petal);
      put(hx - 2, hy + 1, tt + 0.05, "decor", 1, petal);
      put(hx + 2, hy + 1, tt + 0.1, "decor", 1, petal);
      put(hx - 1, hy + 2, tt + 0.05, "decor", 0.85, "stem");
      put(hx + 1, hy + 2, tt + 0.1, "decor", 0.85, "stem");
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
  const cres = (dx: number, dy: number): boolean =>
    Math.hypot(dx, dy) <= 6 && Math.hypot(dx - 3, dy + 1.5) > 5.2;
  const crescent: [number, number][] = [];
  for (let dy = -6; dy <= 6; dy++) {
    for (let dx = -6; dx <= 6; dx++) {
      const d = Math.hypot(dx, dy);
      obj = `sun:${band(dy)}`;
      if (d <= 6)
        put(sx + dx, sy + dy, skyT + d * 0.02, "sun", 1 - d / 24, "sun");
      if (cres(dx, dy)) {
        crescent.push([dx, dy]);
        obj = `moon:${band(dy)}`;
        put(sx + dx, sy + dy, skyT + d * 0.02, "moon", 0.95 - d / 40, "moon");
      }
    }
  }
  // A faint halo around the crescent: one ring of squares that fades out.
  for (let dy = -9; dy <= 9; dy++) {
    for (let dx = -9; dx <= 9; dx++) {
      if (cres(dx, dy)) continue;
      let m = 99;
      for (const [qx, qy] of crescent)
        m = Math.min(m, Math.hypot(dx - qx, dy - qy));
      if (m < 2.8) {
        const a = 0.2 * (1 - m / 2.8);
        obj = `moon:${band(dy)}`;
        put(sx + dx, sy + dy, skyT + m * 0.03, "moon", a, "moon");
      }
    }
  }
  for (let k = 0; k < 8; k++) {
    const ang = (k * Math.PI) / 4;
    for (const r of [8.5, 10.5]) {
      const x = Math.round(sx + Math.cos(ang) * r);
      const y = Math.round(sy + Math.sin(ang) * r);
      obj = `sun:${band(y - sy)}`;
      put(x, y, skyT + r * 0.005, "sun", 0.7, "sun");
    }
  }
  const skyH = Math.max(6, Math.round(ground * 0.34));
  for (let k = 0; k < Math.round(cols / 8); k++) {
    // slightly pushed toward the left and right edges
    const u = rnd() * 2 - 1;
    const sxn = 0.5 + 0.5 * Math.sign(u) * Math.pow(Math.abs(u), 0.75);
    const x = 2 + Math.floor(sxn * (cols - 4));
    const y = 2 + Math.floor(rnd() * skyH);
    obj = `star:${k}`;
    put(x, y, skyT + rnd() * 0.15, "moon", 0.5 + 0.4 * rnd(), "star");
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
  tone: Tone;
  ph: number;
  fade: number;
  landed: boolean;
}
interface Butterfly {
  /** Where it was last drawn, in cells. */
  x?: number;
  y?: number;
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

  const colors = {} as Record<Tone, string>;
  let colorsAt = 0;
  let dark = true;
  let mono = false;
  // From --tree-dim: how strong everything around a colored tree is (0 to 1).
  // 0 means unset: the black and white look.
  let dim = 0;
  // From --tree-paint: 1 keeps everything but the tree black and white until
  // it is clicked or dragged over. Paint stays until the page is reloaded.
  let paint = false;
  let ink = "#888888";
  const painted = new Set<string>();
  // Which things sit on each square, so painting never has to scan the scene.
  const things = new Map<number, string[]>();
  const probe = document.createElement("canvas").getContext("2d", {
    willReadFrequently: true,
  });

  /** True when the color is clearly not black, white or gray. */
  function isColor(css: string): boolean {
    if (!probe) return false;
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = css;
    probe.fillRect(0, 0, 1, 1);
    const [r, gr, b] = probe.getImageData(0, 0, 1, 1).data;
    return Math.max(r, gr, b) - Math.min(r, gr, b) > 60;
  }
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

  function readColors(): void {
    const style = getComputedStyle(canvas);
    // Accepts any CSS color, or bare RGB channels such as "255 90 160".
    const read = (name: string, fallback: string): string => {
      const v = style.getPropertyValue(name).trim();
      if (!v) return fallback;
      return /^\d+[\s,]+\d+[\s,]+\d+$/.test(v) ? `rgb(${v})` : v;
    };
    ink = read("--tree-ink", "#888888");
    mono = isColor(ink);
    paint = read("--tree-paint", "0") === "1";
    dim = mono ? 0 : Number(read("--tree-dim", "0")) || 0;
    for (const tone of TONES)
      colors[tone] = mono ? ink : read(`--tree-${tone}`, ink);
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
    things.clear();
    for (const c of scene.cells) {
      if (!c.obj) continue;
      const k = c.y * cols + c.x;
      things.set(k, [...(things.get(k) ?? []), c.obj]);
    }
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

  function drawCells(sim: number): void {
    if (!scene) return;
    const twinkle = done && !reduce;

    for (const c of scene.cells) {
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
      // Colored tree squares are lifted to stay vivid. The meadow and the sun
      // are faint, so the tree stands out.
      const tree = c.kind === "wood" || c.kind === "twig" || c.kind === "leaf";
      const faint =
        c.kind === "ground" || c.kind === "decor"
          ? 0.5
          : c.kind === "sun"
            ? 0.4
            : 1;
      const alpha = tree && !mono ? 0.45 + 0.55 * c.a : c.a * (dim || faint);
      const isPainted = paint && !!c.obj && painted.has(c.obj);
      const cx = ox + (c.x + 0.5) * cs;
      const cy = oy + (c.y + 0.5) * cs;

      let k = soft ? 1 : age >= POP ? 1 : easeOutBack(age / POP);
      if (twinkle && c.kind === "leaf")
        k *= 1 + 0.08 * Math.sin(clock * 1.6 + c.ph);
      if (twinkle && c.tone === "star")
        k *= 1 + 0.25 * Math.sin(clock * 2 + c.ph);
      k *= back;
      const s = cs * 0.8 * k;
      const x = cx - s / 2;
      const y = cy - s / 2;

      g.fillStyle = paint && c.obj && !isPainted ? ink : colors[c.tone];
      g.globalAlpha = (isPainted ? c.a : alpha) * fadeIn;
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

    // Clouds.
    sc.clouds.forEach((cl, i) => {
      const on = paint && painted.has(`cloud:${i}`);
      g.fillStyle = paint && !on ? ink : colors.cloud;
      g.globalAlpha = (on ? 0.6 : dim ? 0.35 * dim : 0.16) * k;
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
    });

    // Butterflies drifting low over the meadow.
    flutter.forEach((b, i) => {
      const on = paint && painted.has(`butterfly:${i}`);
      const tone = colors[i % 2 ? "butterfly-2" : "butterfly-1"];
      g.fillStyle = paint && !on ? ink : tone;
      g.globalAlpha = (on ? 1 : dim ? 0.9 * dim : 0.4) * k;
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
      b.x = bx;
      b.y = by;
      const shape =
        Math.floor(clock * 5 + b.ph * 3) % 2 === 0
          ? BUTTERFLY_OPEN
          : BUTTERFLY_CLOSED;
      for (const [dx, dy] of shape) {
        g.fillRect(ox + (bx + dx + 0.1) * cs, oy + (by + dy + 0.1) * cs, s, s);
      }
    });
    g.globalAlpha = 1;
  }

  function drawExtras(dt: number): void {
    if (!scene) return;
    const sc = scene;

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
          a: Math.max(0.7, c.a),
          tone: c.tone,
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
      const cx = ox + (Math.round(p.x) + 0.5) * cs;
      const cy = oy + (Math.round(p.y) + 0.5) * cs;
      g.globalAlpha = Math.max(0, 1 - p.fade) * p.a;
      g.fillStyle = colors[p.tone];
      g.fillRect(cx - ps / 2, cy - ps / 2, ps, ps);
    }
    petals = petals.filter((p) => p.fade < 1);

    // Shooting star: a short diagonal streak with a fading tail.
    if (dark) {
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
          g.fillStyle = colors.star;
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

  const BRUSH = 2.5; // radius in squares; squares are small, so be generous

  /** The names of the things under the brush. */
  function thingsAt(x: number, y: number): string[] {
    if (!scene) return [];
    const { cols, clouds } = scene;
    const found: string[] = [];
    const add = (id: string): void => {
      found.push(id);
    };
    for (let gy = Math.floor(y - BRUSH); gy <= y + BRUSH; gy++) {
      for (let gx = Math.floor(x - BRUSH); gx <= x + BRUSH; gx++) {
        if (gx < 0 || gx >= cols) continue;
        const d = Math.hypot(gx + 0.5 - x, gy + 0.5 - y);
        if (d > BRUSH) continue;
        for (const id of things.get(gy * cols + gx) ?? []) {
          const sky = id.startsWith("sun") || id.startsWith("moon");
          if (id.startsWith(dark ? "sun" : "moon")) continue;
          // only the square under the pointer, so one click paints one part
          if (!sky || d < 0.75) add(id);
        }
      }
    }
    flutter.forEach((f, i) => {
      if (f.x !== undefined && Math.hypot(f.x + 0.5 - x, f.y! + 0.5 - y) < 4)
        add(`butterfly:${i}`);
    });
    clouds.forEach((cl, i) => {
      const near = ([dx, dy]: [number, number]): boolean =>
        Math.hypot(Math.round(cl.x) + dx + 0.5 - x, cl.y + dy + 0.5 - y) <
        BRUSH;
      if (cl.cells.some(near)) add(`cloud:${i}`);
    });
    return found;
  }

  /** Paints everything under the brush. True when it touched something. */
  function paintAt(x: number, y: number): boolean {
    const found = thingsAt(x, y);
    for (const id of found) painted.add(id);
    return found.length > 0;
  }

  // The canvas ignores the pointer, so the brush is read from the window.
  let brush: { x: number; y: number; onThing: boolean } | null = null;

  const toGrid = (e: PointerEvent): [number, number] => {
    const rect = canvas.getBoundingClientRect();
    return [
      ((e.clientX - rect.left) * dpr - ox) / cs,
      ((e.clientY - rect.top) * dpr - oy) / cs,
    ];
  };

  // Links, buttons, fields and text keep their normal behavior.
  const isContent = (el: Element): boolean =>
    !!el.closest("a, button, input, textarea, select, label") ||
    [...el.childNodes].some(
      (n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim(),
    );
  /** A pointing hand over anything that can still be painted. */
  const setCursor = (on: boolean): void => {
    const cursor = on ? "pointer" : "";
    if (document.body.style.cursor !== cursor)
      document.body.style.cursor = cursor;
  };
  const onDown = (e: PointerEvent): void => {
    const el = e.target as Element;
    if (!paint || e.button !== 0) return;
    if (isContent(el)) return;
    const [x, y] = toGrid(e);
    brush = { x, y, onThing: paintAt(x, y) };
    if (reduce) drawStill();
  };
  const onMove = (e: PointerEvent): void => {
    if (!paint) return;
    const [x, y] = toGrid(e);
    setCursor(
      !isContent(e.target as Element) &&
        thingsAt(x, y).some((id) => !painted.has(id)),
    );
    if (!brush) return;
    // Fill the gap between two events, so a fast drag skips nothing.
    const steps = Math.ceil(Math.hypot(x - brush.x, y - brush.y) / BRUSH) || 1;
    for (let i = 1; i <= steps; i++) {
      paintAt(
        brush.x + ((x - brush.x) * i) / steps,
        brush.y + ((y - brush.y) * i) / steps,
      );
    }
    brush.x = x;
    brush.y = y;
    if (reduce) drawStill();
  };
  const onUp = (): void => {
    brush = null;
  };
  // Dragging must not select the page. On touch screens a drag that starts on a
  // thing paints; one that starts on empty space still scrolls.
  const onSelect = (e: Event): void => {
    if (brush) e.preventDefault();
  };
  const onTouchMove = (e: TouchEvent): void => {
    if (brush?.onThing) e.preventDefault();
  };
  const listeners: [string, EventListener][] = [
    ["pointerdown", onDown as EventListener],
    ["pointermove", onMove as EventListener],
    ["pointerup", onUp],
    ["pointercancel", onUp],
    ["selectstart", onSelect],
    ["touchmove", onTouchMove as EventListener],
  ];

  /** The still picture for people who prefer reduced motion. */
  function drawStill(): void {
    g.clearRect(0, 0, canvas.width, canvas.height);
    drawCells(Infinity);
  }

  function fit(): void {
    const d = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(canvas.clientWidth * d);
    canvas.height = Math.round(canvas.clientHeight * d);
    layout();
    if (reduce) drawStill();
  }

  function frame(now: number): void {
    if (!start) start = now;
    const dt = Math.min(0.05, lastT ? (now - lastT) / 1000 : 0);
    lastT = now;
    clock += dt;
    // Picks up colors that change without touching an attribute (animated RGB).
    if (now - colorsAt > 100) {
      colorsAt = now;
      readColors();
    }

    if (scene) {
      const sim = ((now - start) / 1000 / duration) * scene.endT;
      if (sim >= scene.endT) done = true;
      g.clearRect(0, 0, canvas.width, canvas.height);
      const at = done ? Infinity : sim;
      drawCells(at);
      drawSky(dt, at);
      if (done) drawExtras(dt);
    }
    raf = requestAnimationFrame(frame);
  }

  readColors();
  if (reduce) done = true;
  fit();

  const resize = new ResizeObserver(fit);
  resize.observe(canvas);
  // The theme toggle changes CSS variables through these attributes.
  const theme = new MutationObserver(() => {
    readColors();
    if (reduce) drawStill();
  });
  theme.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme", "data-theme-pref", "data-tint", "style"],
  });

  for (const [type, fn] of listeners)
    window.addEventListener(type, fn, {
      passive: type !== "touchmove" && type !== "selectstart",
    });
  if (!reduce) raf = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(raf);
    resize.disconnect();
    theme.disconnect();
    for (const [type, fn] of listeners) window.removeEventListener(type, fn);
    setCursor(false);
  };
}
