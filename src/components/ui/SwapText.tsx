import type { ReactNode } from "react";
import "./swap-text.css";

// items: un nodo por estado. index: cuál se ve.
export default function SwapText({
  items,
  index,
}: {
  items: ReactNode[];
  index: number;
}) {
  return (
    <span className="swap">
      {items.map((node, i) => (
        <span
          key={i}
          className="swap__item"
          data-pos={i < index ? "before" : i > index ? "after" : "on"}
          aria-hidden={i !== index}
        >
          {node}
        </span>
      ))}
    </span>
  );
}
