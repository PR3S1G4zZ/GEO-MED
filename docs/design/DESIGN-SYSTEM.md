# Sistema de Diseño — GeoEstablecimientos Medellín

## 1. Dirección Visual y Principios

- **Cartográfica y orientada a exploración:** el mapa ocupa la mayor área útil posible (`>= 70%` en escritorio con panel abierto y `100%` con panel colapsado; `100%` en móvil con *bottom sheet*).
- **Alta legibilidad en exteriores:** paleta de alto contraste sobre papel piedra cálido (`#F6F7F4`) y tinta verde bosque profunda (`#111C18`), sin gradientes decorativos, sin glassmorphism borroso y sin tarjetas anidadas innecesarias.
- **Identidad propia:** tono esmeralda del Valle de Aburrá (`#0B5D4B`) combinado con señalética limpia de campo. No copia recursos visuales propietarios de Google Maps ni usa logotipos oficiales de la Alcaldía de Medellín.
- **Ergonomía táctil:** objetivos táctiles mínimos de `44×44 px` en controles de mapa y navegación móvil, con respeto de `env(safe-area-inset-*)` en iOS.

## 2. Tokens de Diseño Centralizados (`apps/web/src/styles/tokens.css`)

### Colores (Regla 60 / 30 / 10)
| Rol | Token CSS | Valor | Uso estricto |
|---|---|---|---|
| Dominante (60%) | `--color-bg-canvas` | `#F6F7F4` | Fondo general y wells |
| Dominante superficie | `--color-bg-surface` | `#FFFFFF` | Rail lateral, bottom sheet, formularios y tabla |
| Dominante sutil | `--color-bg-muted` | `#EEF1EC` | Campos, encabezados de tabla, hover |
| Estructura / Tinta (30%) | `--color-ink-primary` | `#111C18` | Títulos, nombres de establecimientos, texto principal |
| Tinta secundaria | `--color-ink-secondary` | `#44544D` | Territorios, etiquetas de formulario, metadatos |
| Tinta tenue | `--color-ink-muted` | `#63736C` | Ayudas y placeholders |
| Borde sutil | `--color-border-subtle` | `#D8DFD8` | Divisores estructurales `1px` |
| Borde fuerte | `--color-border-strong` | `#B8C5BC` | Bordes de inputs y botones secundarios |
| **Acento (10%)** | `--color-accent` | `#0B5D4B` | **Reservado exclusivamente** para CTA primario (`Registrar establecimiento`), marcador seleccionado, foco activo (`focus-visible`) y pestaña/filtro activo |
| Acento hover | `--color-accent-hover` | `#084739` | Hover del CTA primario |
| Acento suave | `--color-accent-soft` | `#E3F1EC` | Resaltado de fila seleccionada |
| Destructivo / Error | `--color-status-error` | `#B42318` | Errores de validación/GPS/sync y acción desactivar |

### Estados Semánticos de Sincronización y Conectividad
| Estado | Token Texto | Token Fondo | Etiqueta UI |
|---|---|---|---|
| `synced` / Online | `#156E46` | `#E6F4EC` | `Sincronizado` / `En línea` |
| `pending` / `draft` | `#9A5B00` | `#FEF3DC` | `Pendiente` / `Borrador` |
| `syncing` | `#18578A` | `#E6F0FA` | `Sincronizando` |
| `failed` | `#B42318` | `#FEECEB` | `Error de envío` |
| Offline | `#3E4C47` | `#E5E9E6` | `Sin conexión` |

### Tipografía
- **Familias autoalojadas (`@fontsource` para soporte offline 100%):**
  - UI: `'Public Sans', system-ui, -apple-system, sans-serif`
  - Técnica (coordenadas, códigos `1001`, precisión GPS): `'JetBrains Mono', ui-monospace, monospace` con `font-variant-numeric: tabular-nums`.
- **Escala tipográfica (4 tamaños, 2 pesos `400` y `600`):**
  - `--text-display`: `20px` / `1.2` / `600` (Títulos de vista o panel detalle)
  - `--text-heading`: `16px` / `1.3` / `600` (Secciones y nombres en detalle)
  - `--text-body`: `14px` / `1.5` / `400` y `600` (Cuerpo, inputs, botones, items de listado)
  - `--text-meta`: `12px` / `1.35` / `400` y `600` (Badges de código, coordenadas, atribución)

### Espaciado, Radios y Elevación
- **Escala (múltiplos de 4px):** `4px` (`xs`), `8px` (`sm`), `12px` (`md-sm`), `16px` (`md`), `24px` (`lg`), `32px` (`xl`), `48px` (`2xl`).
- **Radii:** `8px` (inputs, botones), `12px` (paneles, hojas, marcos de miniatura), `9999px` (pills de estado y chips).
- **Elevación:** bordes `1px solid var(--color-border-subtle)` en contenedores internos; sombra limpia `--shadow-float: 0 2px 10px rgba(17, 28, 24, 0.12), 0 0 0 1px rgba(17, 28, 24, 0.08)` solo en controles flotantes sobre mapa.

## 3. Marcadores Cartográficos Personalizados

- **Zoom bajo (`<= 13`):** clúster circular compacto con anillo esmeralda y conteo (`tabular-nums`), expandible con un clic/toque.
- **Zoom medio (`14–15`):** pin fotográfico compacto (`38×38 px`) con miniatura recortada `object-cover`, punto de estado en esquina y aguja inferior; etiqueta de nombre visible en hover/selección o sin colisión espacial.
- **Zoom alto (`>= 16`) o marcador seleccionado:** pin fotográfico + cápsula lateral con nombre truncado (`max-width: 168px`). El marcador seleccionado cambia a fondo `#0B5D4B` con texto `#FFFFFF`, escala `1.08` y `z-index` superior.
- **Fallback sin fotografía:** icono vectorial de comercio sobre superficie `#E3F1EC` y código de 4 dígitos.
- **Evitar solapamiento:** algoritmo ligero de supresión de colisiones en pantalla (*screen-space bounding box culling*) para etiquetas adyacentes; los pines seleccionados tienen prioridad absoluta.

## 4. Transiciones y Retroalimentación

- Transiciones sobrias (`150ms cubic-bezier(0.2, 0.8, 0.2, 1)`), respetando `@media (prefers-reduced-motion: reduce)`.
- **Skeleton loaders:** rectángulos neutros `#EEF1EC` con pulso suave durante carga de listado o detalle.
- **Estados vacíos y error:** iconografía Lucide + mensaje claro de causa + botón accionable de recuperación (ej. `Limpiar filtros`, `Reintentar GPS`, `Reintentar sincronización`).
