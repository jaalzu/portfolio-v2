import { useEffect, useState } from "react";
import "../../showcase/component-card.css";
import "./color-picker.css";
import SwapText from "../../../ui/SwapText";
type Tint = "r" | "g" | "b" | "custom" | null;
const CHANNELS = ["r", "g", "b"] as const;

function applyTint(t: Tint) {
  const root = document.documentElement;
  const run = () => {
    if (t === "custom") {
      root.dataset.tint = "custom";
      root.style.setProperty("--h", String(Math.floor(Math.random() * 360)));
      root.style.setProperty("--tl", "0.68");
      root.style.setProperty("--tc", "0.28");
    } else if (t) {
      root.style.removeProperty("--h");
      root.style.removeProperty("--tl");
      root.style.removeProperty("--tc");
      root.dataset.tint = t;
    } else {
      root.style.removeProperty("--h");
      root.style.removeProperty("--tl");
      root.style.removeProperty("--tc");
      delete root.dataset.tint;
    }
  };
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if ("startViewTransition" in document && !reduce)
    document.startViewTransition(run);
  else run();
  // Sin persistencia: el tinte vive solo en el DOM y se pierde al recargar.
}

export default function ColorPicker() {
  const [tint, setTint] = useState<Tint>(null);

  useEffect(() => {
    setTint((document.documentElement.dataset.tint as Tint) ?? null);
  }, []);

  const set = (next: Tint) => {
    setTint(next);
    applyTint(next);
  };

  const pickRandom = () => {
    set("custom");
  };

  return (
    <>
      <div className="cc__stage">
        <div
          className="tint-picker"
          role="group"
          aria-label="Pick a color"
          data-on={tint === "r" || tint === "g" || tint === "b"}
          data-custom={tint === "custom"}
          style={
            {
              "--i":
                tint === "r" || tint === "g" || tint === "b"
                  ? CHANNELS.indexOf(tint)
                  : 0,
            } as React.CSSProperties
          }
        >
          <span className="tint-picker__dot" aria-hidden="true" />
          {CHANNELS.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={tint === c}
              aria-label={c.toUpperCase()}
              onClick={() => set(tint === c ? null : c)}
            >
              <span className="tint-picker__label">{c.toUpperCase()}</span>
            </button>
          ))}
          <span className="tint-picker__sep" aria-hidden="true" />
          <button
            type="button"
            aria-pressed={tint === "custom"}
            aria-label="Random color"
            onClick={pickRandom}
          >
            <span className="tint-picker__label">?</span>
          </button>
        </div>
      </div>

      <button
        type="button"
        className="cc__footer"
        disabled={!tint}
        onClick={() => set(null)}
      >
        <SwapText
          index={tint ? 1 : 0}
          items={[
            <>
              <span className="lang-es">Elegí un color</span>
              <span className="lang-en">Pick a color</span>
            </>,
            <>
              <span className="lang-es">Volver a gris</span>
              <span className="lang-en">Bring back grayscale</span>
            </>,
          ]}
        />
        <svg
          className="cc__icon"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          {tint ? (
            <path d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5" />
          ) : (
            <path d="M12 19V5M5 12l7-7 7 7" />
          )}
        </svg>
      </button>
    </>
  );
}
