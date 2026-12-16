# Sistema de Diseño — GeoEstablecimientos Medellín

## 1. Dirección Visual y Principios

- **Cartográfica y orientada a exploración:** el mapa ocupa la mayor área útil posible (`>= 70%` en escritorio con panel abierto y `100%` con panel colapsado; `100%` en móvil con *bottom sheet*).
- **Alta legibilidad en exteriores:** paleta corporativa institucional de alto contraste sobre lienzo gris-azulado claro (`#F4F6F9`) y tinta azul noche (`#10202F`), sin glassmorphism borroso excesivo ni tarjetas anidadas innecesarias.
- **Identidad corporativa alineada sin uso de escudos:** inspirada en los colores, degradados y tipografía de la Alcaldía de Medellín, GeoMedellín y Mapas Medellín (`#004884`, `#3366CC`, `#00A7B8`/`#00AEEF`, `#AE3E97`, `#FB8406`). No copia recursos visuales propietarios de Google Maps ni usa logotipos o escudos oficiales de la Alcaldía de Medellín.
- **Ergonomía táctil:** objetivos táctiles mínimos de `44×44 px` en controles de mapa, formularios y navegación móvil, con respeto de `env(safe-area-inset-*)` en iOS.

## 2. Tokens de Diseño Centralizados (`apps/web/src/styles/tokens.css`)

### Colores (Regla 60 / 30 / 10)
| Rol | Token CSS | Valor | Uso estricto |
|---|---|---|---|
| Dominante (60%) | `--color-bg-canvas` | `#F4F6F9` | Fondo general y wells |
| Dominante superficie | `--color-bg-surface` | `#FFFFFF` | Rail lateral, bottom sheet, formularios y tabla |
| Dominante sutil | `--color-bg-muted` | `#EBF1F8` | Campos, encabezados de tabla, hover |
| Estructura / Tinta (30%) | `--color-ink-primary` | `#10202F` | Títulos, nombres de establecimientos, texto principal |
| Tinta secundaria | `--color-ink-secondary` | `#435263` | Territorios, etiquetas de formulario, metadatos |
| Tinta tenue | `--color-ink-muted` | `#607080` | Ayudas y placeholders |
| Borde sutil | `--color-border-subtle` | `#D9E2EC` | Divisores estructurales `1px` |
| Borde fuerte | `--color-border-strong` | `#B4C4D4` | Bordes de inputs y botones secundarios |
| **Acento Principal (AA)** | `--color-accent` | `#004884` | CTA primario (`Registrar establecimiento`, `Guardar caracterización`), marcador seleccionado y enlaces activos |
| Acento hover | `--color-accent-hover` | `#003666` | Hover del CTA primario |
| Acento suave | `--color-accent-soft` | `#E6EFFD` | Resaltado de fila seleccionada, chips activos |
| Azul Institucional | `--color-brand-blue` | `#3366CC` | Foco `:focus-visible`, límites comunales e iconos clave |
| Turquesa / Cian GeoMedellín | `--color-brand-cyan` / `--color-brand-sky` | `#00A7B8` / `#00AEEF` | Franjas de acento, degradados de cabecera/CTA, bordes activos y tarjetas `peek` |
| Morado / Naranja Medellín | `--color-brand-purple` / `--color-brand-orange` | `#AE3E97` / `#FB8406` | Subrayados `.section-underline`, badges de filtros/pendientes y KPIs |
| Destructivo / Error | `--color-status-error` | `#B42318` | Errores de validación/GPS/sync y acción desactivar |

### Degradados Corporativos (`tokens.css` + `tailwind.config.js`)
- `bg-brand-bar`: `linear-gradient(135deg, #004884 0%, #3366CC 52%, #00A7B8 100%)` (cabeceras, clusters, badge de identidad).
- `bg-brand-cta`: `linear-gradient(135deg, #004884 0%, #006EA3 60%, #008FA0 100%)` (CTAs primarios pill con contraste AA `>= 4.5:1` sobre blanco).
- `bg-brand-accent`: `linear-gradient(90deg, #3366CC 0%, #AE3E97 55%, #00AEEF 100%)` (franjas superiores de `3px–4px` y `.section-underline`).
- `bg-hero-soft`: lavado suave `8%–10%` de azul, morado y cian para cabeceras de paneles y diálogos.

### Tipografía
- **Familias autoalojadas (`@fontsource` para soporte offline 100%):**
  - Display / Títulos: `'Montserrat', 'Work Sans', system-ui, sans-serif` (incluye patrón dual-weight en marca y `.section-underline` en secciones).
  - UI / Controles: `'Work Sans', system-ui, -apple-system, sans-serif`.
  - Técnica (coordenadas, códigos `1001`, precisión GPS): `'JetBrains Mono', ui-monospace, monospace` con `font-variant-numeric: tabular-nums`.
- **Escala tipográfica (4 tamaños, pesos `400`, `600`, `700`):**
  - `--text-display`: `20px` / `1.2` / `700` (Títulos de vista o panel detalle)
  - `--text-heading`: `16px` / `1.3` / `600` (Secciones y nombres en detalle)
  - `--text-body`: `14px` (`16px` en inputs móviles para evitar auto-zoom iOS) / `1.5` / `400` y `600`
  - `--text-meta`: `12px` / `1.35` / `400` y `600` (Badges de código, coordenadas, atribución)

### Espaciado, Radios y Elevación
- **Escala (múltiplos de 4px):** `4px` (`xs`), `8px` (`sm`), `12px` (`md-sm`), `16px` (`md`), `24px` (`lg`), `32px` (`xl`), `48px` (`2xl`).
- **Radii:** `10px–12px` (inputs, botones secundarios), `16px` (paneles, tarjetas, modales), `9999px` (pills de CTA, búsqueda, chips de estado).
- **Elevación:** bordes `1px solid var(--color-border-subtle)` en contenedores internos; sombra limpia `--shadow-float: 0 4px 16px rgba(0, 40, 85, 0.14), 0 0 0 1px rgba(16, 32, 47, 0.08)` solo en controles flotantes sobre mapa.

## 3. Marcadores Cartográficos Personalizados

- **Zoom bajo (`<= 13`):** clúster circular compacto con degradado corporativo (`#004884 → #3366CC → #00A7B8`), borde blanco y conteo (`tabular-nums`), expandible con un clic/toque.
- **Zoom medio (`14–15`):** pin fotográfico compacto (`40×40 px`) con miniatura recortada `object-cover`, punto de estado en esquina y aguja inferior; etiqueta de nombre visible en hover/selección o sin colisión espacial.
- **Zoom alto (`>= 16`) o marcador seleccionado:** pin fotográfico + cápsula pill lateral con nombre truncado (`max-width: min(172px, 38vw)`). El marcador seleccionado cambia a fondo `#004884` con texto `#FFFFFF`, escala `1.08` y `z-index` superior.
- **Fallback sin fotografía:** icono vectorial de comercio sobre superficie `#E6EFFD` y código de 4 dígitos.
- **Evitar solapamiento:** algoritmo ligero de supresión de colisiones en pantalla (*screen-space bounding box culling*) para etiquetas adyacentes; los pines seleccionados tienen prioridad absoluta.

## 4. Transiciones y Retroalimentación

- Transiciones sobrias (`140ms cubic-bezier(0.23, 1, 0.32, 1)`), respetando `@media (prefers-reduced-motion: reduce)`.
- **Skeleton loaders:** rectángulos neutros `#EBF1F8` con pulso suave durante carga de listado o detalle.
- **Estados vacíos y error:** iconografía Lucide + mensaje claro de causa + botón accionable de recuperación (ej. `Limpiar filtros`, `Reintentar GPS`, `Reintentar sincronización`).
