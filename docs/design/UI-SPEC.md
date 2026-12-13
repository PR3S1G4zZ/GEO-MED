---
phase: 0
slug: ui-design-contract
status: approved
shadcn_initialized: false
preset: none
created: 2026-12-12
---

# UI Design Contract (UI-SPEC) — GeoEstablecimientos Medellín

> Contrato visual e interactivo base derivado de `gsd-ui-phase` para las fases F2, F3, F4 y F6.

## Design System

| Property | Value |
|---|---|
| Tool | Tailwind CSS + CSS Custom Properties (`tokens.css`) |
| Preset | Custom Cartographic Civic System |
| Component library | Radix UI (`@radix-ui/react-dialog`, `@radix-ui/react-select`, `@radix-ui/react-checkbox`, `@radix-ui/react-tabs`, `@radix-ui/react-tooltip`) |
| Icon library | Lucide React (`lucide-react`) |
| Font | Montserrat (`400`, `600`, `700`) + Work Sans (`400`, `600`, `700`) + JetBrains Mono (`400`, `600`) vía `@fontsource` |

## Spacing Scale

| Token | Value | Usage |
|---|---|---|
| xs | 4px | Separación icono-texto y chips |
| sm | 8px | Gaps internos de tarjetas de fila e inputs |
| md-sm | 12px | Padding compacto en móvil |
| md | 16px | Padding estándar de paneles y campos |
| lg | 24px | Separación entre secciones de formulario y detalle |
| xl | 32px | Márgenes de diálogo escritorio |
| 2xl | 48px | Altura de botones primarios táctiles y header |

Exceptions: `44px × 44px` mínimo para objetivos táctiles sobre controles flotantes del mapa en móvil y tablet.

## Typography

| Role | Size | Weight | Line Height |
|---|---|---|---|
| Meta | 12px | 400 / 600 | 1.35 |
| Body / Control | 14px | 400 / 600 | 1.50 |
| Heading | 16px | 600 | 1.30 |
| Display | 20px | 600 | 1.20 |

## Color

| Role | Value | Usage |
|---|---|---|
| Dominant (60%) | `#F4F6F9` / `#FFFFFF` | Lienzo, paneles, bottom sheet, formularios |
| Secondary (30%) | `#10202F` / `#435263` / `#D9E2EC` | Texto de alto contraste, bordes 1px, metadatos |
| Accent (10%) | `#004884` / `#3366CC` / `#00A7B8` | CTA primario (`#004884` / degradado AA), marcador activo, foco y barras de acento |
| Destructive | `#B42318` | Errores de sync/GPS y botón Desactivar registro |

Accent reserved for: botón `Registrar establecimiento`, botón `Guardar caracterización`, anillo y cápsula de marcador seleccionado, indicador de foco `:focus-visible`, barras `.section-underline` y tab/píldora activa.

## Copywriting Contract

| Element | Copy |
|---|---|
| Primary CTA | `Registrar establecimiento` |
| Form Submit CTA | `Guardar caracterización` |
| Empty state heading | `Sin establecimientos en esta vista` |
| Empty state body | `Ajusta la búsqueda, cambia el filtro territorial o registra un nuevo establecimiento en esta zona.` |
| Error state (API/Sync) | `No pudimos completar la sincronización. El registro sigue seguro en este dispositivo; reintenta cuando tengas señal.` |
| GPS Denied error | `Acceso a ubicación denegado. Habilita el permiso de ubicación en el navegador e intenta capturar las coordenadas nuevamente.` |
| Santa Elena / Corregimiento notice | `Este corregimiento no tiene barrios urbanos oficiales en el catálogo base (su división rural corresponde a veredas, pendiente de habilitación institucional). El registro se guardará sin barrio asignado.` |
| Destructive confirmation | `Desactivar establecimiento: el registro dejará de mostrarse en el mapa público, conservando su historial de auditoría.` |

## UI Considerations

| Category | Element(s) | Status | Resolution / Reason |
|---|---|---|---|
| empty | listado-establecimientos, cola-sync, tabla-admin | ✅ covered | Renderiza mensaje contextual + acción directa de limpieza o captura |
| loading | mapa-marcadores, listado-lateral, detalle | ✅ covered | Skeleton loaders `#EEF1EC` + estado de carga de tiles sin bloquear navegación |
| error | gps-capture, sync-queue, api-fetch | ✅ covered | Mensajes accionables con botón `Reintentar` y preservación en IndexedDB |
| overflow | nombre-marcador, tabla-admin, bottom-sheet | ✅ covered | Truncado con `text-overflow: ellipsis`, scroll interno con safe-area y supresión de colisiones |
| offline | banner-conectividad, codigo-pendiente, cola-local | ✅ covered | Indicador permanente `Sin conexión` + código `Pendiente` + persistencia local |
| permission | detalle-responsable-firma, panel-admin | ✅ covered | Bloqueo visual + HTTP 401/403 si no posee rol autorizado |

## Checker Sign-Off

- [x] Dimension 1 Copywriting: PASS
- [x] Dimension 2 Visuals: PASS
- [x] Dimension 3 Color: PASS
- [x] Dimension 4 Typography: PASS
- [x] Dimension 5 Spacing: PASS
- [x] Dimension 6 Registry Safety: PASS (`shadcn` no utilizado; Radix UI oficial directo)

**Approval:** approved 2026-12-12
