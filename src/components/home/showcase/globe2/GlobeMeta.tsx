// GlobeMeta.tsx
import { NEAR_KM, fmtKm } from "./globe-utils";
import type { GlobeTexts, Lang } from "./globe-texts";

interface Props {
  km: number | null;
  status?: "loading" | "ready" | "unavailable";
  texts: Record<Lang, GlobeTexts>;
}

export default function GlobeMeta({ km, status = "ready", texts }: Props) {
  if (status === "loading") {
    return (
      <div className="globe__meta" aria-hidden="true">
        &nbsp;
      </div>
    );
  }

  const langs = Object.keys(texts) as Lang[];

  return (
    <div className="globe__meta">
      {langs.map((l) => {
        const t = texts[l];
        return (
          <span key={l} className={`lang-${l}`}>
            {status === "unavailable" || km === null ? (
              t.unavailable
            ) : km < NEAR_KM ? (
              t.near
            ) : (
              <>
                {t.far.before}
                <strong>{fmtKm(km, t.thousands)} km</strong>
                {t.far.after}
              </>
            )}
          </span>
        );
      })}
    </div>
  );
}
