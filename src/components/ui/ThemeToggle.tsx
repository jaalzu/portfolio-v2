import { useEffect, useState } from "react";
import "./theme-toggle.css";

type Pref = "system" | "light" | "dark";

declare global {
  interface Window {
    __applyTheme?: (pref: Pref) => void;
  }
}

const OPTIONS: { value: Pref; label: string; icon: string }[] = [
  { value: "system", label: "Sistema", icon: "/theme/monitor.svg" },
  { value: "light", label: "Claro", icon: "/theme/sun.svg" },
  { value: "dark", label: "Oscuro", icon: "/theme/moon.svg" },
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
  const index = Math.max(
    0,
    OPTIONS.findIndex((o) => o.value === pref),
  );
  return (
    <div
      className="theme-toggle"
      role="group"
      aria-label="Tema"
      style={{ "--i": index } as React.CSSProperties}
    >
      <span className="theme-toggle__ind" aria-hidden="true" />
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={pref === o.value}
          aria-label={o.label}
          title={o.label}
          onClick={() => choose(o.value)}
        >
          <span
            className="theme-toggle__icon"
            style={{ "--icon": `url(${o.icon})` } as React.CSSProperties}
            aria-hidden="true"
          />
        </button>
      ))}
    </div>
  );
}
