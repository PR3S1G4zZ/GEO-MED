import { useEffect, useState } from 'react';
import { SavedInventoryPhotos } from '../inventory/SavedInventoryPhotos';
import { CommittedActorSurveyDisclosure } from '../inventory/CommittedActorSurveyDisclosure';
import { apiClient, type CollectorInventoryRow } from '../../services/apiClient';
import type { InventoryPrivateEstablishment } from '../../types/sync';
import { GoogleMapsLink } from '../common/GoogleMapsLink';

interface Props { token: string; onRowsChange: (ids: Set<string>) => void }

export function CollectorRecords({ token, onRowsChange }: Props) {
  const [rows, setRows] = useState<CollectorInventoryRow[]>([]);
  const [offset, setOffset] = useState(0);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<CollectorInventoryRow | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setFailed(false);
    apiClient.fetchCollectorInventory(token, offset, controller.signal).then((page) => {
      if (controller.signal.aborted) return;
      setRows((current) => [
        ...new Map((offset === 0 ? page.items : [...current, ...page.items]).map((row) => [row.id.toLowerCase(), row])).values(),
      ]);
      setNextOffset(page.next_offset);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [token, offset, attempt]);

  useEffect(() => {
    onRowsChange(new Set(rows.map((row) => row.id.toLowerCase())));
    return () => onRowsChange(new Set());
  }, [rows, onRowsChange]);

  return (
    <section aria-label="Mis fichas sincronizadas" className="rounded-xl border border-border-subtle bg-canvas p-3">
      <h3 className="text-sm font-semibold text-ink-primary">Fichas sincronizadas</h3>
      <p className="text-xs text-ink-secondary">Tus fichas guardadas, incluso las que ya no aparecen en el mapa.</p>
      {failed && (
        <div className="py-2 text-xs">
          <p role="alert">No se pudieron consultar tus fichas.</p>
          <button className="min-h-11 text-accent" type="button" onClick={() => setAttempt((n) => n + 1)}>Reintentar</button>
        </div>
      )}
      {loading && <p role="status" className="py-2 text-xs">Cargando tus fichas…</p>}
      {!loading && !failed && rows.length === 0 && <p className="py-2 text-xs text-ink-secondary">Aún no tienes fichas sincronizadas.</p>}
      {selected ? (
        <div className="space-y-2">
          <button type="button" className="min-h-11 text-xs font-semibold text-accent" onClick={() => setSelected(null)}>Volver a tus fichas</button>
          <CollectorRecordDetail key={selected.id} row={selected} token={token} />
        </div>
      ) : (
        <>
          <ul className="divide-y divide-border-subtle">
            {rows.map((row) => (
              <li key={row.id} className="flex items-center justify-between gap-2 py-2">
                <div className="min-w-0 break-words">
                  <p className="text-sm font-semibold">{row.nombre}</p>
                  <p className="text-xs text-ink-secondary">
                    {row.codigo} · {row.estado === 'inactivo' ? 'Inactiva · no visible en el mapa' : 'Activa'}
                  </p>
                </div>
                <button type="button" aria-label={`Ver ficha ${row.nombre}`} className="min-h-11 shrink-0 px-2 text-xs font-semibold text-accent" onClick={() => setSelected(row)}>Ver ficha</button>
              </li>
            ))}
          </ul>
          {nextOffset !== null && !failed && (
            <button type="button" disabled={loading} className="min-h-11 text-sm font-semibold text-accent" onClick={() => setOffset(nextOffset)}>Cargar más fichas</button>
          )}
        </>
      )}
    </section>
  );
}

function CollectorRecordDetail({ row, token }: { row: CollectorInventoryRow; token: string }) {
  const [detail, setDetail] = useState<InventoryPrivateEstablishment | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!row.sector_codigo) return;
    const controller = new AbortController();
    apiClient.fetchInventoryDetail(row.id, token, controller.signal).then((result) => {
      if (!controller.signal.aborted) setDetail(result.establishment);
    }).catch(() => {
      if (!controller.signal.aborted) setError(true);
    });
    return () => controller.abort();
  }, [row.id, row.sector_codigo, token]);
  return (
    <div className="space-y-2 border-t border-border-subtle pt-2">
      <h4 className="break-words text-sm font-semibold">{row.nombre}</h4>
      <p className="text-xs text-ink-secondary">{row.codigo} · {row.estado === 'inactivo' ? 'Inactiva' : 'Activa'} · Solo lectura</p>
      {!row.sector_codigo ? (
        <p className="text-xs text-ink-secondary">Registro anterior a la ficha de inventario actual.</p>
      ) : (
        <>
          {error && <p role="alert" className="text-xs">No se pudo consultar el detalle de la ficha.</p>}
          {!detail && !error && <p role="status" className="text-xs">Cargando ficha…</p>}
          {detail && (
            <div className="space-y-2">
              <SavedInventoryPhotos recordId={row.id} token={token} photos={detail.fotografias} />
              <p className="text-xs text-ink-secondary">{[detail.comuna_nombre, detail.barrio_nombre, detail.ruta, detail.subruta].filter(Boolean).join(' · ')}</p>
              {detail.ficha?.descripcion && <p className="break-words text-xs">{detail.ficha.descripcion}</p>}
              <GoogleMapsLink latitude={detail.latitud} longitude={detail.longitud} />
            </div>
          )}
          <CommittedActorSurveyDisclosure recordId={row.id} token={token} />
        </>
      )}
    </div>
  );
}
