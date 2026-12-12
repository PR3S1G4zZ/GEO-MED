# Guía de Configuración PWA y Estrategia Offline

## 1. Manifiesto y Service Worker (`apps/web/vite.config.ts`)

La PWA se configura con `vite-plugin-pwa` (`registerType: 'autoUpdate'`) y Workbox:
- **App Shell precacheado:** HTML, bundles JS/CSS, iconos (`192×192`, `512×512`, `maskable 512×512`) y fuentes tipográficas locales (`@fontsource/public-sans`, `@fontsource/jetbrains-mono`).
- **`navigateFallback: '/index.html'`:** excluyendo rutas `/api/` mediante `navigateFallbackDenylist` para nunca interceptar llamadas REST como HTML.
- **Caché de mosaicos OpenStreetMap:** estrategia `StaleWhileRevalidate` (`osm-tiles-cache`, máximo 250 entradas, expiración 7 días), mostrando aviso no bloqueante si un mosaico falla sin conexión.
- **Caché de catálogos:** `NetworkFirst` con timeout de 3 segundos sobre `/api/v1/catalogs/*`, respaldado adicionalmente por catálogo embebido en el bundle (`src/data/medellinTerritories.ts`).

## 2. Instalación en dispositivos

- **Android / Chrome / Edge escritorio:** captura el evento `beforeinstallprompt` mediante `usePwaInstall()` (`apps/web/src/hooks/usePwaInstall.ts`) y habilita el botón *"Instalar aplicación en este dispositivo"* en el panel de sincronización.
- **iOS / Safari (`iPhone` / `iPad`):** incluye meta etiquetas `apple-mobile-web-app-capable`, `apple-touch-icon` y `viewport-fit=cover` con variables CSS `env(safe-area-inset-*)`; además muestra instrucciones explícitas (*Compartir → Agregar a pantalla de inicio*).

## 3. Almacenamiento persistente y límites del navegador

- Al iniciar y abrir el panel de sincronización, la app invoca `navigator.storage.persist()` (`requestPersistentStorageInfo` en `src/db/localDb.ts`).
- **Advertencia iOS / Safari:** Safari puede depurar almacenamientos IndexedDB de aplicaciones web que **no** se instalen en pantalla de inicio tras 7 días sin uso (ITP). Se recomienda instalar la PWA y sincronizar apenas exista conectividad.
