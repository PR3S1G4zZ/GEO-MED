# Guía de Configuración PWA y Estrategia Offline

## 1. Manifiesto y Service Worker (`apps/web/vite.config.ts`)

La PWA se configura con `vite-plugin-pwa` (`registerType: 'prompt'`) y Workbox:
- **App Shell precacheado:** HTML, bundles JS/CSS, iconos (`192×192`, `512×512`, `maskable 512×512`) y fuentes tipográficas locales (`@fontsource/public-sans`, `@fontsource/jetbrains-mono`).
- **`navigateFallback: '/index.html'`:** excluyendo rutas `/api/` mediante `navigateFallbackDenylist` para nunca interceptar llamadas REST como HTML.
- **Caché de mosaicos OpenStreetMap:** estrategia `StaleWhileRevalidate` (`osm-tiles-cache`, máximo 250 entradas, expiración 7 días), mostrando aviso no bloqueante si un mosaico falla sin conexión.
- **Caché de catálogos:** `NetworkFirst` con timeout de 3 segundos sobre `/api/v1/catalogs/*`, respaldado adicionalmente por catálogo embebido en el bundle (`src/data/medellinTerritories.ts`).

### Actualizaciones con la pestaña abierta

- `PwaUpdateNotice` registra `sw.js` y, como la app nunca navega, pide al navegador que busque versión nueva cada 60 s con la pestaña visible, al volver a la pestaña, al enfocarla y al recuperar conexión.
- Cuando hay versión nueva, la app se recarga sola en el primer momento seguro: sin una ficha abierta, sin un campo con el foco y sin una sincronización en curso. Mientras espera muestra *"Hay una versión nueva de GEO-MED"*. Los borradores y fichas sin enviar quedan en IndexedDB y sobreviven a la recarga.
- Si otra pestaña ya activó la versión nueva, esta pestaña también se recarga sola en cuanto sea seguro.
- **Pestañas con una versión vieja:** `sw.js` importa `public/sw-takeover.js`. Al instalarse, el service worker nuevo pregunta a cada pestaña abierta si maneja sus propias actualizaciones (`answerServiceWorkerProbes` en `main.tsx` responde que sí). Si alguna no responde en 4 s, corre código anterior a este mecanismo: el service worker se activa sin esperar, toma el control y recarga solo esas pestañas con `client.navigate()`. Las pestañas actuales siguen su flujo normal. Así nadie tiene que cerrar todas las pestañas o la app para pasar a la versión nueva.
- Límite del navegador: una pestaña vieja solo se entera cuando el navegador busca un `sw.js` nuevo, y eso pasa al abrir o recargar la app (o una pestaña cualquiera del sitio), o cada 24 h de uso. En iPhone/iPad basta con abrir la app una vez; ya no hace falta cerrarla dos veces.
- nginx sirve `index.html`, `sw.js` y `sw-takeover.js` sin caché, y los archivos de `/assets/` (con hash) como inmutables. Un archivo de `/assets/` que no existe responde 404 en vez de `index.html`; si una carga diferida falla por eso, `main.tsx` recarga una vez (salvo con una ficha abierta).

## 2. Instalación en dispositivos

- **Android / Chrome / Edge escritorio:** captura el evento `beforeinstallprompt` mediante `usePwaInstall()` (`apps/web/src/hooks/usePwaInstall.ts`) y habilita el botón *"Instalar aplicación en este dispositivo"* en el panel de sincronización.
- **iOS / Safari (`iPhone` / `iPad`):** incluye meta etiquetas `apple-mobile-web-app-capable`, `apple-touch-icon` y `viewport-fit=cover` con variables CSS `env(safe-area-inset-*)`; además muestra instrucciones explícitas (*Compartir → Agregar a pantalla de inicio*).

## 3. Almacenamiento persistente y límites del navegador

- Al iniciar y abrir el panel de sincronización, la app invoca `navigator.storage.persist()` (`requestPersistentStorageInfo` en `src/db/localDb.ts`).
- **Advertencia iOS / Safari:** Safari puede depurar almacenamientos IndexedDB de aplicaciones web que **no** se instalen en pantalla de inicio tras 7 días sin uso (ITP). Se recomienda instalar la PWA y sincronizar apenas exista conectividad.
