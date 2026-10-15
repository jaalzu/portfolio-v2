import { distanceKm, fmtKm } from "./globe-utils";

export default function GlobeMeta() {
  const km = fmtKm(distanceKm);
  return (
    <div className="globe__meta">
      <span className="lang-es">
        Estamos a <strong>{km} km</strong>
      </span>
      <span className="lang-en">
        We're <strong>{km} km</strong> apart
      </span>
    </div>
  );
}
