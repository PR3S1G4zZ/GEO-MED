import { signClosing, stubClosingPolicy } from './support/closing';
import { test, expect, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';

const APPROVED_COVER = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jAioAAAAASUVORK5CYII=';
const OWNER_ID = '14810335-7906-4b31-8479-4035971cd924';
const INVENTORY_ID = 'a4cb2990-b337-47d2-9f45-4539d6bcc012';
const OTHER_INVENTORY_ID = '706e9769-3d0e-42f4-824b-418f9e39de57';
const LEGACY_QUEUE_ID = '2e36c102-b327-4d0b-8f57-3a7651a044fd';
const PUBLIC_INVENTORY_B_ID = 'cf96f3a3-64e9-4c0f-9d54-763c86c0f91a';

async function seedSyntheticInventory(page: Page, signedInUserId: string) {
  await page.evaluate(async ({ signedInUserId, ownerId, inventoryId, otherInventoryId }) => {
    window.localStorage.setItem(
      'geo_auth_session',
      JSON.stringify({
        token: 'synthetic-test-token',
        user: {
          id: signedInUserId,
          email: 'synthetic@example.invalid',
          nombre: 'Persona sintética de QA',
          rol: 'recolector',
        },
      })
    );

    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = window.indexedDB.open('geo_establecimientos_medellin_db');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = database.transaction(['establishments', 'fileBlobs'], 'readwrite');
    const capturedAt = '2026-12-15T12:00:00.000Z';
    const scores = {
      pertinencia: 4,
      accesibilidad: 4,
      sostenibilidad: 4,
      calidad_seguridad: 4,
      logistica: 4,
      articulacion: 4,
      promocion: 4,
    };

    for (const [id, name, capturedBy] of [
      [inventoryId, 'Cancha sintética alfa', ownerId],
      [otherInventoryId, 'Cancha ajena sintética', 'another-synthetic-owner'],
    ]) {
      transaction.objectStore('establishments').put({
        id,
        codigo: 'DEP-001',
        nombre: name,
        tipo: 'Equipamiento de prueba',
        responsable: null,
        comuna_codigo: '90',
        comuna_nombre: 'Corregimiento de Santa Elena',
        barrio_codigo: null,
        barrio_nombre: null,
        latitud: 6.235,
        longitud: -75.565,
        precision_gps: 10,
        fecha_captura: capturedAt,
        fecha_sincronizacion: capturedAt,
        estado: 'activo',
        sync_state: 'synced',
        consentimiento: null,
        sync_error: null,
        retry_count: 0,
        next_retry_at: null,
        created_at: capturedAt,
        updated_at: capturedAt,
        sector_codigo: 'DEP',
        priorizacion: scores,
        version_formula: 'v1',
        priorizacion_resultado: { version_formula: 'v1', puntaje_total: 80, clasificacion: 'incluida' },
        gps: { latitud: 6.235, longitud: -75.565, precision_gps: 10, metodo: 'web_geolocation', fecha_captura: capturedAt },
        ruta: 'Ruta sintética de QA',
        descripcion: 'Descripción sintética para verificar el visor.',
        direccion: 'Dirección privada sintética de QA',
        contacto_privado: 'Contacto ficticio que no debe mostrarse',
        capturado_por_id: capturedBy,
        capturado_por_nombre: 'Autoría sintética que no debe mostrarse',
      });
    }

    transaction.objectStore('fileBlobs').put({
      key: `${inventoryId}:fotografia`,
      establecimiento_id: inventoryId,
      tipo: 'fotografia',
      foto_id: 'b15bd5ee-654c-4cf4-b365-c24c588089e5',
      orden: 1,
      blob: new Blob(['imagen sintética'], { type: 'image/jpeg' }),
      sha256: 'a'.repeat(64),
      mime_type: 'image/jpeg',
      size: 16,
    });

    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    database.close();
  }, {
    signedInUserId,
    ownerId: OWNER_ID,
    inventoryId: INVENTORY_ID,
    otherInventoryId: OTHER_INVENTORY_ID,
  });
}

function publicInventoryFixture(id: string, nombre: string, subruta: string) {
  return {
    id,
    codigo: 'INV-PUBLICO',
    nombre,
    comuna_codigo: '90',
    comuna_nombre: 'Corregimiento de Santa Elena',
    barrio_codigo: null,
    barrio_nombre: 'Vereda sintética pública',
    latitud: 6.235,
    longitud: -75.565,
    precision_gps: 10,
    fecha_captura: '2026-12-15T12:00:00.000Z',
    fecha_sincronizacion: '2026-12-15T12:10:00.000Z',
    estado: 'activo',
    fotografia_url: null,
    miniatura_url: null,
    sector_codigo: 'DEP',
    tipo: 'Equipamiento público sintético',
    ruta: 'Ruta pública Santa Elena',
    subruta,
    // Deliberate decoys: this public response must never project these fields.
    direccion: 'Dirección privada remota sintética',
    contacto_privado: 'Contacto privado remoto sintético',
    creado_por_nombre: 'Autoría privada remota sintética',
  };
}

async function stubNetwork(page: Page, publicItems: unknown[] = []) {
  const writes: string[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    if (request.method() !== 'GET') writes.push(`${request.method()} ${new URL(request.url()).pathname}`);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items: publicItems, total: publicItems.length }),
    });
  });
  await page.route('https://tile.openstreetmap.org/**', (route) => route.abort());
  return writes;
}

async function seedSyntheticPendingLegacyRecord(page: Page) {
  await page.evaluate(async ({ id }) => {
    window.localStorage.setItem(
      'geo_auth_session',
      JSON.stringify({
        token: 'synthetic-sync-token',
        user: { id: 'synthetic-legacy-owner', email: 'legacy@example.invalid', nombre: 'Persona de prueba', rol: 'recolector' },
      })
    );
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = window.indexedDB.open('geo_establecimientos_medellin_db');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = database.transaction(['establishments', 'fileBlobs', 'syncQueue'], 'readwrite');
    const capturedAt = '2026-12-15T12:00:00.000Z';
    transaction.objectStore('establishments').put({
      id,
      codigo: 'PEND',
      nombre: 'Establecimiento heredado sintético',
      responsable: 'Persona de prueba',
      comuna_codigo: '90',
      comuna_nombre: 'Corregimiento de Santa Elena',
      barrio_codigo: null,
      barrio_nombre: null,
      latitud: 6.235,
      longitud: -75.565,
      precision_gps: 10,
      fecha_captura: capturedAt,
      fecha_sincronizacion: null,
      estado: 'activo',
      sync_state: 'pending',
      consentimiento: {
        nombre_firmante: 'Persona de prueba',
        aceptado: true,
        version_terminos: 'synthetic-v1',
        hash_contenido: 'b'.repeat(64),
        fecha_aceptacion: capturedAt,
      },
      sync_error: null,
      retry_count: 0,
      next_retry_at: Date.now(),
      created_at: capturedAt,
      updated_at: capturedAt,
    });
    for (const tipo of ['fotografia', 'miniatura', 'firma']) {
      const blob = new Blob([`archivo sintético ${tipo}`], { type: tipo === 'firma' ? 'image/png' : 'image/jpeg' });
      transaction.objectStore('fileBlobs').put({
        key: `${id}:${tipo}`,
        establecimiento_id: id,
        tipo,
        blob,
        sha256: 'c'.repeat(64),
        mime_type: blob.type,
        size: blob.size,
      });
    }
    transaction.objectStore('syncQueue').put({
      id,
      establecimiento_id: id,
      status: 'pending',
      attempts: 0,
      last_error: null,
      next_retry_at: Date.now(),
      created_at: capturedAt,
      updated_at: capturedAt,
    });
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    database.close();
  }, { id: LEGACY_QUEUE_ID });
}

test.describe('Navegación del inventario territorial', () => {
  test('muestra la portada autorizada en el marcador y no solicita una URL privada', async ({ page }) => {
    const privateCover = '/api/v1/files/private/portada-sintetica';
    const requests: string[] = [];
    page.on('request', (request) => requests.push(new URL(request.url()).pathname));
    await stubNetwork(page, [
      { ...publicInventoryFixture(INVENTORY_ID, 'Portada autorizada', 'Subruta alfa'), foto_portada_url: APPROVED_COVER },
      { ...publicInventoryFixture(PUBLIC_INVENTORY_B_ID, 'Portada privada', 'Subruta beta'), miniatura_url: privateCover },
    ]);
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    const visibleMarker = page.locator(`[data-inventory-marker-id="${INVENTORY_ID}"]`);
    const restrictedMarker = page.locator(`[data-inventory-marker-id="${PUBLIC_INVENTORY_B_ID}"]`);
    await expect(visibleMarker.locator('img')).toHaveAttribute('src', APPROVED_COVER);
    await expect.poll(() => visibleMarker.locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(1);
    await expect(restrictedMarker.locator('svg')).toHaveCount(1);
    await expect(restrictedMarker.locator('img')).toHaveCount(0);
    await expect(restrictedMarker.getByText('F', { exact: true })).toHaveCount(0);
    expect(requests).not.toContain(privateCover);
  });

  test('muestra el inventario remoto por ruta y subruta sin sesión ni campos privados', async ({ page }) => {
    const publicItems = [
      publicInventoryFixture(INVENTORY_ID, 'Cancha remota pública alfa', 'Subruta pública alfa'),
      publicInventoryFixture(PUBLIC_INVENTORY_B_ID, 'Cancha remota pública beta', 'Subruta pública beta'),
    ];
    const apiWrites = await stubNetwork(page, publicItems);
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    await expect(page.getByRole('button', { name: /Inventario \(2\)/ })).toBeVisible();
    await expect(page.locator(`[data-inventory-marker-id="${INVENTORY_ID}"]`)).toHaveCount(1);
    await expect(page.locator(`[data-inventory-marker-id="${PUBLIC_INVENTORY_B_ID}"]`)).toHaveCount(1);
    await expect(page.locator(`[data-marker-id="${INVENTORY_ID}"]`)).toHaveCount(0);

    await page.getByRole('button', { name: /Inventario \(2\)/ }).click();
    const explorer = page.getByRole('region', { name: 'Explorador de inventario territorial' });
    await expect(explorer.getByText('Cancha remota pública alfa')).toBeVisible();
    await page.getByLabel('Ruta', { exact: true }).selectOption('Ruta pública Santa Elena');
    await page.getByLabel('Subruta', { exact: true }).selectOption('Subruta pública beta');
    await expect(explorer.getByText('Cancha remota pública beta')).toBeVisible();
    await expect(explorer.getByText('Cancha remota pública alfa')).toHaveCount(0);
    await expect(page.locator(`[data-inventory-marker-id="${INVENTORY_ID}"]`)).toHaveCount(0);
    await expect(page.locator(`[data-inventory-marker-id="${PUBLIC_INVENTORY_B_ID}"]`)).toHaveCount(1);

    await explorer.getByRole('button', { name: /Cancha remota pública beta/ }).click();
    await expect(page.getByRole('heading', { name: 'Ficha de inventario' })).toBeVisible();
    await expect(page.getByText('Subruta pública beta')).toBeVisible();
    await expect(page.getByText('Dirección privada remota sintética')).toHaveCount(0);
    await expect(page.getByText('Contacto privado remoto sintético')).toHaveCount(0);
    await expect(page.getByText('Autoría privada remota sintética')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Editar' })).toHaveCount(0);
    expect(apiWrites).toEqual([]);
  });

  test('deduplica UUID público y local y conserva los campos privados solo para la persona propietaria', async ({ page }) => {
    const remote = { ...publicInventoryFixture(INVENTORY_ID.toUpperCase(), 'Cancha pública sincronizada', 'Subruta pública canónica'), foto_portada_url: APPROVED_COVER };
    const apiWrites = await stubNetwork(page, [remote]);
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await seedSyntheticInventory(page, OWNER_ID);
    await page.reload({ waitUntil: 'domcontentloaded' });

    await expect(page.getByRole('button', { name: /Inventario \(1\)/ })).toBeVisible();
    await expect(page.locator(`[data-inventory-marker-id="${INVENTORY_ID}"]`)).toHaveCount(1);
    await expect(page.locator(`[data-inventory-marker-id="${INVENTORY_ID}"] img`)).toHaveAttribute('src', APPROVED_COVER);
    await page.getByRole('button', { name: /Inventario \(1\)/ }).click();
    const explorer = page.getByRole('region', { name: 'Explorador de inventario territorial' });
    await expect(explorer.getByText('Cancha pública sincronizada')).toBeVisible();
    await expect(explorer.getByText('Cancha sintética alfa')).toHaveCount(0);
    await page.getByLabel('Ruta', { exact: true }).selectOption('Ruta pública Santa Elena');
    await page.getByLabel('Subruta', { exact: true }).selectOption('Subruta pública canónica');
    await explorer.getByRole('button', { name: /Cancha pública sincronizada/ }).click();
    await expect(page.getByRole('heading', { name: 'Ficha de inventario' })).toBeVisible();
    await expect(page.getByText('Dirección privada sintética de QA')).toBeVisible();
    await expect(page.getByText('Contacto ficticio que no debe mostrarse')).toHaveCount(0);
    await expect(page.getByText('Autoría sintética que no debe mostrarse')).toHaveCount(0);
    await expect(page.getByText('Dirección privada remota sintética')).toHaveCount(0);
    expect(apiWrites).toEqual([]);
  });

  for (const viewport of [
    { name: 'desktop', width: 1280, height: 800 },
    { name: 'mobile', width: 390, height: 844 },
  ]) {
    test(`muestra datos sintéticos autorizados y mantiene filtros del mapa en ${viewport.name}`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      const apiWrites = await stubNetwork(page);
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await seedSyntheticInventory(page, OWNER_ID);
      await page.reload({ waitUntil: 'domcontentloaded' });

      const openInventoryButton = page.getByRole('button', { name: /Inventario \(1\)/ });
      await expect(openInventoryButton).toBeVisible();
      const inventoryMapMarker = page.locator(`[data-inventory-marker-id="${INVENTORY_ID}"]`);
      await expect(inventoryMapMarker).toHaveCount(1);
      await expect(page.locator(`[data-inventory-marker-id="${OTHER_INVENTORY_ID}"]`)).toHaveCount(0);

      await openInventoryButton.click();
      const explorer = page.getByRole('region', { name: 'Explorador de inventario territorial' });
      await expect(page.getByRole('heading', { name: 'Inventario territorial' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
      await expect(explorer.getByText('Cancha sintética alfa')).toBeVisible();
      await expect(explorer.getByText('Cancha ajena sintética')).toHaveCount(0);

      await page.getByLabel('Buscar fichas por nombre, ruta o dirección').fill('No existe');
      await expect(page.getByText('Sin fichas en esta vista')).toBeVisible();
      await expect(page.locator(`[data-inventory-marker-id="${INVENTORY_ID}"]`)).toHaveCount(0);
      await page.getByLabel('Buscar fichas por nombre, ruta o dirección').fill('');
      await expect(page.locator(`[data-inventory-marker-id="${INVENTORY_ID}"]`)).toHaveCount(1);

      await explorer.getByRole('button', { name: /Cancha sintética alfa/ }).click();
      await expect(page.getByRole('heading', { name: 'Ficha de inventario' })).toBeVisible();
      await expect(page.getByText('Dirección privada sintética de QA')).toBeVisible();
      await expect(page.getByText('Contacto ficticio que no debe mostrarse')).toHaveCount(0);
      await expect(page.getByText('Autoría sintética que no debe mostrarse')).toHaveCount(0);

      await page.getByRole('button', { name: 'Volver al inventario' }).click();
      await page.getByRole('button', { name: 'Volver al mapa' }).click();
      const markerOnMap = page.locator(`[data-inventory-marker-id="${INVENTORY_ID}"]`);
      await expect(markerOnMap).toHaveCount(1);
      await expect(markerOnMap).toBeVisible();
      await markerOnMap.click();
      await expect(page.getByRole('heading', { name: 'Ficha de inventario' })).toBeVisible();

      expect(apiWrites).toEqual([]);
    });
  }

  test('oculta las fichas locales a otra sesión recolectora', async ({ page }) => {
    const apiWrites = await stubNetwork(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await seedSyntheticInventory(page, 'unrelated-synthetic-user');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /Inventario \(0\)/ }).click();
    await expect(page.getByRole('heading', { name: 'Inventario territorial' })).toBeVisible();
    await expect(page.getByText('Cancha sintética alfa')).toHaveCount(0);
    await expect(page.getByText('Dirección privada sintética de QA')).toHaveCount(0);
    expect(apiWrites).toEqual([]);
  });

  test('captura una ficha sintética y la guarda localmente antes del intento de sync', async ({ page }) => {
    const apiWrites: string[] = [];
    await page.context().grantPermissions(['geolocation']);
    await page.context().setGeolocation({ latitude: 6.234567, longitude: -75.56789, accuracy: 9.25 });
    await page.route('**/api/v1/**', async (route) => {
      const request = route.request();
      if (request.method() !== 'GET') {
        apiWrites.push(`${request.method()} ${new URL(request.url()).pathname}`);
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Respuesta sintética de QA; sin escritura real.' }),
        });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [], total: 0 }) });
    });
    await stubClosingPolicy(page);
    await page.route('https://tile.openstreetmap.org/**', (route) => route.abort());
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.evaluate((ownerId) => {
      window.localStorage.setItem('geo_auth_session', JSON.stringify({
        token: 'synthetic-capture-token',
        user: { id: ownerId, email: 'synthetic@example.invalid', nombre: 'Persona sintética de QA', rol: 'recolector' },
      }));
    }, OWNER_ID);
    await page.reload({ waitUntil: 'domcontentloaded' });

    await page.getByRole('button', { name: /Inventario \(0\)/ }).click();
    await page.getByRole('complementary').getByRole('button', { name: 'Registrar punto' }).click();
    await expect(page.getByRole('heading', { name: 'Nueva ficha de inventario' })).toBeVisible();

    await page.getByLabel(/^Ruta \/ subruta/).selectOption('SEC-CUL');
    await page.getByLabel(/^Tipo de registro/).selectOption('Escenario');
    await page.getByRole('textbox', { name: 'Nombre', exact: true }).fill('Casa cultural sintética de QA');
    await page.getByLabel(/^Comuna o corregimiento/).selectOption('90');
    await page.getByLabel('Dirección o referencia de acceso').fill('Referencia sintética de acceso');
    for (const [label, value] of [
      ['Pertinencia con el eje de entretenimiento', '0'],
      ['Accesibilidad física y comunicacional', '1,5'],
      ['Sostenibilidad y protección del patrimonio', '2.5'],
      ['Calidad y seguridad del servicio', '3'],
      ['Conectividad y viabilidad logística', '4'],
      ['Articulación con actores y comunidad', '5'],
      ['Potencial de promoción y comercialización', '0'],
    ]) {
      await page.getByLabel(new RegExp(`${label}, de 0 a 5`)).fill(value);
    }
    await page.getByLabel('Seleccionar fotografías de la galería').setInputFiles({
      name: 'foto-sintetica.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.from([0xff, 0xd8, 0xff]),
    });
    await expect(page.getByText('1 de 5')).toBeVisible();
    await page.getByRole('button', { name: 'Leer ubicación GPS' }).click();
    await expect(page.getByText('Ubicación actual leída desde el dispositivo.')).toBeVisible();
    await signClosing(page, page.getByRole('dialog', { name: 'Nueva ficha de inventario' }));
    await page.getByRole('button', { name: 'Guardar ficha' }).click();

    await expect(page.getByRole('heading', { name: 'Ficha de inventario' })).toBeVisible();
    await expect(page.getByText('Casa cultural sintética de QA')).toBeVisible();
    await expect(page.getByText('Referencia sintética de acceso')).toBeVisible();
    await expect.poll(() => apiWrites.length, { timeout: 10_000 }).toBeGreaterThan(0);

    const localInventory = await page.evaluate(async () => {
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = window.indexedDB.open('geo_establecimientos_medellin_db');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const transaction = database.transaction(['establishments', 'fileBlobs', 'syncQueue'], 'readonly');
      const records = await new Promise<Array<{ nombre: string; sector_codigo?: string; sync_state: string }>>((resolve, reject) => {
        const request = transaction.objectStore('establishments').getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const photos = await new Promise<number>((resolve, reject) => {
        const request = transaction.objectStore('fileBlobs').count();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const queue = await new Promise<number>((resolve, reject) => {
        const request = transaction.objectStore('syncQueue').count();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      await new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      });
      database.close();
      return { records, photos, queue };
    });
    expect(localInventory.records).toHaveLength(1);
    expect(localInventory.records[0]).toMatchObject({ nombre: 'Casa cultural sintética de QA', sector_codigo: 'SEC-CUL' });
    expect(localInventory.photos).toBeGreaterThan(0);
    expect(localInventory.queue).toBe(1);
    expect(apiWrites[0]).toMatch(/^PUT \/api\/v1\/sync\/establishments\/[0-9a-f-]+\/staging$/i);
  });

  test('una ficha sincronizada deja de ser editable por el recolector y el admin puede editarla', async ({ page }) => {
    const apiWrites: string[] = [];
    const privateReads: Array<{ path: string; authorization: string | undefined; query: string }> = [];
    const photoId = 'b15bd5ee-654c-4cf4-b365-c24c588089e5';
    const photoBytes = Buffer.from([0xff, 0xd8, 0xff]);
    const photoSha256 = createHash('sha256').update(photoBytes).digest('hex');
    const capturedAt = '2026-12-15T12:00:00.000Z';
    const scores = {
      pertinencia: 4,
      accesibilidad: 4,
      sostenibilidad: 4,
      calidad_seguridad: 4,
      logistica: 4,
      articulacion: 4,
      promocion: 4,
    };

    await page.route('**/api/v1/**', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (request.method() === 'GET') {
        if (url.pathname === '/api/v1/establishments') {
          await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [], total: 0 }) });
          return;
        }
        privateReads.push({ path: url.pathname, authorization: request.headers().authorization, query: url.search });
        if (url.pathname === `/api/v1/inventory/${INVENTORY_ID}`) {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              establishment: {
                id: INVENTORY_ID,
                codigo: 'DEP-001',
                nombre: 'Cancha sintética alfa',
                comuna_codigo: '90',
                comuna_nombre: 'Corregimiento de Santa Elena',
                barrio_codigo: null,
                barrio_nombre: null,
                latitud: 6.235,
                longitud: -75.565,
                precision_gps: 10,
                fecha_captura: capturedAt,
                creado_por: OWNER_ID,
                creado_por_nombre: 'Autoría privada sintética',
                sector_codigo: 'DEP',
                gps: { latitud: 6.235, longitud: -75.565, precision_gps: 10, metodo: 'web_geolocation', fecha_captura: capturedAt },
                ficha: {
                  tipo: 'Escenario',
                  ruta: 'Ruta sintética de QA',
                  descripcion: 'Descripción sincronizada desde el servidor.',
                  direccion: 'Dirección privada cargada por GET',
                  responsable_nombre: 'Contacto privado cargado por GET',
                  contacto_privado: 'Contacto privado legado GET',
                },
                priorizaciones: [{ ...scores, version_formula: 'v1', puntaje_total: 80, clasificacion: 'incluida', creado_en: capturedAt }],
                fotografias: [{
                  id: photoId,
                  establecimiento_id: INVENTORY_ID,
                  orden: 1,
                  mime_type: 'image/jpeg',
                  size: photoBytes.length,
                  sha256: photoSha256,
                  es_privado: true,
                  fecha_creacion: capturedAt,
                  download_url: `/api/v1/inventory/${INVENTORY_ID}/photos/${photoId}`,
                }],
              },
            }),
          });
          return;
        }
        if (url.pathname === `/api/v1/inventory/${INVENTORY_ID}/photos/${photoId}`) {
          await route.fulfill({ status: 200, contentType: 'image/jpeg', body: photoBytes });
          return;
        }
        await route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'Not found (synthetic QA).' }) });
        return;
      }
      apiWrites.push(`${request.method()} ${url.pathname}`);
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Respuesta sintética de QA; sin escritura real.' }),
      });
    });
    await page.route('https://tile.openstreetmap.org/**', (route) => route.abort());
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await seedSyntheticInventory(page, OWNER_ID);
    await page.reload({ waitUntil: 'domcontentloaded' });

    await page.getByRole('button', { name: /Inventario \(1\)/ }).click();
    const explorer = page.getByRole('region', { name: 'Explorador de inventario territorial' });
    await explorer.getByRole('button', { name: /Cancha sintética alfa/ }).click();
    await expect(page.getByRole('heading', { name: 'Ficha de inventario' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Editar', exact: true })).toHaveCount(0);
    await page.evaluate(() => {
      const session = JSON.parse(localStorage.getItem('geo_auth_session')!);
      session.user.rol = 'administrador';
      session.user.id = '1302fd6e-504c-4a32-b8ce-c2f012110c7a';
      localStorage.setItem('geo_auth_session', JSON.stringify(session));
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /Inventario \(2\)/ }).click();
    await explorer.getByRole('button', { name: /Cancha sintética alfa/ }).click();
    await page.getByRole('button', { name: 'Editar' }).click();

    await expect(page.getByRole('heading', { name: 'Editar ficha de inventario' })).toBeVisible();
    await expect(page.getByLabel('Dirección o referencia de acceso')).toHaveValue('Dirección privada cargada por GET');
    await expect(page.getByLabel(/Nombre del responsable o contacto/i)).toHaveValue('Contacto privado cargado por GET');
    await expect(page.getByText('1 de 5')).toBeVisible();
    expect(privateReads).toEqual([
      { path: `/api/v1/inventory/${INVENTORY_ID}`, authorization: 'Bearer synthetic-test-token', query: '' },
      { path: `/api/v1/inventory/${INVENTORY_ID}/photos/${photoId}`, authorization: 'Bearer synthetic-test-token', query: '' },
    ]);

    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page.getByRole('heading', { name: 'Ficha de inventario' })).toBeVisible();
    await expect(page.getByText('Dirección privada cargada por GET')).toBeVisible();
    await expect(page.getByText('Contacto privado cargado por GET')).toHaveCount(0);
    await expect.poll(() => apiWrites.length, { timeout: 10_000 }).toBeGreaterThan(0);
    expect(apiWrites[0]).toBe(`PATCH /api/v1/inventory/${INVENTORY_ID}`);

    const queuedEdit = await page.evaluate(async (inventoryId) => {
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = window.indexedDB.open('geo_establecimientos_medellin_db');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const transaction = database.transaction(['syncQueue'], 'readonly');
      const record = await new Promise<{ operation?: string; status: string } | undefined>((resolve, reject) => {
        const request = transaction.objectStore('syncQueue').get(inventoryId);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      database.close();
      return record;
    }, INVENTORY_ID);
    expect(queuedEdit).toMatchObject({ operation: 'update', status: 'failed' });
  });

  test('mantiene la sincronización activa mientras el cierre de una ficha está abierto', async ({ page }) => {
    const apiWrites: string[] = [];
    await page.addInitScript(() => {
      const testWindow = window as Window & { __syntheticOnline: boolean };
      testWindow.__syntheticOnline = false;
      Object.defineProperty(navigator, 'onLine', {
        configurable: true,
        get: () => testWindow.__syntheticOnline,
      });
    });
    await page.route('**/api/v1/**', async (route) => {
      const request = route.request();
      const pathname = new URL(request.url()).pathname;
      if (request.method() !== 'GET') {
        apiWrites.push(`${request.method()} ${pathname}`);
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Respuesta sintética de QA; sin escritura real.' }),
        });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [], total: 0 }) });
    });
    await page.route('https://tile.openstreetmap.org/**', (route) => route.abort());
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await seedSyntheticPendingLegacyRecord(page);
    await page.reload({ waitUntil: 'domcontentloaded' });

    await expect(page.getByRole('button', { name: 'Demo piloto', exact: true })).toHaveCount(0);
      await page.getByRole('button', { name: 'Registrar punto', exact: true }).first().click();
    await page.getByRole('button', { name: /^10\./ }).click();
    await expect(page.getByRole('heading', { name: /Autorizaciones y firma/i })).toBeVisible();
    await page.evaluate(() => {
      (window as Window & { __syntheticOnline: boolean }).__syntheticOnline = true;
      window.dispatchEvent(new Event('online'));
    });

    await expect.poll(() => apiWrites, { timeout: 10_000 }).toContain(
      `PUT /api/v1/sync/establishments/${LEGACY_QUEUE_ID}/staging`
    );
  });
});
