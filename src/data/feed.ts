/**
 * src/data/feed.ts
 * Configuración centralizada de las publicaciones del PhoneFeed.
 *
 * CÓMO AGREGAR O EDITAR UNA PUBLICACIÓN:
 * 1. Subí la imagen a `src/assets/feed/` (jpg, jpeg, png o webp).
 *    El orden del feed es alfabético por nombre de archivo:
 *    `01-bus.jpg`, `02-me.jpg`, `03-mi-foto.jpg`, etc.
 * 2. Agregá o editá su entrada acá abajo usando como clave el nombre
 *    del archivo SIN extensión (ej: `"03-mi-foto"`).
 *    - `es`: descripción en español
 *    - `en`: descripción en inglés
 *    - `likes`: cantidad inicial de likes (opcional, por defecto 0)
 */

export interface FeedPostCaption {
  es: string;
  en: string;
  likes?: number;
  user?: string;
  isAd?: boolean;
}

export const FEED_USER = "jaalzu";

export const FEED_CAPTIONS: Record<string, FeedPostCaption> = {
  "01-me": {
    es: "Tu humilde servidor.",
    en: "Your humble servant.",
    likes: 412,
  },
  "02-syre2": {
    es: "Demasiado trabajo por hoy 😴",
    en: "Too much work for today 😴",
    likes: 143,
  },
  "04-meme1": {
    es: "El mercado laboral luce duro...",
    en: "Job market looks tough...",
    likes: 520,
  },
  "05-sireui-ad": {
    es: "Probá ahora gratis",
    en: "Try now for free.",
    likes: 1024,
    user: "sireui",
    isAd: true,
  },
  "06-meme2": {
    es: "git commit -m 'cambiando color del botón'",
    en: "git commit -m 'changing button color'",
    likes: 431,
  },
  capy: {
    es: "capybaras love mate!",
    en: "capybaras love mate!",
    likes: 312,
  },
  lapac: {
    es: "¡No es Japón, es Chaco!",
    en: "It's not Japan, it's Chaco!",
    likes: 289,
  },
};
