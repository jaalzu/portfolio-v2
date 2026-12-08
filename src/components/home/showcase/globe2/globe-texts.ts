// globe-texts.ts
export type Lang = "es" | "en";

export interface GlobeTexts {
  /** separador de miles */
  thousands: string;
  unavailable: string;
  near: string;
  /** "{before}<strong>N km</strong>{after}" */
  far: { before: string; after: string };
  flagLabel: string;
  canvasLabel: string;
}

export const defaultGlobeTexts: Record<Lang, GlobeTexts> = {
  es: {
    thousands: ".",
    unavailable: "Soy de Chaco, Argentina",
    near: "Soy de Chaco, Argentina. Parece que estás cerca.",
    far: {
      before: "Soy de Chaco, Argentina, a unos ",
      after: " de vos según tu IP.",
    },
    flagLabel: "Chaco, Argentina",
    canvasLabel: "Globo con la ruta entre Chaco y el visitante",
  },
  en: {
    thousands: ",",
    unavailable: "I'm from Chaco, Argentina",
    near: "I'm from Chaco, Argentina. Looks like you're nearby.",
    far: {
      before: "I'm from Chaco, Argentina, roughly ",
      after: " from you, based on your IP.",
    },
    flagLabel: "Chaco, Argentina",
    canvasLabel: "Globe showing the route between Chaco and the visitor",
  },
};
