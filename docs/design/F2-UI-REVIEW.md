# F2 — Auditoría Visual Cartográfica (`gsd-ui-review`)

**Fecha:** 2026-12-12  
**Contrato base:** [UI-SPEC.md](./UI-SPEC.md) y [DESIGN-SYSTEM.md](./DESIGN-SYSTEM.md)  
**Viewports auditados con Playwright Chromium real:** `390×844` (móvil), `768×1024` (tablet), `1440×900` (escritorio), `1920×1080` (escritorio HD).

## Puntuación de 6 Pilares (`gsd-ui-review`)

| Pilar | Puntuación | Hallazgo clave |
|---|---|---|
| 1. Copywriting | 4/4 | Terminología institucional clara en español (`Registrar establecimiento`, estado offline/error accionable, restricción explícita de datos privados). |
| 2. Visuales | 4/4 | Mapa protagonista con marcadores fotográficos personalizados, fallback vectorial (`1006`), clusters con conteo y supresión de colisiones en etiquetas. |
| 3. Color | 4/4 | Distribución 60/30/10 respetada (`#F6F7F4`/`#FFFFFF`, `#111C18`, acento `#0B5D4B` reservado exclusivamente a CTA, marcador activo y foco). |
| 4. Tipografía | 4/4 | `Public Sans` + `JetBrains Mono` (`tabular-nums` en coordenadas y códigos) autoalojadas sin dependencia externa. |
| 5. Espaciado | 4/4 | Rejilla de 4px, objetivos táctiles `>=44px` en móvil, cero desbordamiento horizontal (`scrollWidth <= innerWidth`) en los 4 tamaños. |
| 6. Diseño de experiencia | 4/4 | Estados `loading` (skeleton), `empty`, `error` de tiles, restricción visual de PII y bottom sheet móvil con compensación de centrado de pin. |

**Total:** `24/24`

## Defectos detectados y corregidos durante la auditoría

1. **Solapamiento y doble montaje DOM en `App.tsx`:** el rail de escritorio y el overlay móvil coexistían ocultos por CSS; se reemplazó por `useIsMobile()` para montar exclusivamente la vista activa.
2. **Desbordamiento de barra superior en tablet (`768×1024`):** el rail pasó a `w-[312px] lg:w-[380px]` y las etiquetas de barra superior se condensaron en `md:` evitando cortes.
3. **Z-index de atribución OSM sobre el bottom sheet móvil:** ajustado `z-[1050]` en el sheet y desplazamiento limpio de `.leaflet-bottom.leaflet-right` en móvil (`<768px`) para mantener visible la atribución de OpenStreetMap sin tapar el contenido del sheet.
4. **Soporte `<alpha-value>` en Tailwind:** migración de variables CSS a canales RGB (`--rgb-*`) para que utilidades como `bg-surface/95` y `bg-ink-primary/40` compilen válidamente.
