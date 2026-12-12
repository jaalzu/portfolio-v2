// @ts-check
import { defineConfig } from "astro/config";
import react from "@astrojs/react";

// https://astro.build/config
export default defineConfig({
  integrations: [react()],
  vite: {
    optimizeDeps: {
      // SelfDestruct lo importa dinámicamente al presionar el botón.
      // Sin esto, en dev Vite no lo pre-bundlea y el import falla.
      include: ["planck"],
    },
  },
});
