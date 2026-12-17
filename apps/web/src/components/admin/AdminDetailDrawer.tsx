import { CommittedActorSurveyDisclosure } from '../inventory/CommittedActorSurveyDisclosure';
import { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as Select from '@radix-ui/react-select';
import {
  Check,
  ChevronDown,
  FileCheck2,
  History,
  PowerOff,
  Save,
  Shield,
  X,
} from 'lucide-react';
import { AdminEvidenceGallery } from './AdminEvidenceGallery';
import { apiClient, resolveApiAssetUrl } from '../../services/apiClient';
import {
  COMUNAS_CORREGIMIENTOS,
  getBarriosByComuna,
  getTerritorioByCodigo,
} from '../../data/medellinTerritories';
import {
  INVENTORY_PRIORITIZATION_WEIGHTS,
  INVENTORY_SECTOR_CODES,
  INVENTORY_SECTOR_LABELS,
  type InventoryAccesibilidadBaseEstado,
  type InventoryAccesibilidadDetalle,
  type InventoryAccesibilidadIdiomaEstado,
  type InventoryAcuerdosAutorizacionDetalle,
  type InventoryAutorizacionDetalle,
  type InventoryAutorizacionEstado,
  type InventoryDiaSemana,
  type InventoryDisposicionParticipar,
  type InventoryFormalidadEstado,
  type InventoryGpsCapture,
  type InventoryModalidadAtencion,
  type InventoryOperacionDetalle,
  type InventoryPrioritizationCriterion,
  type InventoryReservaPrevia,
  type InventoryRestriccionesEstado,
  type InventoryRntEstado,
  type InventorySectorCode,
  type InventoryServicioEstado,
  type InventoryServiciosDetalle,
  type InventoryTarifaTipo,
} from '../../types/inventory';
import type { AdminEstablishment, AuditEntry } from '../../types/establishment';
import type {
  InventoryPrioritizationHistory,
  InventoryPrivateFicha,
  InventoryPrivatePhoto,
} from '../../types/sync';
import { computeCriterionSubtotal } from '../../utils/inventoryPrioritization';

const NO_CAPTURADO = 'No capturado';

interface AdminEstablishmentDetail extends AdminEstablishment {
  creado_por?: string | null;
  creado_por_nombre?: string;
  gps?: InventoryGpsCapture | null;
  ficha?: InventoryPrivateFicha | null;
  priorizaciones?: InventoryPrioritizationHistory[] | null;
  fotografias?: InventoryPrivatePhoto[];
}

interface AdminDetailDrawerProps {
  establishmentId: string | null;
  token: string;
  onClose: () => void;
  onUpdated: () => Promise<void>;
}

const CRITERIA_ORDER: readonly InventoryPrioritizationCriterion[] = [
  'pertinencia',
  'accesibilidad',
  'sostenibilidad',
  'calidad_seguridad',
  'logistica',
  'articulacion',
  'promocion',
];

const CRITERION_LABELS: Record<InventoryPrioritizationCriterion, string> = {
  pertinencia: 'Pertinencia',
  accesibilidad: 'Accesibilidad',
  sostenibilidad: 'Sostenibilidad',
  calidad_seguridad: 'Calidad y seguridad',
  logistica: 'Logística',
  articulacion: 'Articulación',
  promocion: 'Promoción',
};

const WEEKDAYS_ORDER: ReadonlyArray<{ key: InventoryDiaSemana; label: string }> = [
  { key: 'lunes', label: 'Lunes' },
  { key: 'martes', label: 'Martes' },
  { key: 'miercoles', label: 'Miércoles' },
  { key: 'jueves', label: 'Jueves' },
  { key: 'viernes', label: 'Viernes' },
  { key: 'sabado', label: 'Sábado' },
  { key: 'domingo', label: 'Domingo' },
];

const SERVICE_FIELDS: ReadonlyArray<{ key: keyof Omit<InventoryServiciosDetalle, 'otros_detalle'>; label: string }> = [
  { key: 'alimentacion', label: 'Alimentación' },
  { key: 'banos', label: 'Baños' },
  { key: 'parqueadero', label: 'Parqueadero' },
  { key: 'guianza', label: 'Guianza' },
  { key: 'transporte', label: 'Transporte' },
  { key: 'otros', label: 'Otros servicios' },
];

const ACCESSIBILITY_FIELDS: ReadonlyArray<{ key: keyof InventoryAccesibilidadDetalle; label: string }> = [
  { key: 'movilidad_reducida', label: 'Movilidad reducida' },
  { key: 'senalizacion', label: 'Señalización' },
  { key: 'material_ingles', label: 'Material en inglés' },
  { key: 'atencion_oral_ingles', label: 'Atención oral en inglés' },
  { key: 'guianza_ingles', label: 'Guianza en inglés' },
];

function isInventorySectorCode(value: unknown): value is InventorySectorCode {
  return typeof value === 'string' && (INVENTORY_SECTOR_CODES as readonly string[]).includes(value);
}

export function AdminDetailDrawer({
  establishmentId,
  token,
  onClose,
  onUpdated,
}: AdminDetailDrawerProps) {
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<AdminEstablishmentDetail | null>(null);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [editNombre, setEditNombre] = useState('');
  const [editResponsable, setEditResponsable] = useState('');
  const [editComuna, setEditComuna] = useState('');
  const [editBarrio, setEditBarrio] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);
  const [visibleSignature, setVisibleSignature] = useState<string | null>(null);

  useEffect(() => {
    setVisibleSignature(null);
    if (!establishmentId) {
      setDetail(null);
      setAudit([]);
      setConfirmDeactivate(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    apiClient
      .fetchAdminDetail(establishmentId, token)
      .then((res) => {
        if (cancelled) return;
        const est: AdminEstablishmentDetail = res.establishment;
        setDetail(est);
        setAudit(res.audit ?? []);
        setEditNombre(est.nombre);
        setEditResponsable(est.ficha?.responsable_nombre || est.responsable || '');
        setEditComuna(est.comuna_codigo);
        setEditBarrio(est.barrio_codigo);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'No se pudo cargar el detalle');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [establishmentId, token]);

  const barrios = editComuna ? getBarriosByComuna(editComuna) : [];
  const territorio = editComuna ? getTerritorioByCodigo(editComuna) : undefined;
  const isCorregimientoSinBarrios = Boolean(
    territorio && territorio.tipo === 'corregimiento' && barrios.length === 0
  );

  const isLegacyRequiredResponsible = Boolean(
    detail && !detail.sector_codigo && detail.responsable?.trim()
  );

  const handleSaveChanges = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    const trimmedResp = editResponsable.trim();
    if (isLegacyRequiredResponsible && trimmedResp.length < 2) {
      setError('Ingresa al menos 2 caracteres para la persona responsable.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const updated = await apiClient.updateAdminEstablishment(
        detail.id,
        {
          nombre: editNombre.trim(),
          ...(trimmedResp ? { responsable: trimmedResp } : {}),
          comuna_codigo: editComuna,
          barrio_codigo: isCorregimientoSinBarrios ? null : editBarrio,
        },
        token
      );
      const updatedDetail: AdminEstablishmentDetail = updated;
      setDetail(updatedDetail);
      setEditResponsable(updatedDetail.ficha?.responsable_nombre || updatedDetail.responsable || '');
      const refreshed = await apiClient.fetchAdminDetail(detail.id, token);
      setAudit(refreshed.audit ?? []);
      await onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error guardando cambios');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEstado = async () => {
    if (!detail) return;
    setSaving(true);
    setError(null);
    try {
      const nextEstado = detail.estado === 'activo' ? 'inactivo' : 'activo';
      const updated = await apiClient.updateAdminEstablishment(
        detail.id,
        { estado: nextEstado },
        token
      );
      setDetail(updated);
      setConfirmDeactivate(false);
      const refreshed = await apiClient.fetchAdminDetail(detail.id, token);
      setAudit(refreshed.audit ?? []);
      await onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error actualizando estado');
    } finally {
      setSaving(false);
    }
  };

  const fotoSrc = resolveApiAssetUrl(detail?.fotografia_url);
  const firmaSrc = resolveApiAssetUrl(detail?.firma_url);

  return (
    <Dialog.Root open={Boolean(establishmentId)} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[1550] bg-ink-primary/40" />
        <Dialog.Content className="fixed inset-y-0 right-0 z-[1570] flex w-full max-w-2xl flex-col border-l border-border-subtle bg-surface shadow-float">
          <div className="h-1 w-full shrink-0 bg-brand-accent" aria-hidden="true" />
          <div
            className="flex items-center justify-between gap-2 border-b border-border-subtle bg-hero-soft px-5 py-4"
            style={{ paddingTop: 'max(16px, var(--safe-top))' }}
          >
            <div>
              <Dialog.Title className="font-display text-xl font-bold tracking-tight text-ink-primary">
                {detail ? `${detail.codigo} · ${detail.nombre}` : 'Detalle administrativo'}
              </Dialog.Title>
              <p className="text-xs text-ink-secondary">
                Evidencias privadas, Ficha A+C, consentimiento histórico, edición y trazabilidad
              </p>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Cerrar panel administrativo"
                className="flex h-10 w-10 items-center justify-center rounded-full text-ink-secondary hover:bg-surface/80 hover:text-accent"
              >
                <X className="h-5 w-5" />
              </button>
            </Dialog.Close>
          </div>

          <div
            className="flex-1 space-y-5 overflow-y-auto p-5"
            style={{ paddingBottom: 'max(20px, var(--safe-bottom))' }}
          >
            {loading && <p className="text-sm text-ink-secondary">Cargando evidencias e historial...</p>}
            {error && (
              <p role="alert" className="rounded-xl bg-status-error-bg p-3 text-xs font-semibold text-status-error">
                {error}
              </p>
            )}

            {detail && (
              <>
                {/* Photos & Restricted Signature */}
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="rounded-xl border border-border-subtle bg-canvas p-2.5">
                    <span className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                      Fotografía del establecimiento
                    </span>
                    {detail.fotografias?.length ? (
                      <AdminEvidenceGallery
                        key={detail.id}
                        establishmentId={detail.id}
                        token={token}
                        photos={detail.fotografias}
                        onPhotosUpdated={isInventorySectorCode(detail.sector_codigo) ? async () => {
                          const changedId = detail.id;
                          const refreshed = await apiClient.fetchAdminDetail(changedId, token);
                          const next: AdminEstablishmentDetail = refreshed.establishment;
                          setDetail((current) => current?.id === changedId ? { ...current, fotografias: next.fotografias } : current);
                          await onUpdated();
                        } : undefined}
                      />
                    ) : null}
                    {fotoSrc ? (
                      <img
                        src={fotoSrc}
                        alt={`Fotografía ${detail.nombre}`}
                        className="mt-2 h-36 w-full rounded-lg object-cover"
                      />
                    ) : !detail.fotografias?.length ? (
                      <div className="flex h-36 items-center justify-center rounded-lg bg-muted text-xs text-ink-muted">
                        Sin fotografía
                      </div>
                    ) : null}
                  </div>

                  <div className="rounded-xl border border-border-subtle bg-canvas p-2.5">
                    <span className="mb-1.5 flex items-center gap-1 text-xs font-semibold text-ink-secondary">
                      <Shield className="h-3.5 w-3.5 text-accent" />
                      Firma histórica (restringida)
                    </span>
                    {firmaSrc && visibleSignature === firmaSrc ? (
                      <img
                        src={firmaSrc}
                        alt={`Firma de ${detail.consentimiento?.nombre_firmante || detail.responsable || detail.nombre}`}
                        className="h-36 w-full rounded-lg border border-border-subtle bg-surface object-contain p-1"
                      />
                    ) : firmaSrc ? (
                      <button type="button" onClick={() => setVisibleSignature(firmaSrc)}
                        className="min-h-11 rounded-lg border border-border-strong bg-surface px-3 text-xs font-semibold text-ink-primary">
                        Ver firma histórica
                      </button>
                    ) : (
                      <div className="flex h-36 items-center justify-center rounded-lg bg-muted text-xs text-ink-muted">
                        Sin firma histórica disponible
                      </div>
                    )}
                  </div>
                </div>

                {detail.id === establishmentId && detail.sector_codigo && (
                  <CommittedActorSurveyDisclosure recordId={detail.id} token={token} />
                )}

                {/* Historical Consent Metadata (preserved verbatim) */}
                {detail.consentimiento && (
                  <div className="space-y-1 rounded-xl border border-border-subtle bg-canvas p-3.5 text-xs">
                    <div className="flex items-center gap-1.5 font-semibold text-ink-primary">
                      <FileCheck2 className="h-4 w-4 text-status-synced" />
                      <span>Consentimiento histórico registrado</span>
                    </div>
                    <p className="text-ink-secondary">
                      Firmante: <strong className="text-ink-primary">{detail.consentimiento.nombre_firmante}</strong> · Versión:{' '}
                      <span className="font-mono text-ink-primary">{detail.consentimiento.version_terminos}</span>
                    </p>
                    <p className="text-ink-secondary">
                      <span className="font-semibold text-ink-primary">
                        Aceptado: {detail.consentimiento.aceptado ? 'Sí' : 'No'}
                      </span>{' '}
                      · Fecha: {formatDateTime(detail.consentimiento.fecha_aceptacion)}
                    </p>
                  </div>
                )}

                {/* Authorized Ficha A+C Inspection */}
                <FichaACInspectionSection detail={detail} />

                {/* Edit Form */}
                <form onSubmit={handleSaveChanges} className="space-y-3.5 rounded-xl border border-border-subtle p-4">
                  <h3 className="text-sm font-semibold text-ink-primary">
                    Editar información del registro
                  </h3>

                  <div>
                    <label htmlFor="admin-edit-nombre" className="mb-1 block text-xs font-semibold text-ink-secondary">
                      Nombre del establecimiento
                    </label>
                    <input
                      id="admin-edit-nombre"
                      type="text"
                      value={editNombre}
                      onChange={(e) => setEditNombre(e.target.value)}
                      required
                      className="min-h-[40px] w-full rounded-lg border border-border-strong bg-surface px-3 text-base md:text-sm"
                    />
                  </div>

                  <div>
                    <label htmlFor="admin-edit-responsable" className="mb-1 block text-xs font-semibold text-ink-secondary">
                      Persona responsable
                    </label>
                    <input
                      id="admin-edit-responsable"
                      type="text"
                      value={editResponsable}
                      onChange={(e) => setEditResponsable(e.target.value)}
                      required={isLegacyRequiredResponsible}
                      className="min-h-[40px] w-full rounded-lg border border-border-strong bg-surface px-3 text-base md:text-sm"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <div className="min-w-0">
                      <label className="mb-1 block text-xs font-semibold text-ink-secondary">
                        Comuna / Corregimiento
                      </label>
                      <Select.Root
                        value={editComuna}
                        onValueChange={(v) => {
                          setEditComuna(v);
                          setEditBarrio(null);
                        }}
                      >
                        <Select.Trigger className="flex min-h-[40px] w-full items-center justify-between gap-2 overflow-hidden rounded-lg border border-border-strong bg-surface px-3 text-left text-sm">
                          <span className="min-w-0 truncate">
                            <Select.Value />
                          </span>
                          <Select.Icon>
                            <ChevronDown className="h-4 w-4 shrink-0 text-ink-secondary" />
                          </Select.Icon>
                        </Select.Trigger>
                        <Select.Portal>
                          <Select.Content
                            position="popper"
                            sideOffset={4}
                            collisionPadding={16}
                            className="z-[2100] flex max-h-[min(15rem,var(--radix-select-content-available-height))] w-[var(--radix-select-trigger-width)] max-w-[calc(100vw-32px)] flex-col overflow-hidden rounded-xl border border-border-subtle bg-surface shadow-float"
                          >
                            <Select.Viewport className="min-h-0 flex-1 overflow-y-auto p-1">
                              {COMUNAS_CORREGIMIENTOS.map((c) => (
                                <Select.Item
                                  key={c.codigo}
                                  value={c.codigo}
                                  className="relative flex cursor-pointer items-center rounded-lg py-1.5 pl-7 pr-3 text-sm data-[highlighted]:bg-accent-soft"
                                >
                                  <span className="absolute left-2">
                                    <Select.ItemIndicator>
                                      <Check className="h-3.5 w-3.5 text-accent" />
                                    </Select.ItemIndicator>
                                  </span>
                                  <Select.ItemText>
                                    {c.codigo} · {c.nombre}
                                  </Select.ItemText>
                                </Select.Item>
                              ))}
                            </Select.Viewport>
                          </Select.Content>
                        </Select.Portal>
                      </Select.Root>
                    </div>

                    <div className="min-w-0">
                      <label className="mb-1 block text-xs font-semibold text-ink-secondary">
                        Barrio
                      </label>
                      <Select.Root
                        value={editBarrio ?? ''}
                        disabled={isCorregimientoSinBarrios}
                        onValueChange={(v) => setEditBarrio(v || null)}
                      >
                        <Select.Trigger className="flex min-h-[40px] w-full items-center justify-between gap-2 overflow-hidden rounded-lg border border-border-strong bg-surface px-3 text-left text-sm disabled:bg-muted">
                          <span className="min-w-0 truncate">
                            <Select.Value
                              placeholder={
                                isCorregimientoSinBarrios
                                  ? 'Sin barrio oficial'
                                  : 'Selecciona barrio...'
                              }
                            />
                          </span>
                          <Select.Icon>
                            <ChevronDown className="h-4 w-4 shrink-0 text-ink-secondary" />
                          </Select.Icon>
                        </Select.Trigger>
                        <Select.Portal>
                          <Select.Content
                            position="popper"
                            sideOffset={4}
                            collisionPadding={16}
                            className="z-[2100] flex max-h-[min(15rem,var(--radix-select-content-available-height))] w-[var(--radix-select-trigger-width)] max-w-[calc(100vw-32px)] flex-col overflow-hidden rounded-xl border border-border-subtle bg-surface shadow-float"
                          >
                            <Select.Viewport className="min-h-0 flex-1 overflow-y-auto p-1">
                              {barrios.map((b) => (
                                <Select.Item
                                  key={b.codigo}
                                  value={b.codigo}
                                  className="relative flex cursor-pointer items-center rounded-lg py-1.5 pl-7 pr-3 text-sm data-[highlighted]:bg-accent-soft"
                                >
                                  <span className="absolute left-2">
                                    <Select.ItemIndicator>
                                      <Check className="h-3.5 w-3.5 text-accent" />
                                    </Select.ItemIndicator>
                                  </span>
                                  <Select.ItemText>{b.nombre}</Select.ItemText>
                                </Select.Item>
                              ))}
                            </Select.Viewport>
                          </Select.Content>
                        </Select.Portal>
                      </Select.Root>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                    {detail.estado === 'activo' ? (
                      confirmDeactivate ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void handleToggleEstado()}
                            className="min-h-[44px] rounded-full bg-status-error px-4 text-xs font-semibold text-white sm:min-h-[38px]"
                          >
                            Confirmar desactivación
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeactivate(false)}
                            className="min-h-[44px] rounded-full border border-border-strong px-3.5 text-xs font-semibold sm:min-h-[38px]"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeactivate(true)}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-status-error/30 bg-status-error-bg px-4 text-xs font-semibold text-status-error sm:min-h-[38px]"
                        >
                          <PowerOff className="h-3.5 w-3.5" />
                          <span>Desactivar</span>
                        </button>
                      )
                    ) : (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleToggleEstado()}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-status-synced/30 bg-status-synced-bg px-4 text-xs font-semibold text-status-synced sm:min-h-[38px]"
                      >
                        Reactivar registro
                      </button>
                    )}

                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-brand-cta px-5 text-sm font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-60"
                    >
                      <Save className="h-4 w-4" />
                      <span>{saving ? 'Guardando...' : 'Guardar cambios'}</span>
                    </button>
                  </div>
                </form>

                {/* Audit Log */}
                <div className="space-y-2">
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink-primary">
                    <History className="h-4 w-4 text-accent" />
                    <span>Historial de auditoría ({audit.length})</span>
                  </h3>
                  <div className="space-y-2">
                    {audit.map((entry) => (
                      <div
                        key={entry.id}
                        className="rounded-xl border border-border-subtle bg-canvas p-3 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-ink-primary">{entry.accion}</span>
                          <span className="font-mono text-ink-muted">
                            {formatDateTime(entry.creado_en)}
                          </span>
                        </div>
                        {entry.usuario_nombre && (
                          <p className="mt-0.5 text-ink-secondary">Por: {entry.usuario_nombre}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function FichaACInspectionSection({ detail }: { detail: AdminEstablishmentDetail }) {
  const ficha = detail.ficha ?? null;
  const sectorText = isInventorySectorCode(detail.sector_codigo)
    ? `${detail.sector_codigo} · ${INVENTORY_SECTOR_LABELS[detail.sector_codigo]}`
    : 'Sin ruta asignada';
  const rutaText = [ficha?.ruta ?? detail.ruta, ficha?.subruta ?? detail.subruta]
    .filter((v) => Boolean(v?.trim()))
    .join(' · ');

  const sortedEvals = sortEvaluationsNewestFirst(detail.priorizaciones ?? []);
  const latestEval = sortedEvals[0] ?? null;
  const historyEvals = sortedEvals.slice(1);

  return (
    <div className="space-y-4">
      {/* Autoría vs Responsable + Identificación */}
      <section aria-label="Inspección autorizada Ficha A" className="space-y-3 rounded-xl border border-border-subtle p-4 text-xs">
        <h3 className="text-sm font-semibold text-ink-primary">Inspección autorizada (Anexo A)</h3>

        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-lg bg-canvas p-3">
            <h4 className="font-semibold text-ink-primary">Autoría original y clasificación</h4>
            <dl className="mt-2 space-y-1">
              <DetailRow label="Autoría de captura" value={textOrFallback(detail.creado_por_nombre)} />
              <DetailRow label="Sector" value={sectorText} />
              <DetailRow label="Ruta / Subruta" value={rutaText || NO_CAPTURADO} />
              <DetailRow label="Tipo" value={textOrFallback(ficha?.tipo ?? detail.tipo)} />
              <DetailRow label="Categoría" value={textOrFallback(ficha?.categoria)} />
              <DetailRow label="Dirección" value={textOrFallback(ficha?.direccion)} />
              <DetailRow label="Vereda / referencia" value={textOrFallback(ficha?.barrio_vereda_texto)} />
              <DetailRow label="Descripción" value={textOrFallback(ficha?.descripcion)} />
            </dl>
          </div>

          <div className="rounded-lg bg-canvas p-3">
            <h4 className="font-semibold text-ink-primary">Responsable del establecimiento</h4>
            <dl className="mt-2 space-y-1">
              <DetailRow
                label="Nombre"
                value={textOrFallback(ficha?.responsable_nombre || detail.responsable)}
              />
              <DetailRow label="Cargo" value={textOrFallback(ficha?.responsable_cargo)} />
              <DetailRow label="Teléfono" value={textOrFallback(ficha?.responsable_telefono)} />
              <DetailRow label="Correo" value={textOrFallback(ficha?.responsable_correo)} />
              <DetailRow label="Contacto privado" value={textOrFallback(ficha?.contacto_privado)} />
              <DetailRow label="Formalidad" value={formatFormalidad(ficha?.formalidad_estado)} />
              <DetailRow label="Estado RNT" value={formatRntEstado(ficha?.rnt_estado)} />
              <DetailRow label="Número RNT" value={textOrFallback(ficha?.rnt)} />
            </dl>
          </div>
        </div>

        {/* Operación */}
        <OperacionInspectionBlock op={ficha?.operacion_detalle ?? null} legacyText={ficha?.operacion} />

        {/* Servicios */}
        <ServiciosInspectionBlock serv={ficha?.servicios_detalle ?? null} legacyText={ficha?.servicios} />

        {/* Accesibilidad */}
        <AccesibilidadInspectionBlock acc={ficha?.accesibilidad_detalle ?? null} legacyText={ficha?.accesibilidad} />

        {/* Seguridad & Sostenibilidad */}
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-lg bg-canvas p-3">
            <h4 className="font-semibold text-ink-primary">Seguridad</h4>
            <p className="mt-1.5 text-ink-secondary">
              {textOrFallback(ficha?.seguridad_detalle?.medidas_seguridad ?? ficha?.seguridad)}
            </p>
          </div>

          <div className="rounded-lg bg-canvas p-3">
            <h4 className="font-semibold text-ink-primary">Sostenibilidad</h4>
            <dl className="mt-1.5 space-y-1">
              <DetailRow
                label="Manejo ambiental y residuos"
                value={textOrFallback(ficha?.sostenibilidad_detalle?.manejo_ambiental_residuos)}
              />
              <DetailRow
                label="Restricciones ambientales / patrimonio"
                value={formatRestrictionsState(ficha?.sostenibilidad_detalle?.restricciones_aplica)}
              />
              <DetailRow
                label="Detalle restricciones"
                value={textOrFallback(ficha?.sostenibilidad_detalle?.restricciones_detalle)}
              />
              {ficha?.sostenibilidad?.trim() && (
                <DetailRow label="Texto legado" value={ficha.sostenibilidad.trim()} />
              )}
            </dl>
          </div>
        </div>

        {/* Acuerdos y autorizaciones */}
        <AcuerdosInspectionBlock acuerdos={ficha?.acuerdos_autorizacion_detalle ?? null} legacyText={ficha?.acuerdos} />
      </section>

      {/* Anexo C - Priorización completa */}
      <section aria-label="Priorización Anexo C" className="space-y-3 rounded-xl border border-border-subtle p-4 text-xs">
        <h3 className="text-sm font-semibold text-ink-primary">Priorización técnica (Anexo C)</h3>
        {latestEval ? (
          <>
            <EvaluationCard title="Evaluación vigente" evaluation={latestEval} />
            {historyEvals.length > 0 && (
              <div className="space-y-2 pt-1">
                <h4 className="font-semibold text-ink-secondary">
                  Historial de evaluaciones anteriores ({historyEvals.length})
                </h4>
                {historyEvals.map((ev, index) => (
                  <EvaluationCard
                    key={ev.id ?? `${ev.creado_en}-${index}`}
                    title={`Evaluación anterior · ${formatDateTime(ev.creado_en)}`}
                    evaluation={ev}
                  />
                ))}
              </div>
            )}
          </>
        ) : (
          <p className="rounded-lg bg-canvas p-3 text-ink-secondary">{NO_CAPTURADO}</p>
        )}
      </section>
    </div>
  );
}

function OperacionInspectionBlock({
  op,
  legacyText,
}: {
  op: InventoryOperacionDetalle | null;
  legacyText?: string | null;
}) {
  return (
    <div className="rounded-lg bg-canvas p-3 space-y-2">
      <h4 className="font-semibold text-ink-primary">Operación</h4>
      {op ? (
        <>
          <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
            <DetailRow label="Modalidad de atención" value={formatModalidad(op.modalidad_atencion)} />
            <DetailRow label="Reserva previa" value={formatReserva(op.reserva_previa)} />
            <DetailRow label="Canal de reserva" value={textOrFallback(op.reserva_canal)} />
            <DetailRow label="Disponibilidad con cita" value={textOrFallback(op.disponibilidad_cita)} />
            <DetailRow label="Capacidad" value={textOrFallback(op.capacidad)} />
            <DetailRow label="Tipo de tarifa" value={formatTarifaTipo(op.tarifa_tipo)} />
            <DetailRow label="Detalle de tarifa" value={textOrFallback(op.tarifa_detalle)} />
            <DetailRow label="Duración del recorrido" value={textOrFallback(op.duracion_recorrido)} />
            <DetailRow label="Observaciones operación" value={textOrFallback(op.observaciones)} />
          </dl>
          <div>
            <span className="font-semibold text-ink-secondary">Turnos (Lunes a Domingo):</span>
            {op.dias && op.dias.length > 0 ? (
              <dl className="mt-1 grid gap-1 sm:grid-cols-2">
                {WEEKDAYS_ORDER.map(({ key, label }) => {
                  const found = op.dias!.find((d) => d.dia === key);
                  const dayText = !found
                    ? NO_CAPTURADO
                    : !found.activo
                      ? 'Cerrado / sin atención'
                      : (found.turnos ?? []).map((t) => `${t.inicio}–${t.fin}`).join(', ') || 'Activo';
                  return <DetailRow key={key} label={label} value={dayText} />;
                })}
              </dl>
            ) : (
              <span className="ml-1 text-ink-primary">{NO_CAPTURADO}</span>
            )}
          </div>
        </>
      ) : (
        <p className="text-ink-secondary">{textOrFallback(legacyText)}</p>
      )}
      {op && legacyText?.trim() && (
        <p className="text-ink-secondary">Texto legado: {legacyText.trim()}</p>
      )}
    </div>
  );
}

function ServiciosInspectionBlock({
  serv,
  legacyText,
}: {
  serv: InventoryServiciosDetalle | null;
  legacyText?: string | null;
}) {
  return (
    <div className="rounded-lg bg-canvas p-3 space-y-2">
      <h4 className="font-semibold text-ink-primary">Servicios</h4>
      {serv ? (
        <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
          {SERVICE_FIELDS.map(({ key, label }) => (
            <DetailRow key={key} label={label} value={formatServiceState(serv[key])} />
          ))}
          <DetailRow label="Detalle otros servicios" value={textOrFallback(serv.otros_detalle)} />
        </dl>
      ) : (
        <p className="text-ink-secondary">{textOrFallback(legacyText)}</p>
      )}
      {serv && legacyText?.trim() && (
        <p className="text-ink-secondary">Texto legado: {legacyText.trim()}</p>
      )}
    </div>
  );
}

function AccesibilidadInspectionBlock({
  acc,
  legacyText,
}: {
  acc: InventoryAccesibilidadDetalle | null;
  legacyText?: string | null;
}) {
  return (
    <div className="rounded-lg bg-canvas p-3 space-y-2">
      <h4 className="font-semibold text-ink-primary">Accesibilidad e idiomas</h4>
      {acc ? (
        <dl className="space-y-1.5">
          {ACCESSIBILITY_FIELDS.map(({ key, label }) => {
            const item = acc[key];
            return (
              <div key={key} className="rounded-md border border-border-subtle bg-surface px-2.5 py-1.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <dt className="font-semibold text-ink-secondary">{label}</dt>
                  <dd className="font-semibold text-ink-primary">{formatAccessibilityState(item?.estado)}</dd>
                </div>
                <p className="mt-0.5 text-[11px] text-ink-secondary">
                  Observación: <span className="text-ink-primary">{textOrFallback(item?.observacion)}</span>
                </p>
              </div>
            );
          })}
        </dl>
      ) : (
        <p className="text-ink-secondary">{textOrFallback(legacyText)}</p>
      )}
      {acc && legacyText?.trim() && (
        <p className="text-ink-secondary">Texto legado: {legacyText.trim()}</p>
      )}
    </div>
  );
}

function AcuerdosInspectionBlock({
  acuerdos,
  legacyText,
}: {
  acuerdos: InventoryAcuerdosAutorizacionDetalle | null;
  legacyText?: string | null;
}) {
  return (
    <div className="rounded-lg bg-canvas p-3 space-y-2.5">
      <h4 className="font-semibold text-ink-primary">Acuerdos y autorizaciones</h4>
      {acuerdos ? (
        <>
          <dl className="space-y-1">
            <DetailRow label="Disposición para participar" value={formatDisposicion(acuerdos.disposicion_participar)} />
            <DetailRow label="Notas de acuerdos" value={textOrFallback(acuerdos.acuerdos_notas ?? legacyText)} />
          </dl>
          <div className="grid gap-2 md:grid-cols-2">
            <AuthorizationCard title="Autorización de datos" auth={acuerdos.autorizacion_datos} />
            <AuthorizationCard title="Autorización de imagen" auth={acuerdos.autorizacion_imagen} />
          </div>
        </>
      ) : (
        <p className="text-ink-secondary">{textOrFallback(legacyText)}</p>
      )}
    </div>
  );
}

function AuthorizationCard({ title, auth }: { title: string; auth?: InventoryAutorizacionDetalle | null }) {
  const estado = auth?.estado;
  return (
    <div className="rounded-md border border-border-subtle bg-surface p-2.5 space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-ink-primary">{title}</span>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${authBadgeClass(estado)}`}>
          {formatAutorizacionEstado(estado)}
        </span>
      </div>
      <dl className="space-y-0.5 text-[11px]">
        <DetailRow label="Alcance" value={textOrFallback(auth?.alcance)} />
        <DetailRow label="Versión" value={textOrFallback(auth?.version)} />
        <DetailRow label="Fecha" value={textOrFallback(auth?.fecha)} />
        <DetailRow label="Referencia evidencia" value={textOrFallback(auth?.evidencia_ref)} />
      </dl>
    </div>
  );
}

function EvaluationCard({ title, evaluation }: { title: string; evaluation: InventoryPrioritizationHistory }) {
  return (
    <div className="rounded-lg bg-canvas p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-ink-primary">{title}</span>
        <span className="rounded-full bg-accent-soft px-2.5 py-0.5 font-semibold text-accent tabular-nums">
          {formatNumber(evaluation.puntaje_total)} / 100 · {classificationLabel(evaluation.clasificacion)}
        </span>
      </div>
      <p className="text-[11px] text-ink-secondary">
        Fórmula: <span className="font-mono text-ink-primary">{evaluation.version_formula}</span> · Fecha:{' '}
        {formatDateTime(evaluation.creado_en)}
      </p>
      <dl className="grid gap-2 sm:grid-cols-2">
        {CRITERIA_ORDER.map((criterion) => {
          const score = evaluation[criterion];
          const weight = INVENTORY_PRIORITIZATION_WEIGHTS[criterion];
          const valid = typeof score === 'number' && Number.isFinite(score);
          const subtotal = valid
            ? score >= 0 && score <= 5
              ? computeCriterionSubtotal(criterion, score)
              : (score * weight) / 5
            : null;
          const obs = evaluation.observaciones?.[criterion];
          return (
            <div key={criterion} className="rounded-md border border-border-subtle bg-surface p-2">
              <div className="flex items-baseline justify-between gap-2">
                <dt className="font-semibold text-ink-secondary">
                  {CRITERION_LABELS[criterion]} ({weight}%)
                </dt>
                <dd className="font-semibold tabular-nums text-ink-primary">
                  {valid && subtotal !== null
                    ? `${formatNumber(score)}/5 · ${formatNumber(subtotal)}/${weight} pts`
                    : NO_CAPTURADO}
                </dd>
              </div>
              <p className="mt-1 text-[11px] text-ink-secondary">
                Obs.: <span className="text-ink-primary">{textOrFallback(obs)}</span>
              </p>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <dt className="text-ink-secondary">{label}</dt>
      <dd className="text-right font-medium text-ink-primary break-words">{value}</dd>
    </div>
  );
}

export function sortEvaluationsNewestFirst(
  evaluations: readonly InventoryPrioritizationHistory[]
): InventoryPrioritizationHistory[] {
  return [...evaluations].sort((a, b) => {
    const aTime = Date.parse(a.creado_en);
    const bTime = Date.parse(b.creado_en);
    if (!Number.isFinite(aTime) && !Number.isFinite(bTime)) return 0;
    if (!Number.isFinite(aTime)) return 1;
    if (!Number.isFinite(bTime)) return -1;
    return bTime - aTime;
  });
}

function textOrFallback(value: string | null | undefined): string {
  const trimmed = value?.trim();
  return trimmed ? trimmed : NO_CAPTURADO;
}

function formatNumber(value: number): string {
  return value.toLocaleString('es-CO', { maximumFractionDigits: 12 });
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return NO_CAPTURADO;
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return NO_CAPTURADO;
  return new Date(parsed).toLocaleString('es-CO');
}

function formatFormalidad(value?: InventoryFormalidadEstado | null | string): string {
  switch (value) {
    case 'formalizado': return 'Formalizado';
    case 'en_proceso': return 'En proceso';
    case 'informal': return 'Informal';
    case 'organizacion_comunitaria': return 'Organización comunitaria';
    case 'no_aplica': return 'No aplica';
    case 'por_verificar': return 'Por verificar';
    default: return NO_CAPTURADO;
  }
}

function formatRntEstado(value?: InventoryRntEstado | null | string): string {
  switch (value) {
    case 'tiene_rnt': return 'Tiene RNT';
    case 'otra_habilitacion': return 'Otra habilitación';
    case 'no_aplica': return 'No aplica';
    case 'por_verificar': return 'Por verificar';
    default: return NO_CAPTURADO;
  }
}

function formatModalidad(value?: InventoryModalidadAtencion | null): string {
  switch (value) {
    case 'horario_fijo': return 'Horario fijo';
    case 'solo_con_cita': return 'Solo con cita';
    case 'por_confirmar': return 'Por confirmar';
    default: return NO_CAPTURADO;
  }
}

function formatReserva(value?: InventoryReservaPrevia | null): string {
  switch (value) {
    case 'si': return 'Sí requiere';
    case 'no': return 'No requiere';
    case 'por_confirmar': return 'Por confirmar';
    default: return NO_CAPTURADO;
  }
}

function formatTarifaTipo(value?: InventoryTarifaTipo | null): string {
  switch (value) {
    case 'gratuito': return 'Gratuito';
    case 'con_costo': return 'Con costo';
    case 'segun_actividad': return 'Depende de la actividad';
    case 'por_confirmar': return 'Por confirmar';
    case 'no_aplica': return 'No aplica';
    default: return NO_CAPTURADO;
  }
}

function formatServiceState(value?: InventoryServicioEstado | null): string {
  switch (value) {
    case 'ofrece': return 'Ofrece';
    case 'no_ofrece': return 'No ofrece';
    case 'sin_verificar': return 'Sin verificar';
    default: return NO_CAPTURADO;
  }
}

function formatAccessibilityState(
  value?: InventoryAccesibilidadBaseEstado | InventoryAccesibilidadIdiomaEstado | null
): string {
  switch (value) {
    case 'si': return 'Sí';
    case 'no': return 'No disponible';
    case 'parcial': return 'Parcial';
    case 'por_verificar': return 'Por verificar';
    case 'bajo_reserva': return 'Bajo reserva';
    default: return NO_CAPTURADO;
  }
}

function formatRestrictionsState(value?: InventoryRestriccionesEstado | null): string {
  switch (value) {
    case 'aplica': return 'Aplica';
    case 'no_aplica': return 'No aplica';
    case 'por_verificar': return 'Por verificar';
    default: return NO_CAPTURADO;
  }
}

function formatDisposicion(value?: InventoryDisposicionParticipar | null): string {
  switch (value) {
    case 'si': return 'Sí';
    case 'no': return 'No participa';
    case 'por_confirmar': return 'Por confirmar';
    default: return NO_CAPTURADO;
  }
}

function formatAutorizacionEstado(value?: InventoryAutorizacionEstado | null): string {
  switch (value) {
    case 'aceptada': return 'Aceptada';
    case 'pendiente': return 'Pendiente';
    case 'no_autorizada': return 'No autorizada';
    case 'no_aplica': return 'No aplica';
    default: return NO_CAPTURADO;
  }
}

function authBadgeClass(value?: InventoryAutorizacionEstado | null): string {
  switch (value) {
    case 'aceptada':
      return 'bg-status-synced-bg text-status-synced';
    case 'pendiente':
      return 'bg-status-pending-bg text-status-pending';
    case 'no_autorizada':
      return 'bg-status-error-bg text-status-error';
    default:
      return 'bg-muted text-ink-secondary';
  }
}

export function classificationLabel(classification: string): string {
  switch (classification) {
    case 'incluida': return 'Incluida';
    case 'complementaria': return 'Complementaria';
    default: return 'Solo inventario';
  }
}
