import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import "../../showcase/component-card.css";
import "./flashlight.css";

function setPos(x: number, y: number) {
  const root = document.documentElement;
  root.style.setProperty("--fl-x", `${x}px`);
  root.style.setProperty("--fl-y", `${y}px`);
}

export default function Flashlight() {
  const [lit, setLit] = useState(true);
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  // con la luz apagada: seguir el puntero y salir con Escape
  useEffect(() => {
    if (lit) return;
    const move = (e: PointerEvent) => setPos(e.clientX, e.clientY);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setLit(true);
    addEventListener("pointermove", move);
    addEventListener("keydown", esc);
    return () => {
      removeEventListener("pointermove", move);
      removeEventListener("keydown", esc);
    };
  }, [lit]);

  const toggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (lit) {
      // la luz nace donde hiciste clic (o en el botón si fue con teclado)
      const r = e.currentTarget.getBoundingClientRect();
      const x = e.clientX || r.left + r.width / 2;
      const y = e.clientY || r.top + r.height / 2;
      setPos(x, y);
    }
    setLit((v) => !v);
  };

  return (
    <>
      <div className="cc__stage">
        <button
          type="button"
          className="rocker"
          role="switch"
          aria-checked={lit}
          aria-label="Linterna"
          data-lit={lit}
          onClick={toggle}
        >
          <span className="rocker__frame">
            <span className="rocker__paddle">
              <span className="rocker__half rocker__half--on">
                <i className="rocker__i" />
              </span>
              <span className="rocker__half rocker__half--off">
                <i className="rocker__o" />
              </span>
            </span>
          </span>
        </button>
      </div>

      <div className="cc__footer">
        <span className="lang-es">No apagues la luz</span>
        <span className="lang-en">Don't turn off the light</span>
      </div>

      {mounted &&
        createPortal(
          <div
            className="flashlight-overlay"
            data-on={!lit}
            aria-hidden="true"
          />,
          document.body,
        )}
    </>
  );
}
