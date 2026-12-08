// GlobeWire.tsx
import { useRef } from "react";
import "../component-card.css";
import "./globe.css";
import "./wire-globe.css";
import GlobeMeta from "./GlobeMeta";
import { defaultGlobeTexts, type GlobeTexts, type Lang } from "./globe-texts";
import { ME, haversineKm, usePalette, useVisitor } from "./globe-utils";
import { useWireGlobe } from "./useWireGlobe";

interface Props {
  texts?: Record<Lang, GlobeTexts>;
}

function ArFlag() {
  return (
    <svg className="wire__flag" viewBox="0 0 16 12" aria-hidden="true">
      <rect width="16" height="12" fill="#74acdf" />
      <rect y="4" width="16" height="4" fill="#fff" />
      <circle cx="8" cy="6" r="1.3" fill="#f6b40e" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg
      className="wire__pin"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
}

export default function GlobeWire({ texts = defaultGlobeTexts }: Props) {
  const palette = usePalette();
  const { visitor, status } = useVisitor();

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const meRef = useRef<HTMLSpanElement>(null);
  const userRef = useRef<HTMLSpanElement>(null);

  useWireGlobe({ canvasRef, meRef, userRef, palette, visitor });

  const km = visitor ? haversineKm(ME, visitor) : null;

  return (
    <>
      <div className="cc__stage">
        <div className="wire">
          <canvas
            ref={canvasRef}
            className="wire__canvas"
            aria-label={texts.es.canvasLabel}
          />
          <span
            ref={meRef}
            className="wire__label"
            role="img"
            aria-label={texts.es.flagLabel}
          >
            <ArFlag />
          </span>
          <span ref={userRef} className="wire__label" aria-hidden="true">
            <PinIcon />
          </span>
        </div>
      </div>
      <GlobeMeta km={km} status={status} texts={texts} />
    </>
  );
}
