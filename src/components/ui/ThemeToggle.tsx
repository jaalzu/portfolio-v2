import { useEffect, useState } from "react";

type Pref = "system" | "light" | "dark";

declare global {
  interface Window {
    __applyTheme?: (pref: Pref) => void;
  }
}

const OPTIONS: { value: Pref; label: string; icon: string }[] = [
  { value: "system", label: "Sistema", icon: "/icons/monitor-fill.svg" },
  { value: "light", label: "Claro", icon: "/icons/circle-fill.svg" },
  { value: "dark", label: "Oscuro", icon: "/icons/moon-fill.svg" },
];

export default function ThemeToggle() {
  const [pref, setPref] = useState<Pref>("system");

  useEffect(() => {
    setPref((document.documentElement.dataset.themePref as Pref) ?? "system");
  }, []);

  const choose = (next: Pref) => {
    setPref(next);
    const run = () => window.__applyTheme?.(next);
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if ("startViewTransition" in document && !reduce)
      document.startViewTransition(run);
    else run();
  };

  return (
    <div className="theme-toggle" role="group" aria-label="Tema">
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
    </div>
  );
}
