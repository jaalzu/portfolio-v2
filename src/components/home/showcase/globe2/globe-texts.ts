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
    unavailable: "Soy de Argentina",
    near: "Soy de Argentina. Parece que estás cerca.",
    far: {
      before: "Soy de Argentina, a unos ",
      after: " de vos según tu IP.",
    },
    flagLabel: "Argentina",
    canvasLabel: "Globo con la ruta entre Argentina y el visitante",
  },
  en: {
    thousands: ",",
    unavailable: "I'm from Argentina",
    near: "I'm from Argentina. Looks like you're nearby.",
    far: {
      before: "I'm from Argentina, roughly ",
      after: " from you, based on your IP.",
    },
    flagLabel: "Argentina",
    canvasLabel: "Globe showing the route between Argentina and the visitor",
  },
};
