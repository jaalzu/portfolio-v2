/**
 * fortune-cookie.ts
 * Lógica de la galleta. Se importa desde FortuneCookie.astro.
 *
 * Click 1-3: grietas + migas que caen. Click 4: se parte, saltan pedazos
 * y aparece el papelito. Una vez abierta no se vuelve a armar hasta recargar.
 */

const I18N = {
  es: {
    label: "Romper la galleta",
    opened: "Galleta abierta",
    title: "Rompé tu galleta de la fortuna",
  },
  en: {
    label: "Crack the cookie",
    opened: "Cookie opened",
    title: "Crack your fortune cookie",
  },
} as const;
type Lang = keyof typeof I18N;

const MAX_CRACKS = 3; // clicks que agrietan; el siguiente la abre
const AMP = [0, 1.2, 2, 3]; // temblor muy leve por etapa

/* ---------- física de las migas ---------- */
const SVG_NS = "http://www.w3.org/2000/svg";
type Pt = [number, number];
// de dónde salen las migas: puntos sobre las grietas del svg (coords del viewBox).
// Si tocás el dibujo, actualizá estos puntos.
const STAGE_PTS: Pt[][] = [
  [],
  [
    [138, 91],
    [141, 88],
    [149, 87],
    [152, 92],
    [137, 85],
    [140, 82],
  ],
  [
    [129, 86],
    [125, 91],
    [118, 93],
    [160, 93],
    [164, 99],
    [171, 101],
  ],
  [
    [112, 99],
    [111, 106],
    [178, 108],
    [177, 116],
    [118, 93],
    [171, 101],
  ],
];
// al romper: la unión de arriba, las grietas y el borde de la separación
const BREAK_PTS: Pt[] = [
  [136, 80],
  [140, 82],
  [137, 85],
  [141, 88],
  [138, 92],
  [140, 104],
  [142, 118],
  [144, 132],
  [146, 146],
  [129, 86],
  [152, 92],
  [160, 93],
];
const GROUND: [number, number] = [216, 201]; // rango de y donde quedan las migas
const GRAVITY = 0.0011; // unidades del viewBox por ms²

const rand = (a: number, b: number) => a + Math.random() * (b - a);

// polígono irregular centrado en (0,0)
function blob(r: number, sides: number) {
  const rot = Math.random() * Math.PI * 2;
  const pts: string[] = [];
  for (let i = 0; i < sides; i++) {
    const a = rot + (i / sides) * Math.PI * 2 + rand(-0.25, 0.25);
    const k = rand(0.55, 1.15);
    pts.push(
      `${(Math.cos(a) * r * k).toFixed(2)},${(Math.sin(a) * r * k * 0.85).toFixed(2)}`,
    );
  }
  return pts.join(" ");
}

// simula el vuelo (tiro parabólico + un rebote) y lo devuelve como keyframes
function flight(
  x0: number,
  y0: number,
  vx: number,
  vy: number,
  spin: number,
  groundY: number,
) {
  const dt = 16;
  let x = x0,
    y = y0,
    t = 0,
    rot = 0,
    bounced = false;
  const pts = [{ t, x, y, rot }];
  while (t < 2600) {
    t += dt;
    vy += GRAVITY * dt;
    x += vx * dt;
    y += vy * dt;
    rot += spin * dt;
    if (y >= groundY) {
      y = groundY;
      if (!bounced && vy > 0.06) {
        bounced = true;
        vy = -vy * 0.32;
        vx *= 0.55;
        spin *= 0.5;
      } else {
        pts.push({ t, x, y, rot });
        break;
      }
    }
    pts.push({ t, x, y, rot });
  }
  const total = pts[pts.length - 1].t;
  const tf = (p: (typeof pts)[number]) =>
    `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) rotate(${p.rot.toFixed(0)}deg)`;
  return {
    duration: total,
    frames: pts.map((p) => ({ transform: tf(p), offset: p.t / total })),
    last: tf(pts[pts.length - 1]),
  };
}

/**
 * Suelta `count` pedazos desde alguno de los puntos `pts`.
 * `big` = probabilidad de que sea un pedazo grande (con cara interior) y no una miga.
 * `power` escala la violencia del salto.
 */
function burst(
  debris: SVGGElement,
  pts: Pt[],
  count: number,
  big: number,
  power: number,
  still: boolean,
) {
  for (let i = 0; i < count; i++) {
    const [px, py] = pts[Math.floor(Math.random() * pts.length)];
    const x0 = px + rand(-1.5, 1.5);
    const y0 = py + rand(-1, 1);

    const chunk = Math.random() < big;
    const dot = !chunk && Math.random() < 0.45;
    const el = document.createElementNS(SVG_NS, "polygon");
    el.setAttribute(
      "points",
      blob(chunk ? rand(2.3, 4.2) : rand(0.8, 1.5), chunk ? 5 : 4),
    );
    el.setAttribute(
      "class",
      `piece${chunk ? " piece--chunk" : ""}${dot ? " piece--dot" : ""}`,
    );

    const side = Math.random() < 0.5 ? -1 : 1;
    const vx = side * rand(0.015, 0.075) * power;
    const vy = -rand(0.0, chunk ? 0.26 : 0.1) * power;
    const spin = side * rand(0.1, chunk ? 0.5 : 0.9);
    const groundY = rand(GROUND[0], GROUND[1]);

    const fl = flight(x0, y0, vx, vy, spin, groundY);
    el.style.transform = fl.frames[0].transform;
    debris.appendChild(el);

    if (still) {
      el.style.transform = fl.last; // reduced motion: ya está en el piso
    } else {
      el.animate(fl.frames, {
        duration: fl.duration,
        easing: "linear",
        fill: "forwards",
      });
      el.style.transform = fl.last;
    }
  }
}

// 👉 Si tu I18nSync guarda el idioma en otro lado, cambiá solo esta función.
const getLang = (): Lang =>
  (document.documentElement.lang || "es").toLowerCase().startsWith("en")
    ? "en"
    : "es";

const reduceMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

type Instance = { root: HTMLElement; render: () => void };
const instances = new Set<Instance>();

new MutationObserver(() => {
  instances.forEach((i) =>
    i.root.isConnected ? i.render() : instances.delete(i),
  );
}).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ["lang", "data-lang"],
});

function init(root: HTMLElement) {
  if (root.dataset.ready) return;
  root.dataset.ready = "1";

  const fortunes = JSON.parse(root.dataset.fortunes || "{}") as Record<
    Lang,
    string[]
  >;
  const btn = root.querySelector<HTMLButtonElement>(".cookie-btn")!;
  const cookie = root.querySelector<SVGGElement>(".cookie")!;
  const debris = root.querySelector<SVGGElement>(".debris")!;
  const paper = root.querySelector<HTMLElement>(".paper")!;
  const paperText = root.querySelector<HTMLElement>(".paper__text")!;
  const title = root.querySelector<HTMLElement>(".fortune__title")!;

  let stage = 0;
  let idx = 0;

  const render = () => {
    const t = I18N[getLang()];
    const broken = root.hasAttribute("data-broken");
    btn.setAttribute("aria-label", broken ? t.opened : t.label);
    title.textContent = t.title;
    paperText.textContent = fortunes[getLang()]?.[idx] ?? "";
  };

  const shake = (n: number) => {
    if (reduceMotion()) return;
    const a = AMP[n];
    cookie.animate(
      [
        { transform: "translate(0,0) rotate(0deg)" },
        {
          transform: `translate(${-a}px,0) rotate(${-a * 0.5}deg)`,
          offset: 0.25,
        },
        {
          transform: `translate(${a}px,0) rotate(${a * 0.5}deg)`,
          offset: 0.5,
        },
        {
          transform: `translate(${-a * 0.5}px,0) rotate(${-a * 0.25}deg)`,
          offset: 0.75,
        },
        { transform: "translate(0,0) rotate(0deg)" },
      ],
      { duration: 360, easing: "ease-out" },
    );
  };

  // el golpe seco al partirse: se aplasta un instante
  const snap = () => {
    if (reduceMotion()) return;
    cookie.animate(
      [
        { transform: "scale(1, 1)" },
        { transform: "scale(1.04, 0.96)", offset: 0.3 },
        { transform: "scale(0.99, 1.01)", offset: 0.65 },
        { transform: "scale(1, 1)" },
      ],
      { duration: 340, easing: "ease-out" },
    );
  };

  btn.addEventListener("click", () => {
    // ya abierta: no se vuelve a armar hasta recargar
    if (root.hasAttribute("data-broken")) return;
    const still = reduceMotion();

    if (stage < MAX_CRACKS) {
      stage += 1;
      root.dataset.stage = String(stage);
      shake(stage);
      // migas finas que se desprenden del tramo que se acaba de agrietar
      burst(
        debris,
        STAGE_PTS[stage],
        3 + stage,
        0.12,
        0.6 + stage * 0.15,
        still,
      );
      return;
    }

    idx = Math.floor(Math.random() * fortunes.es.length);
    root.setAttribute("data-broken", "");
    paper.setAttribute("aria-hidden", "false");
    render();
    snap();
    // pedazos grandes + migas, saltando desde todo el pliegue
    burst(debris, BREAK_PTS, 9, 1, 1.2, still);
    burst(debris, BREAK_PTS, 12, 0.1, 1, still);
  });

  instances.add({ root, render });
  render();
}

const initAll = () =>
  document.querySelectorAll<HTMLElement>("[data-fortune]").forEach(init);

document.addEventListener("astro:page-load", initAll);
initAll();
