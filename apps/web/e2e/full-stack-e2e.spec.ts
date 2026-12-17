import { createHash } from 'node:crypto';
import { test, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';

const API_ORIGIN = process.env.E2E_API_ORIGIN || 'http://127.0.0.1:8080';

// Minimal valid 1x1 PNG bytes for reliable camera/gallery upload and historical signature seeding.
const TINY_PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

function sha256Hex(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

async function loginThroughDialog(page: Page, email: string, password: string) {
  await page.getByRole('button', { name: /Acceso institucional|Acceso/i }).click();
  await page.getByLabel(/Correo electrónico institucional/i).fill(email);
  await page.getByLabel(/Contraseña/i).fill(password);
  await page.getByRole('button', { name: /^Ingresar$/i }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });
}

async function apiLogin(request: APIRequestContext, email: string, password: string): Promise<string> {
  const res = await request.post(`${API_ORIGIN}/api/v1/auth/login`, {
    data: { email, password },
  });
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { access_token?: string; token?: string };
  const token = body.access_token || body.token;
  if (!token) throw new Error('Login did not return access token');
  return token;
}

const ACTOR_SURVEY_CAPTURE = process.env.VITE_ACTOR_SURVEY_TEST === 'true';

async function completeActorSurvey(page: Page, dialog: Locator, number: string) {
  const survey = dialog.getByRole('region', { name: 'Encuesta del actor del punto' });
  await survey.getByText('Diligenciar encuesta de prueba', { exact: true }).click();
  await survey.getByLabel('Tipo de actor').selectOption('Familia silletera');
  await survey.getByLabel('Tipo de documento').selectOption('PA');
  await survey.getByLabel('Número de documento').fill(number);
  await survey.getByLabel('Nombre completo').fill('Actor Ficticio QA');
  const dimensions = ['Organización', 'Guianza y narrativa', 'Itinerario y tiempos',
    'Experiencias', 'Accesibilidad e inclusión', 'Seguridad', 'Sostenibilidad', 'Servicios',
    'Valoración global del recorrido', 'Probabilidad de recomendar la ruta'];
  for (const dimension of dimensions) {
    await survey.getByRole('radio', { name: `${dimension}: 4 de 5`, exact: true }).locator('xpath=..').click();
  }
  const pad = survey.getByTestId('signature-canvas');
  await expect(pad).toHaveCount(0);
  await survey.getByRole('checkbox', { name: /tratamiento de datos de prueba/i }).check();
  await pad.scrollIntoViewIfNeeded();
  const box = (await pad.boundingBox())!;
  await page.mouse.move(box.x + 25, box.y + 50);
  await page.mouse.down();
  await page.mouse.move(box.x + 100, box.y + 85);
  await page.mouse.move(box.x + 170, box.y + 40);
  await page.mouse.up();
  await survey.getByRole('button', { name: 'Terminar encuesta de prueba' }).click();
  await expect(survey.getByRole('status', { name: 'Resultado simulado' })).toContainText('4,00 / 5');
}

/** Seeds one historical establishment WITH handwritten signature and NO sector_codigo via real ACID API. */
async function seedHistoricalPointWithSignature(request: APIRequestContext, token: string): Promise<{ id: string; codigo: string }> {
  const id = '90000000-0000-4000-8000-000000000101';
  const fileSha = sha256Hex(TINY_PNG_BYTES);
  const capturedAt = '2026-12-10T14:20:00Z';

  const stageRes = await request.put(`${API_ORIGIN}/api/v1/sync/establishments/${id}/staging`, {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      nombre: 'Taller Histórico La Floresta E2E',
      responsable: 'Hernán Gómez Privado Histórico',
      comuna_codigo: '12',
      barrio_codigo: '1208',
      latitud: 6.2584,
      longitud: -75.5968,
      precision_gps: 7.5,
      fecha_captura: capturedAt,
      consentimiento: {
        nombre_firmante: 'Hernán Gómez Privado Histórico',
        aceptado: true,
        version_terminos: 'v1.0-provisional',
        hash_contenido: 'a'.repeat(64),
        fecha_aceptacion: capturedAt,
      },
      expected_files: {
        fotografia_sha256: fileSha,
        miniatura_sha256: fileSha,
        firma_sha256: fileSha,
      },
    },
  });
  expect([200, 202]).toContain(stageRes.status());

  for (const tipo of ['fotografia', 'miniatura', 'firma']) {
    const upRes = await request.put(`${API_ORIGIN}/api/v1/sync/establishments/${id}/files/${tipo}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        'X-File-SHA256': fileSha,
      },
      multipart: {
        file: {
          name: `${tipo}.png`,
          mimeType: 'image/png',
          buffer: TINY_PNG_BYTES,
        },
      },
    });
    expect(upRes.status()).toBe(200);
  }

  const commitRes = await request.post(`${API_ORIGIN}/api/v1/sync/establishments/${id}/commit`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect([200, 201]).toContain(commitRes.status());
  const committed = (await commitRes.json()) as { establishment?: { codigo?: string } };
  const codigo = committed.establishment?.codigo;
  if (!codigo) throw new Error(`Commit did not return historical codigo: ${JSON.stringify(committed)}`);
  return { id, codigo };
}

test.describe('Suite E2E Full-Stack — Puertas de Salida Ficha A+C, Históricos, Offline y Admin', () => {
  test('verifica Registrar punto unificado, horarios, accesibilidad, Anexo C con recálculo en servidor, históricos con firma privada, borrador offline y exportación', async ({
    browser,
    request,
  }, testInfo) => {
    test.setTimeout(180_000);

    // Ensure Go e2e-server is running before executing full-stack assertions
    const health = await request.get(`${API_ORIGIN}/api/v1/catalogs/territories`).catch(() => null);
    if (!health || health.status() !== 200) {
      throw new Error(`Se requiere cmd/e2e-server activo en ${API_ORIGIN} para ejecutar full-stack-e2e.spec.ts`);
    }

    const collectorToken = await apiLogin(request, 'recolector.demo@medellin.local', 'Recolector2026!');
    const adminToken = await apiLogin(request, 'admin.demo@medellin.local', 'AdminGeo2026!');

    // Seed historical point (NO sector_codigo, WITH restricted signature)
    const historical = await seedHistoricalPointWithSignature(request, collectorToken);

    // Verify server-side Anexo C authoritative recalculation ignoring tampered puntaje_total/clasificacion
    const tamperedId = '90000000-0000-4000-8000-000000000202';
    const photoSha = sha256Hex(TINY_PNG_BYTES);
    const tamperRes = await request.put(`${API_ORIGIN}/api/v1/sync/establishments/${tamperedId}/staging`, {
      headers: { Authorization: `Bearer ${collectorToken}` },
      data: {
        nombre: 'Control Servidor Recálculo E2E',
        tipo: 'Atractivo',
        sector_codigo: 'DEP',
        ruta: 'Ruta Deporte',
        comuna_codigo: '14',
        barrio_codigo: '1414',
        gps: {
          latitud: 6.2104,
          longitud: -75.5712,
          precision_gps: 8,
          metodo: 'web_geolocation',
          fecha_captura: '2026-12-15T10:00:00Z',
        },
        // Weighted sum: (2.4995/5)*100 -> 49.99 (solo_inventario), while tampered body claims 99.9 / incluida
        puntaje_total: 99.9,
        clasificacion: 'incluida',
        version_formula: 'v1',
        priorizacion: {
          pertinencia: 2.4995,
          accesibilidad: 2.4995,
          sostenibilidad: 2.4995,
          calidad_seguridad: 2.4995,
          logistica: 2.4995,
          articulacion: 2.4995,
          promocion: 2.4995,
        },
        fotografias: [
          {
            id: '90000000-0000-4000-8000-000000000301',
            orden: 1,
            sha256: photoSha,
            mime_type: 'image/png',
            size: TINY_PNG_BYTES.length,
          },
        ],
      },
    });
    expect([200, 202]).toContain(tamperRes.status());
    const tamperBody = (await tamperRes.json()) as {
      priorizacion_resultado?: { puntaje_total: number; clasificacion: string };
    };
    expect(tamperBody.priorizacion_resultado?.puntaje_total).toBeCloseTo(49.99, 2);
    expect(tamperBody.priorizacion_resultado?.clasificacion).toBe('solo_inventario');

    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      geolocation: { latitude: 6.2089, longitude: -75.4995, accuracy: 8 },
      permissions: ['geolocation'],
    });
    const page = await context.newPage();

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.leaflet-container')).toBeVisible();
    await page.evaluate(async () => {
      if ('serviceWorker' in navigator) {
        await navigator.serviceWorker.ready;
      }
    });

    await loginThroughDialog(page, 'recolector.demo@medellin.local', 'Recolector2026!');

    // 1. Unified Entry Point #1: Map -> "Registrar punto" opens Ficha A+C (no signature canvas or authorization section)
    await page.locator('button:has-text("Registrar punto"):visible').first().click();
    let dialog = page.getByRole('dialog', { name: 'Nueva ficha de inventario' });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('canvas')).toHaveCount(0);
    await expect(dialog.getByText('Autorización de datos', { exact: true })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Cerrar ficha de inventario' }).click();
    await expect(dialog).toHaveCount(0);

    // 2. Unified Entry Point #2: Panel Recolector (Inventario) -> "Registrar punto" opens the EXACT same dialog
    await page.getByRole('button', { name: /Inventario \(/ }).click();
    await page.getByRole('complementary').getByRole('button', { name: 'Registrar punto' }).click();
    dialog = page.getByRole('dialog', { name: 'Nueva ficha de inventario' });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('canvas')).toHaveCount(0);

    // Block 1: Identificación (fictitious data, no internal DEP/SEC codes exposed)
    await expect(dialog.getByText(/\b(DEP|SEC-CUL|SEC-SOC|SEC-DEP)\b/)).toHaveCount(0);
    await dialog.getByLabel(/^Ruta \/ subruta/).selectOption('SEC-CUL');
    await dialog.getByLabel(/^Tipo de registro/).selectOption('Escenario');
    await dialog.getByRole('textbox', { name: 'Nombre', exact: true }).fill('Casa Cultural Ficticia Santa Elena E2E');
    const category = dialog.getByRole('combobox', { name: 'Categoría' });
    await expect(category.getByRole('option').last()).toHaveText('Otra');
    await category.selectOption({ label: 'Otra' });
    await dialog.getByLabel('Especifica la categoría').fill('Patrimonio vivo y teatro comunitario');
    await dialog.getByLabel(/^Descripción/).fill('Punto ficticio completo para validar ficha única A+C.');

    // Block 2: Ubicación + independent Dirección & GPS
    await dialog.getByLabel(/^Comuna o corregimiento/).selectOption('90');
    await dialog.getByLabel(/Vereda o complemento territorial/i).fill('Vereda Mazo (ficticio)');
    await dialog.getByLabel('Dirección o referencia de acceso').fill('Camino inicial km 2, Portón ficticio');
    await dialog.getByRole('button', { name: 'Leer ubicación GPS' }).click();
    await expect(dialog.getByText('6.208900°')).toBeVisible();
    await expect(dialog.getByText('-75.499500°')).toBeVisible();
    // Editing address does NOT overwrite captured GPS; recapturing GPS does NOT alter address
    await dialog.getByLabel('Dirección o referencia de acceso').fill('Camino editado km 3, Casa ficticia');
    await expect(dialog.getByText('6.208900°')).toBeVisible();
    await context.setGeolocation({ latitude: 6.2095, longitude: -75.5002, accuracy: 6 });
    await dialog.getByRole('button', { name: 'Recapturar GPS' }).click();
    await expect(dialog.getByText('6.209500°')).toBeVisible();
    await expect(dialog.getByLabel('Dirección o referencia de acceso')).toHaveValue('Camino editado km 3, Casa ficticia');

    // Block 3: Responsable y formalidad
    await dialog.getByLabel(/Nombre del responsable o contacto/i).fill('Marta Posada Ficticia');
    await dialog.getByLabel(/Cargo o rol/i).fill('Gestora cultural');
    await dialog.getByLabel(/Teléfono/i).fill('3001239999');
    await dialog.getByLabel(/Correo electrónico/i).fill('marta.ficticia@ejemplo.invalid');
    await dialog.getByLabel(/Estado de formalidad/i).selectOption('organizacion_comunitaria');
    await dialog.getByLabel(/Estado de RNT/i).selectOption('no_aplica');

    // Block 4: weekday group with two shifts, a different Saturday, and no required price
    await dialog.getByLabel('Horario fijo').click();
    const weekdays = dialog.getByRole('group', { name: 'Horario 1' });
    await weekdays.getByRole('button', { name: 'Todos los días' }).click();
    await expect(weekdays.getByLabel('Domingo', { exact: true })).toBeChecked();
    await weekdays.getByLabel('Domingo', { exact: true }).uncheck();
    await weekdays.getByLabel('Sábado', { exact: true }).uncheck();
    await weekdays.getByLabel('Hora de inicio turno 1').fill('08:00');
    await weekdays.getByLabel('Hora de fin turno 1').fill('12:00');
    await weekdays.getByRole('button', { name: 'Agregar turno' }).click();
    await weekdays.getByLabel('Hora de inicio turno 2').fill('11:00');
    await weekdays.getByLabel('Hora de fin turno 2').fill('15:00');
    await expect(dialog.getByText(/no pueden solaparse/i)).toBeVisible();
    await weekdays.getByLabel('Hora de inicio turno 2').fill('14:00');
    await weekdays.getByLabel('Hora de fin turno 2').fill('18:00');
    await expect(dialog.getByText(/no pueden solaparse/i)).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Agregar horario distinto' }).click();
    const saturday = dialog.getByRole('group', { name: 'Horario 2' });
    await saturday.getByLabel('Sábado', { exact: true }).check();
    await saturday.getByLabel('Hora de inicio turno 1').fill('09:00');
    await saturday.getByLabel('Hora de fin turno 1').fill('13:00');
    await dialog.getByLabel('¿Requiere reserva previa? · Sí').click();
    await dialog.getByLabel('Tipo de tarifa').selectOption('segun_actividad');
    await expect(dialog.getByLabel('Detalle de tarifa (opcional)')).not.toBeVisible();

    // Block 5: Servicios
    await dialog.getByLabel('Alimentación · Aplica').click();
    await dialog.getByLabel('Baños · Aplica').click();

    // Block 6: Accesibilidad e idioma independientes
    await dialog.getByLabel('Movilidad reducida · Parcial').click();
    await dialog.getByLabel(/Observación de movilidad reducida/i).fill('Rampa en acceso principal');
    await dialog.getByLabel('Señalización física e informativa · Aplica').click();
    await dialog.getByLabel('Material escrito o informativo en inglés · Aplica').click();
    await expect(dialog.getByLabel('Guianza en inglés · Aplica')).not.toBeChecked();
    await dialog.getByLabel('Guianza en inglés · Bajo reserva').click();
    await dialog.getByLabel(/Observación de guianza en inglés/i).fill('Disponible con reserva previa de 48h');

    // Block 7: Seguridad y sostenibilidad
    await dialog.getByLabel(/Medidas de seguridad/i).fill('Extintor vigente y botiquín certificado');
    await dialog.getByLabel(/Manejo ambiental y de residuos/i).fill('Separación en 3 puntos ecológicos');

    // Block 8: Anexo C completo (49.99 -> 50 -> 69.99 -> 70, decimal coma 4,5, 0 vs vacío, observaciones)
    const criteriaLabels = [
      /Pertinencia con el eje de entretenimiento, de 0 a 5/,
      /Accesibilidad física y comunicacional, de 0 a 5/,
      /Sostenibilidad y protección del patrimonio, de 0 a 5/,
      /Calidad y seguridad del servicio, de 0 a 5/,
      /Conectividad y viabilidad logística, de 0 a 5/,
      /Articulación con actores y comunidad, de 0 a 5/,
      /Potencial de promoción y comercialización, de 0 a 5/,
    ];
    // 0 on first criterion -> distinto de Sin diligenciar; empty stays Sin diligenciar
    await dialog.getByLabel(criteriaLabels[0]!).fill('0');
    await expect(dialog.getByText(/Sin clasificación final hasta completar los 7 criterios/i)).toBeVisible();

    // Test boundary thresholds: 49.99 (<50 solo_inventario), 50 (complementaria), 69.99 (complementaria), 70 (incluida)
    for (const [val, expectedClass] of [
      ['2,4995', 'Solo inventario'],
      ['2.5', 'Complementaria'],
      ['3,4995', 'Complementaria'],
      ['3.5', 'Incluida en la ruta'],
    ] as const) {
      for (const label of criteriaLabels) {
        await dialog.getByLabel(label).fill(val);
      }
      await expect(dialog.getByText(expectedClass).first()).toBeVisible();
    }

    // Set final fictitious scores (including 4,5 decimal and 0) + optional criterion observations
    const finalScores = ['4,5', '4', '4', '4.5', '3', '5', '0'];
    for (let i = 0; i < criteriaLabels.length; i++) {
      await dialog.getByLabel(criteriaLabels[i]!).fill(finalScores[i]!);
    }
    await dialog.getByLabel(/Observación de Pertinencia con el eje de entretenimiento/i).fill('Alta coherencia temática en Santa Elena');
    await dialog.getByLabel(/Observación de Potencial de promoción y comercialización/i).fill('Observación C privada de promoción');

    // Capture Desktop 1440x900 screenshot of complete Ficha A+C with fictitious data
    await page.screenshot({ path: testInfo.outputPath('ficha-ac-desktop-1440x900.png'), fullPage: false });

    // Block 9: Photo 1 + Metadata + Single Save -> creates ONE single record synced to server
    await dialog.getByLabel('Seleccionar fotografías de la galería').setInputFiles({
      name: 'casa-cultural-ficticia.png',
      mimeType: 'image/png',
      buffer: TINY_PNG_BYTES,
    });
    await expect(dialog.getByText('1 de 5')).toBeVisible();
    await expect(dialog.getByText(/Diligenciado por: Recolector Piloto/i)).toBeVisible();

    if (ACTOR_SURVEY_CAPTURE) {
      await dialog.getByRole('button', { name: 'Guardar ficha' }).click();
      await expect(dialog.getByRole('alert').filter({ hasText: 'Completa la encuesta del actor' })).toBeVisible();
      await completeActorSurvey(page, dialog, 'QA-001');
    }

    await dialog.getByRole('button', { name: 'Guardar ficha' }).click();
    await expect(dialog).toHaveCount(0, { timeout: 15_000 });

    await expect(page.getByText('Casa Cultural Ficticia Santa Elena E2E')).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(1500);

    // The collector can read the saved private gallery without exposing it to the public map.
    await page.getByRole('button', { name: 'Volver al inventario' }).click();
    await page.getByRole('button', { name: 'Mis registros', exact: true }).click();
    const myRecords = page.getByRole('dialog', { name: 'Mis registros' });
    await myRecords.getByRole('button', { name: 'Ver ficha Casa Cultural Ficticia Santa Elena E2E' }).click();
    const savedCover = myRecords.getByRole('img', { name: 'Foto de portada', exact: true });
    await expect(savedCover).toBeVisible();
    await expect.poll(() => savedCover.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    await expect(myRecords.getByRole('button', { name: 'Editar', exact: true })).toHaveCount(0);
    await myRecords.getByRole('button', { name: 'Cerrar cola de sincronización' }).click();

    // 3. Offline draft with Solo con cita survives reload -> resumes -> syncs ONCE without duplicates
    await page.getByRole('button', { name: 'Volver al mapa' }).click();
    await context.setOffline(true);
    await expect(page.getByText(/Sin conexión/i).first()).toBeVisible();
    await page.locator('button:has-text("Registrar punto"):visible').first().click();
    dialog = page.getByRole('dialog', { name: 'Nueva ficha de inventario' });
    await dialog.getByLabel(/^Ruta \/ subruta/).selectOption('DEP');
    await dialog.getByLabel(/^Tipo de registro/).selectOption('Operador');
    await dialog.getByRole('textbox', { name: 'Nombre', exact: true }).fill('Borrador Offline Solo Cita E2E');
    await dialog.getByLabel(/^Comuna o corregimiento/).selectOption('14');
    await dialog.getByLabel('Barrio oficial').selectOption('1414');
    await dialog.getByLabel('Solo con cita').click();
    await expect(dialog.getByRole('group', { name: 'Horario 1' })).toHaveCount(0);
    await dialog.getByLabel(/Canal o instrucciones de reserva/i).fill('WhatsApp institucional ficticio');
    await dialog.getByLabel(/Disponibilidad habitual/i).fill('Martes a sábado bajo cita');
    await dialog.getByRole('button', { name: 'Guardar borrador' }).click();
    await expect(dialog).toHaveCount(0);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /Mis registros/i }).click();
    await expect(page.getByText('Borrador Offline Solo Cita E2E')).toBeVisible();
    await page.getByRole('button', { name: 'Retomar borrador' }).first().click();

    dialog = page.getByRole('dialog', { name: 'Completar borrador de inventario' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel('Solo con cita')).toBeChecked();
    await expect(dialog.getByLabel(/Canal o instrucciones de reserva/i)).toHaveValue('WhatsApp institucional ficticio');
    await dialog.getByRole('button', { name: 'Leer ubicación GPS' }).click();
    await expect(dialog.getByText('6.209500°')).toBeVisible();
    await dialog.getByLabel('Seleccionar fotografías de la galería').setInputFiles({
      name: 'borrador-sync.png',
      mimeType: 'image/png',
      buffer: TINY_PNG_BYTES,
    });
    for (const label of criteriaLabels) {
      await dialog.getByLabel(label).fill('4');
    }
    if (ACTOR_SURVEY_CAPTURE) {
      await completeActorSurvey(page, dialog, 'QA-002');
      await dialog.getByRole('button', { name: 'Guardar borrador' }).click();
      await expect(dialog).toHaveCount(0);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: /Mis registros/i }).click();
      await page.getByRole('button', { name: 'Retomar borrador' }).first().click();
      dialog = page.getByRole('dialog', { name: 'Completar borrador de inventario' });
      await expect(dialog.getByText('Encuesta de prueba completa: 4,00 / 5')).toBeVisible();
    }

    await dialog.getByRole('button', { name: 'Guardar ficha' }).click();
    await expect(dialog).toHaveCount(0);

    await context.setOffline(false);
    await page.evaluate(() => {
      window.dispatchEvent(new Event('online'));
    });

    // 4. Verify zero duplicate creations in real API and verify Mobile 390x844 screenshot with fictitious Ficha A+C
    await expect
      .poll(
        async () => {
          const res = await request.get(`${API_ORIGIN}/api/v1/establishments`);
          if (res.status() !== 200) return 0;
          const body = (await res.json()) as { items: Array<{ nombre: string }> };
          return body.items.filter((i) => i.nombre === 'Borrador Offline Solo Cita E2E').length;
        },
        { timeout: 15_000 }
      )
      .toBe(1);
    const publicRes = await request.get(`${API_ORIGIN}/api/v1/establishments`);
    expect(publicRes.status()).toBe(200);
    const publicBody = (await publicRes.json()) as {
      items: Array<{ id: string; nombre: string; codigo: string; sector_codigo?: string | null }>;
    };
    expect(publicBody.items.filter((i) => i.nombre === 'Casa Cultural Ficticia Santa Elena E2E')).toHaveLength(1);
    expect(publicBody.items.filter((i) => i.nombre === 'Borrador Offline Solo Cita E2E')).toHaveLength(1);
    const publicJsonStr = JSON.stringify(publicBody);
    expect(publicJsonStr).not.toContain('Marta Posada Ficticia');
    expect(publicJsonStr).not.toContain('3001239999');
    expect(publicJsonStr).not.toContain('Observación C privada de promoción');
    expect(publicJsonStr).not.toContain('Hernán Gómez Privado Histórico');

    await page.setViewportSize({ width: 390, height: 844 });
    const backToInv = page.getByRole('button', { name: 'Volver al inventario' });
    if (await backToInv.isVisible().catch(() => false)) {
      await backToInv.click();
    }
    const backToMap = page.getByRole('button', { name: 'Volver al mapa' });
    if (await backToMap.isVisible().catch(() => false)) {
      await backToMap.click();
    }
    await page.locator('button:has-text("Registrar punto"):visible').first().click();
    dialog = page.getByRole('dialog', { name: 'Nueva ficha de inventario' });
    await dialog.getByLabel(/^Ruta \/ subruta/).selectOption('SEC-SOC');
    await dialog.getByLabel(/^Tipo de registro/).selectOption('Prestador');
    await dialog.getByRole('textbox', { name: 'Nombre', exact: true }).fill('Huerta Comunitaria Ficticia Móvil');
    await dialog.getByLabel(/^Comuna o corregimiento/).selectOption('90');
    await dialog.getByLabel(criteriaLabels[0]!).fill('4,5');
    await page.screenshot({ path: testInfo.outputPath('ficha-ac-mobile-390x844.png'), fullPage: false });
    await dialog.getByRole('button', { name: 'Cerrar ficha de inventario' }).click();

    if (ACTOR_SURVEY_CAPTURE) {
      const publicResponse = await request.get(`${API_ORIGIN}/api/v1/establishments`);
      expect(publicResponse.ok()).toBeTruthy();
      expect(await publicResponse.text()).not.toMatch(/QA-001|QA-002|Actor Ficticio QA|encuesta_actor|firma_data_url/);
    }

    // 5. Public viewer checks historical point without sector + keeps private signature hidden from public & recolector
    const recAdminAttempt = await request.get(`${API_ORIGIN}/api/v1/admin/establishments/${historical.id}`, {
      headers: { Authorization: `Bearer ${collectorToken}` },
    });
    expect(recAdminAttempt.status()).toBe(403);

    const pubCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pubPage = await pubCtx.newPage();
    await pubPage.goto('/', { waitUntil: 'domcontentloaded' });
    await pubPage.getByRole('button', { name: /Inventario \(/ }).click();
    const explorer = pubPage.getByRole('region', { name: 'Explorador de inventario territorial' });
    await expect(explorer.getByText('Taller Histórico La Floresta E2E')).toBeVisible({ timeout: 10_000 });
    await expect(explorer.getByText('Sin ruta asignada').first()).toBeVisible();
    await expect(explorer.getByText(historical.codigo)).toBeVisible();
    await explorer.getByRole('button', { name: /Taller Histórico La Floresta E2E/i }).click();
    const maps = pubPage.getByRole('link', { name: 'Ver en Google Maps' });
    await expect(maps).toBeVisible();
    expect(new URL((await maps.getAttribute('href'))!).searchParams.get('query')).toBe('6.2584,-75.5968');
    await pubPage.getByRole('button', { name: 'Volver al inventario' }).click();
    // Filtering by route hides unassigned historical point cleanly
    await pubPage.getByLabel('Sector', { exact: true }).selectOption('DEP');
    await expect(explorer.getByText('Taller Histórico La Floresta E2E')).toHaveCount(0);
    await pubCtx.close();

    // 6. Administrator inspects Ficha A+C observations/contact, historical restricted signature, and authorized export
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => window.localStorage.removeItem('geo_auth_session'));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await loginThroughDialog(page, 'admin.demo@medellin.local', 'AdminGeo2026!');

    await page.getByRole('button', { name: /Administración/i }).click();
    await expect(page.getByText('Casa Cultural Ficticia Santa Elena E2E')).toBeVisible();
    await expect(page.getByText('Taller Histórico La Floresta E2E')).toBeVisible();

    // Inspect new Ficha A+C -> check 4 responsible fields, accessibility combinations, and C observation
    await page.locator('tr', { hasText: 'Casa Cultural Ficticia Santa Elena E2E' }).getByRole('button', { name: /Inspeccionar/i }).click();
    const drawer = page.getByRole('dialog');
    await expect(drawer.getByRole('region', { name: 'Inspección autorizada Ficha A' }).getByText('Marta Posada Ficticia')).toBeVisible();
    await expect(drawer.getByText('Observación C privada de promoción', { exact: true })).toBeVisible();
    await expect(drawer.getByText('Disponible con reserva previa de 48h', { exact: true })).toBeVisible();
    await expect(drawer.getByText('Depende de la actividad', { exact: true })).toBeVisible();
    await expect(drawer.getByText('08:00–12:00, 14:00–18:00', { exact: true })).toHaveCount(5);
    await expect(drawer.getByText('09:00–13:00', { exact: true })).toBeVisible();
    await drawer.getByRole('button', { name: 'Volver al listado' }).click();

    // Inspect historical establishment -> signature PNG loads for admin ONLY + "No capturado" for missing A fields
    await page.locator('tr', { hasText: 'Taller Histórico La Floresta E2E' }).getByRole('button', { name: /Inspeccionar/i }).click();
    await expect(drawer.getByText('No capturado').first()).toBeVisible();
    await drawer.getByRole('tab', { name: 'Evidencias' }).click();
    await expect(drawer.getByText('Firma histórica (restringida)')).toBeVisible();
    await drawer.getByRole('button', { name: 'Ver firma histórica' }).click();
    const sigImg = drawer.getByAltText(/Firma de Hernán Gómez Privado Histórico/i);
    await expect(sigImg).toBeVisible();
    await expect.poll(() => sigImg.evaluate((el) => (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth > 0)).toBe(true);
    await drawer.getByRole('button', { name: 'Volver al listado' }).click();

    // Authorized inventory export includes structured fields & criterion observations while historical export stays intact
    const [invDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Exportar inventario autorizado/i }).click(),
    ]);
    expect(invDownload.suggestedFilename()).toBe('inventario-autorizado-medellin.geojson');

    const adminInvExport = await request.get(`${API_ORIGIN}/api/v1/admin/export/inventory`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(adminInvExport.status()).toBe(200);
    const invText = await adminInvExport.text();
    expect(invText).toContain('Casa Cultural Ficticia Santa Elena E2E');
    expect(invText).toContain('Observación C privada de promoción');

    await context.close();
  });
});
