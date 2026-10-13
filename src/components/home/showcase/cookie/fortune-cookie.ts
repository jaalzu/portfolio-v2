/**
 * fortune-cookie.ts
 * Lógica de la galleta. Se importa desde FortuneCookie.astro.
 *
 * Click 1-3: grietas. Click 4: se abre y aparece el papelito.
 * Click otra vez sobre la galleta abierta: vuelve a empezar (otra frase).
 */

const I18N = {
  es: {
    label: "Romper la galleta",
    title: "Galleta de la fortuna",
    again: "Otra galleta",
  },
  en: {
    label: "Crack the cookie",
    title: "Fortune cookie",
    again: "Another cookie",
  },
} as const;
type Lang = keyof typeof I18N;

const MAX_CRACKS = 3; // clicks que agrietan; el siguiente la abre
const AMP = [0, 1.2, 2, 3]; // temblor muy leve por etapa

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
  const paper = root.querySelector<HTMLElement>(".paper")!;
  const paperText = root.querySelector<HTMLElement>(".paper__text")!;
  const title = root.querySelector<HTMLElement>(".fortune__title")!;

  let stage = 0;
  let idx = 0;
  let lastIdx = -1;

  const render = () => {
    const t = I18N[getLang()];
    const broken = root.hasAttribute("data-broken");
    btn.setAttribute("aria-label", broken ? t.again : t.label);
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

  const pickFortune = () => {
    const len = fortunes.es.length;
    do {
      idx = Math.floor(Math.random() * len);
    } while (idx === lastIdx && len > 1);
    lastIdx = idx;
  };

  const restart = () => {
    stage = 0;
    root.dataset.stage = "0";
    root.removeAttribute("data-broken");
    paper.setAttribute("aria-hidden", "true");
    render();
  };

  btn.addEventListener("click", () => {
    // ya abierta: un click más y vuelve a empezar
    if (root.hasAttribute("data-broken")) {
      restart();
      return;
    }

    if (stage < MAX_CRACKS) {
      stage += 1;
      root.dataset.stage = String(stage);
      shake(stage);
      return;
    }

    pickFortune();
    root.setAttribute("data-broken", "");
    paper.setAttribute("aria-hidden", "false");
    render();
  });

  instances.add({ root, render });
  render();
}

const initAll = () =>
  document.querySelectorAll<HTMLElement>("[data-fortune]").forEach(init);

document.addEventListener("astro:page-load", initAll);
initAll();
