import { useEffect, useState } from "react";
import {
  applyLangToRoot,
  persistLang,
  rootLang,
  type Lang,
} from "../../lib/lang";

type Pref = "system" | "light" | "dark";

declare global {
  interface Window {
    __applyTheme?: (pref: Pref) => void;
  }
}

const OPTIONS: { value: Pref; label: string; icon: string }[] = [
  { value: "system", label: "Sistema", icon: "/monitor-fill.svg" },
  { value: "light", label: "Claro", icon: "/circle-fill.svg" },
  { value: "dark", label: "Oscuro", icon: "/moon-fill.svg" },
];

export default function ThemeToggle() {
  const [pref, setPref] = useState<Pref>("system");
  const [lang, setLang] = useState<Lang>("es");

  useEffect(() => {
    setPref((document.documentElement.dataset.themePref as Pref) ?? "system");
    setLang(rootLang());
  }, []);

  const choose = (next: Pref) => {
    setPref(next);
    const run = () => window.__applyTheme?.(next);
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if ("startViewTransition" in document && !reduce)
      document.startViewTransition(run);
    else run();
  };
  const toggleLang = () => {
    const next: Lang = lang === "es" ? "en" : "es";
    applyLangToRoot(next);
    persistLang(next);
    setLang(next);
    document.dispatchEvent(
      new CustomEvent("langchange", { detail: { lang: next } }),
    );
  };

  const langLabel =
    lang === "es" ? "Switch language to English" : "Cambiar idioma a español";

  return (
    <div className="theme-toggle" role="group" aria-label="Tema e idioma">
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={pref === o.value}
          aria-label={o.label}
          onClick={() => choose(o.value)}
        >
          <span
            className="theme-toggle__icon"
            style={{ "--icon": `url(${o.icon})` } as React.CSSProperties}
            aria-hidden="true"
          />
          <span className="theme-toggle__tip" aria-hidden="true">
            {o.label}
          </span>
        </button>
      ))}
      <span className="theme-toggle__sep" aria-hidden="true">
        /
      </span>
      <button
        type="button"
        className="theme-toggle__lang"
        aria-label={langLabel}
        onClick={toggleLang}
      >
        <span
          className="theme-toggle__icon"
          style={
            { "--icon": "url(/theme/translate.svg)" } as React.CSSProperties
          }
          aria-hidden="true"
        />
        <span className="theme-toggle__tip" aria-hidden="true">
          {langLabel}
        </span>
      </button>
    </div>
  );
}
