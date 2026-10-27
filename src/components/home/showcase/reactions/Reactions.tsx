import { useState } from "react";
import "./reactions.css";
import { ICONS, type ReactionId } from "./ReactionIcons";

const REACTIONS: { id: ReactionId; label: string }[] = [
  { id: "like", label: "Like" },
  { id: "love", label: "Love" },
  { id: "wow", label: "Wow" },
  { id: "bored", label: "Bored" },
];

/* 6 partículas a 15px del centro (mismas posiciones que la referencia) */
const BURST = [
  [0, -15],
  [13, -7.5],
  [13, 7.5],
  [0, 15],
  [-13, 7.5],
  [-13, -7.5],
] as const;

type Props = {
  /** Contadores iniciales opcionales, ej: { like: 12, wow: 3 } */
  initial?: Partial<Record<ReactionId, number>>;
};

type Roll = { from: number; dir: 1 | -1; tick: number };

export default function Reactions({ initial = {} }: Props) {
  const [counts, setCounts] = useState<Record<ReactionId, number>>({
    like: initial.like ?? 0,
    love: initial.love ?? 0,
    wow: initial.wow ?? 0,
    bored: initial.bored ?? 0,
  });
  const [active, setActive] = useState<Partial<Record<ReactionId, boolean>>>(
    {},
  );
  // animación del número (el viejo sale, el nuevo entra)
  const [roll, setRoll] = useState<Partial<Record<ReactionId, Roll>>>({});
  // partículas: solo al activar
  const [burst, setBurst] = useState<{ id: ReactionId; tick: number } | null>(
    null,
  );

  const toggle = (id: ReactionId) => {
    const on = !active[id];
    const from = counts[id];
    const to = Math.max(0, from + (on ? 1 : -1));
    setActive((a) => ({ ...a, [id]: on }));
    setCounts((c) => ({ ...c, [id]: to }));
    setRoll((r) => ({
      ...r,
      [id]: { from, dir: on ? 1 : -1, tick: (r[id]?.tick ?? 0) + 1 },
    }));
    setBurst(on ? { id, tick: (burst?.tick ?? 0) + 1 } : null);
  };

  return (
    <div className="rxc">
      <p className="rxc__text">
        <span className="lang-es">Dejá tu feedback</span>
        <span className="lang-en">Leave your feedback</span>
      </p>

      <div className="rxp-row" role="group" aria-label="Reactions">
        {REACTIONS.map((r) => {
          const Icon = ICONS[r.id];
          const on = !!active[r.id];
          const rl = roll[r.id];
          const n = counts[r.id];
          return (
            <button
              key={r.id}
              type="button"
              className="rxp"
              data-id={r.id}
              aria-pressed={on}
              aria-label={`${r.label}, ${n} ${n === 1 ? "reaction" : "reactions"}${on ? ", including yours" : ""}`}
              onClick={() => toggle(r.id)}
            >
              <span className="rxp__emoji">
                {burst?.id === r.id && (
                  <span
                    key={burst.tick}
                    className="rxp__burst"
                    aria-hidden="true"
                  >
                    {BURST.map(([x, y], i) => (
                      <span
                        key={i}
                        className="rxp__dot"
                        style={
                          {
                            "--tx": `${x}px`,
                            "--ty": `${y}px`,
                          } as React.CSSProperties
                        }
                      />
                    ))}
                  </span>
                )}
                <Icon />
              </span>

              <span className="rxp__num" aria-hidden="true">
                {rl && (
                  <span
                    key={`o${rl.tick}`}
                    className="rxp__digit rxp__digit--out"
                    data-dir={rl.dir}
                  >
                    {rl.from}
                  </span>
                )}
                <span
                  key={`i${rl?.tick ?? 0}`}
                  className="rxp__digit rxp__digit--in"
                  data-dir={rl?.dir ?? 0}
                >
                  {n}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
