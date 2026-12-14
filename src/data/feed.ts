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
}

export const FEED_USER = "jaalzu";

export const FEED_CAPTIONS: Record<string, FeedPostCaption> = {
  "01-bus": {
    es: "Viajando liviano, con la cabeza en el próximo proyecto.",
    en: "Traveling light, head already in the next project.",
    likes: 635,
  },
  "02-me": {
    es: "Más tiempo frente a la pantalla del que debería.",
    en: "More time in front of a screen than I should.",
    likes: 412,
  },
  "03-bussun": {
    es: "Atardecer y un deploy que salió bien.",
    en: "Sunset and a deploy that went well.",
    likes: 288,
  },
  "04-syre": {
    es: "Detalles chicos, los que nadie ve y todos sienten.",
    en: "Small details, the ones nobody sees and everyone feels.",
    likes: 197,
  },
  "05-mebw": {
    es: "Blanco y negro, igual que mis primeros prototipos.",
    en: "Black and white, just like my first prototypes.",
    likes: 354,
  },
  "06-syre2": {
    es: "Otra vuelta más al mismo componente.",
    en: "One more pass on the same component.",
    likes: 143,
  },
};
