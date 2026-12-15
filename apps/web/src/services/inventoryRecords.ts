import { localDb, type GeoLocalDatabase } from '../db/localDb';
import type {
  InventoryExplorerPhoto,
  InventoryExplorerRecord,
  InventorySectorCode,
} from '../types/inventory';

/** Reads inventory rows and projects only fields safe for the local field explorer. */
export async function loadLocalInventoryExplorerRecords(
  db: GeoLocalDatabase = localDb
): Promise<InventoryExplorerRecord[]> {
  const rows = await db.establishments.toArray();
  const records: InventoryExplorerRecord[] = [];

  for (const row of rows) {
    if (!row.es_inventario && !row.sector_codigo) continue;
    const localPhotoRows = await db.fileBlobs
      .where('establecimiento_id')
      .equals(row.id)
      .filter((file) => file.tipo === 'fotografia' || file.tipo === 'fotografia_galeria')
      .toArray();
    const fotografias: InventoryExplorerPhoto[] = localPhotoRows
      .filter((file) => Boolean(file.foto_id) && typeof file.orden === 'number')
      .sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0))
      .map((file) => ({
        id: file.foto_id!,
        orden: file.orden!,
        sha256: file.sha256,
        mime_type: file.mime_type,
        size: file.size,
        blob: file.blob,
      }));

    records.push({
      id: row.id,
      codigo: row.codigo,
      sync_state: row.sync_state,
      ...(row.es_inventario ? { es_inventario: true } : {}),
      sector_codigo: (row.sector_codigo ?? '') as InventorySectorCode,
      tipo: row.tipo ?? null,
      nombre: row.nombre,
      ruta: row.ruta ?? null,
      subruta: row.subruta ?? null,
      categoria: row.categoria ?? null,
      direccion: row.direccion ?? null,
      descripcion: row.descripcion ?? null,
      comuna_codigo: row.comuna_codigo,
      comuna_nombre: row.comuna_nombre,
      barrio_codigo: row.barrio_codigo,
      barrio_nombre: row.barrio_nombre,
      barrio_vereda_texto: row.barrio_vereda_texto ?? null,
      gps: row.gps ?? null,
      fecha_captura: row.fecha_captura,
      priorizacion: row.priorizacion ?? null,
      priorizacion_resultado: row.priorizacion_resultado ?? null,
      operacion: row.operacion ?? null,
      operacion_detalle: row.operacion_detalle ?? null,
      servicios: row.servicios ?? null,
      servicios_detalle: row.servicios_detalle ?? null,
      accesibilidad: row.accesibilidad ?? null,
      accesibilidad_detalle: row.accesibilidad_detalle ?? null,
      seguridad: row.seguridad ?? null,
      seguridad_detalle: row.seguridad_detalle ?? null,
      sostenibilidad: row.sostenibilidad ?? null,
      sostenibilidad_detalle: row.sostenibilidad_detalle ?? null,
      fotografias,
    });
  }

  return records;
}
