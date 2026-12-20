import type { InventoryViewerItem } from '../components/inventory/InventoryExplorer';
import type { InventoryPrivateEstablishment } from '../types/sync';
import { selectLatestInventoryPrioritizationEvaluation } from '../utils/inventoryPrioritization';

/** Completa la ficha rápida con lo que el servidor guarda de forma privada (dueño o administrador). */
export function mergePrivateInventoryDetail(
  record: InventoryViewerItem,
  establishment: InventoryPrivateEstablishment
): InventoryViewerItem {
  const ficha = establishment.ficha;
  const merged: InventoryViewerItem = { ...record };

  if (establishment.priorizaciones?.length) {
    const latest = selectLatestInventoryPrioritizationEvaluation(establishment.priorizaciones);
    merged.priorizacion = {
      pertinencia: latest.pertinencia,
      accesibilidad: latest.accesibilidad,
      sostenibilidad: latest.sostenibilidad,
      calidad_seguridad: latest.calidad_seguridad,
      logistica: latest.logistica,
      articulacion: latest.articulacion,
      promocion: latest.promocion,
    };
    merged.priorizacion_resultado = {
      version_formula: latest.version_formula,
      puntaje_total: latest.puntaje_total,
      clasificacion: latest.clasificacion,
    };
  }

  if (ficha) {
    merged.descripcion = ficha.descripcion ?? record.descripcion ?? null;
    merged.categoria = ficha.categoria ?? record.categoria ?? null;
    merged.direccion_autorizada = ficha.direccion ?? record.direccion_autorizada ?? null;
    merged.operacion = ficha.operacion ?? record.operacion ?? null;
    merged.operacion_detalle = ficha.operacion_detalle ?? record.operacion_detalle ?? null;
    merged.servicios = ficha.servicios ?? record.servicios ?? null;
    merged.servicios_detalle = ficha.servicios_detalle ?? record.servicios_detalle ?? null;
    merged.accesibilidad = ficha.accesibilidad ?? record.accesibilidad ?? null;
    merged.accesibilidad_detalle = ficha.accesibilidad_detalle ?? record.accesibilidad_detalle ?? null;
    merged.seguridad = ficha.seguridad ?? record.seguridad ?? null;
    merged.seguridad_detalle = ficha.seguridad_detalle ?? record.seguridad_detalle ?? null;
    merged.sostenibilidad = ficha.sostenibilidad ?? record.sostenibilidad ?? null;
    merged.sostenibilidad_detalle = ficha.sostenibilidad_detalle ?? record.sostenibilidad_detalle ?? null;
  }
  return merged;
}
