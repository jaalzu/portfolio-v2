import { NEAR_KM, fmtKm } from "./globe-utils";

interface Props {
  /** null = todavía no se sabe */
  km: number | null;
  status?: "loading" | "ready" | "unavailable";
}

export default function GlobeMeta({ km, status = "ready" }: Props) {
  // Todavía consultando: reserva el espacio para que la card no salte
  if (status === "loading") {
    return (
      <div className="globe__meta" aria-hidden="true">
        &nbsp;
      </div>
    );
  }

  // Sin ubicación del visitante: me presento
  if (status === "unavailable" || km === null) {
    return (
      <div className="globe__meta">
        <span className="lang-es">Soy de Chaco, Argentina</span>
        <span className="lang-en">I'm from Chaco, Argentina</span>
      </div>
    );
  }

  if (km < NEAR_KM) {
    return (
      <div className="globe__meta">
        <span className="lang-es">
          Soy de Chaco, Argentina. Parece que estás cerca.
        </span>
        <span className="lang-en">
          I'm from Chaco, Argentina. Looks like you're nearby.
        </span>
      </div>
    );
  }

  return (
    <div className="globe__meta">
      <span className="lang-es">
        Soy de Chaco, Argentina, a unos <strong>{fmtKm(km)} km</strong> de vos
        según tu IP.
      </span>
      <span className="lang-en">
        I'm from Chaco, Argentina, roughly <strong>{fmtKm(km, ",")} km</strong>{" "}
        from you, based on your IP.
      </span>
    </div>
  );
}
