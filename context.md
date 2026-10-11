# Portfolio: guía para agentes

Stack: Astro 7 + React 19 (islas), `motion`, GSAP, TypeScript. Node >= 22.12.
Idiomas: español (default) e inglés. Sitio con `ClientRouter` (View Transitions).

## Regla de oro: colores

**Ningún componente lleva colores sueltos** (`#fff`, `rgb()`, `oklch()` directos). Solo `var(--color-...)`.
Todo el color vive en `src/styles/colors.css`. Lo que no es color (tipografía, espaciado, radios, motion) vive en `src/styles/tokens.css`. Ambos se importan desde `global.css`.

### Sistema de temas: 3 ejes independientes en `<html>`

| Atributo          | Valores                     | Significado                                 |
| ----------------- | --------------------------- | ------------------------------------------- |
| `data-theme`      | `light` o ausente           | Tema **resuelto**. Ausente = dark (default) |
| `data-theme-pref` | `system` / `light` / `dark` | Preferencia elegida (la usa el ThemeToggle) |
| `data-tint`       | `r` / `g` / `b` o ausente   | Tinte RGB. Ausente = grises originales      |

Combinaciones posibles: dark, light, dark+tint, light+tint.

### Orden de bloques en `colors.css` (el último gana, no reordenar)

1. `:root`: DARK (base)
2. `:root[data-theme="light"]`: LIGHT
3. `:root[data-tint="r|g|b"]`: define `--h` (hue), `--tl` (luminosidad), `--tc` (chroma)
4. `:root[data-tint]`: TINT en dark, derivado de `--h --tl --tc`
5. `:root[data-theme="light"][data-tint]`: TINT en light

Para cambiar el aspecto de un canal: bloque 3. Para cambiar neutros del light: bloque 2.

### Tokens semánticos (usar siempre estos)

`--color-surface-1` (fondo de página), `--color-surface-2` (cards), `--color-surface-3` (elevado), `--color-primary` (color puro, acentos), `--color-text-heading`, `--color-text`, `--color-text-muted`, `--color-text-disabled`, `--color-border`, `--color-border-soft`, `--color-border-softer`.

### Criterio de intensidad (decisión de diseño)

- El **color puro** (`--color-primary`) se reserva para: flecha de las cards en hover, bordes en hover, estados de foco.
- **Textos** usan `--color-text-*`: en tint llevan solo un tinte suave, nunca el color puro.
- **Bordes** usan `--color-border-soft` / `softer`, deliberadamente sutiles.
- **Activos** (picker, theme toggle): fondo/aro teñido suave, no color fuerte. El color fuerte va en hover.

### Reglas específicas por modo

- **Light:** fondo `surface-1` gris, cards `surface-2` blanco.
- **Dark + tint:** las cards con clase `.cc` (ComponentCard) pasan a `surface-1`; las `LinkCard` quedan transparentes con borde de color. En light + tint ambas se mantienen blancas.

## Persistencia

Script inline en `<head>` de `BaseLayout.astro`: lee `localStorage` (`theme`, `tint`), aplica los atributos antes del primer render (sin parpadeo), y los reaplica en `astro:before-swap` (si no, `ClientRouter` los pierde al navegar). Expone `window.__applyTheme(pref)`.
**Nunca** aplicar tema/tint solo desde React sin pasar por esos mecanismos.

## Componentes

- `LinkCard.astro`: **única** card de links (proyectos, motion, skills). No crear variantes paralelas.
- `ComponentCard.astro` + `component-card.css`: marco de la sección "Componentes". Clases: `.cc`, `.cc__stage` (recuadro con grilla), `.cc__footer` (etiqueta mono).
- Cada componente interactivo es una isla React en `src/components/ui/` con su propio `.css`, colgada de un `ComponentCard` con `client:visible`.
- `ColorPicker.tsx` (R/G/B), `ThemeToggle.tsx` (system/light/dark), `Flashlight.tsx`: ejemplos del patrón.

### Patrones a respetar

- **Indicador deslizante** (picker y toggle): un `<span>` absoluto cuyo `transform: translateX(calc(var(--i) * (var(--size) + var(--gap))))`. `--pad`, `--size` y `--gap` son variables compartidas: si se cambia el padding o tamaño, se cambia solo la variable.
- **Iconos que cambian de color**: máscara CSS (`mask: url(...)` + `background-color: currentColor`), nunca `<img>` con `filter`. Iconos en `public/theme/` y `public/skills/`.
- **Cambios de tema animados**: `document.startViewTransition` con fallback, respetando `prefers-reduced-motion`.
- **Estado leído de `document`** se hace en `useEffect`, no en el render (evita errores de hidratación).

## i18n

Textos en ES/EN con `<span class="lang-es">` / `<span class="lang-en">`. `data-lang` en `<html>`. Cualquier texto nuevo debe tener las dos versiones.

## Checklist antes de dar algo por terminado

1. Probar los 4 modos: dark, light, dark+tint, light+tint, y los 3 canales R/G/B.
2. Navegar a otra página y verificar que tema y tint se mantienen.
3. `grep -rnE "#[0-9a-fA-F]{3,8}\b|rgb\(|hsl\(|oklch\(" src --include=*.astro --include=*.css --include=*.tsx | grep -v colors.css` debe dar vacío (salvo excepciones justificadas, ej. overlay de Flashlight).
4. Respetar `prefers-reduced-motion`.
5. Textos nuevos en ES y EN.

- `ComponentCard` acepta `size`: `sm` (1×1), `md` (2×1, default), `tall` (1×2), `lg` (2×2). La grilla es de 4 columnas (2 en móvil) con filas de 240px y `grid-auto-flow: dense`. El `.cc__stage` se estira (`flex: 1`), así que el contenido debe adaptarse a cualquier tamaño.
