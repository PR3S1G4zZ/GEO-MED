import { collectorAccounts, type CollectorAccount } from '../../services/collectorAccounts';
import { ClosingSignatureEvidence } from './ClosingSignatureEvidence';
import { CommittedActorSurveyDisclosure } from '../inventory/CommittedActorSurveyDisclosure';
import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as Select from '@radix-ui/react-select';
import * as Tabs from '@radix-ui/react-tabs';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  FileCheck2,
  History,
  ImageIcon,
  Save,
  Shield,
} from 'lucide-react';
import { AdminEvidenceGallery, usePrivateInventoryPhoto } from './AdminEvidenceGallery';
import { AdminPrioritizationEditor } from './AdminPrioritizationEditor';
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
import type { AdminEstablishment, AuditEntry, EstablishmentEstado } from '../../types/establishment';
import type {
  InventoryPrioritizationHistory,
  InventoryPrivateFicha,
  InventoryPrivatePhoto,
  InventoryUpdatePayload,
} from '../../types/sync';
import { computeCriterionSubtotal } from '../../utils/inventoryPrioritization';

const NO_CAPTURADO = 'No capturado';
const DATA_FIELDS = [
  ['categoria', 'Categoría', 255],
  ['direccion', 'Dirección o referencia', 512],
  ['descripcion', 'Descripción del establecimiento', 4000],
] as const;
const dataFieldsFrom = (detail: AdminEstablishmentDetail) => ({
  categoria: detail.ficha?.categoria ?? '',
  direccion: detail.ficha?.direccion ?? '',
  descripcion: detail.ficha?.descripcion ?? '',
});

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
  onViewCollector?: (id: string) => void;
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
  onViewCollector,
}: AdminDetailDrawerProps) {
  const [loading, setLoading] = useState(false);
  const [loadedDetail, setDetail] = useState<{ token: string; record: AdminEstablishmentDetail } | null>(null);
  const detail = loadedDetail?.record.id === establishmentId && loadedDetail.token === token ? loadedDetail.record : null;
  const [activeTab, setActiveTab] = useState('datos');
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const movingToCollector = useRef(false);
  const subjectRef = useRef({ establishmentId, token });
  subjectRef.current = { establishmentId, token };
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [editNombre, setEditNombre] = useState('');
  const [editFields, setEditFields] = useState({ categoria: '', direccion: '', descripcion: '' });
  const [saveNotice, setSaveNotice] = useState('');
  const [editResponsable, setEditResponsable] = useState('');
  const [editComuna, setEditComuna] = useState('');
  const [editBarrio, setEditBarrio] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmState, setConfirmState] = useState<EstablishmentEstado | null>(null);
  const [visibleSignature, setVisibleSignature] = useState<string | null>(null);

  useEffect(() => {
    setVisibleSignature(null);
    setActiveTab('datos');
    setAudit([]);
    setDetail(null);
    setSaving(false);
    setSaveNotice('');
    setConfirmState(null);
    if (!establishmentId) {
      setLoading(false);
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
        setDetail({ token, record: est });
        setAudit(res.audit ?? []);
        setEditNombre(est.nombre);
        setEditFields(dataFieldsFrom(est));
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
    setSaveNotice('');
    try {
      const nextBarrio = isCorregimientoSinBarrios ? null : editBarrio;
      const modern = isInventorySectorCode(detail.sector_codigo);
      if (modern) {
        const patch: InventoryUpdatePayload = {};
        const initial = dataFieldsFrom(detail);
        for (const [key] of DATA_FIELDS) {
          if (editFields[key].trim() !== initial[key]) patch[key] = editFields[key].trim();
        }
        if (editNombre.trim() !== detail.nombre) patch.nombre = editNombre.trim();
        if (trimmedResp !== (detail.ficha?.responsable_nombre || detail.responsable || '')) {
          patch.responsable_nombre = trimmedResp;
        }
        if (editComuna !== detail.comuna_codigo) patch.comuna_codigo = editComuna;
        if (nextBarrio !== detail.barrio_codigo || patch.comuna_codigo) patch.barrio_codigo = nextBarrio ?? '';
        if (Object.keys(patch).length === 0) {
          setSaveNotice('No hay cambios por guardar.');
          return;
        }
        await apiClient.updateInventory(detail.id, patch, token);
      } else {
        await apiClient.updateAdminEstablishment(detail.id, {
          nombre: editNombre.trim(),
          ...(trimmedResp ? { responsable: trimmedResp } : {}),
          comuna_codigo: editComuna,
          barrio_codigo: nextBarrio,
        }, token);
      }
      const refreshed = await apiClient.fetchAdminDetail(detail.id, token);
      if (subjectRef.current.establishmentId !== detail.id || subjectRef.current.token !== token) return;
      const updatedDetail: AdminEstablishmentDetail = refreshed.establishment;
      setDetail({ token, record: updatedDetail });
      setAudit(refreshed.audit ?? []);
      setEditNombre(updatedDetail.nombre);
      setEditFields(dataFieldsFrom(updatedDetail));
      setEditResponsable(updatedDetail.ficha?.responsable_nombre || updatedDetail.responsable || '');
      setEditComuna(updatedDetail.comuna_codigo);
      setEditBarrio(updatedDetail.barrio_codigo);
      setSaveNotice('Cambios guardados.');
      await onUpdated();
    } catch (err) {
      if (subjectRef.current.establishmentId === detail.id && subjectRef.current.token === token) setError(err instanceof Error ? err.message : 'Error guardando cambios');
    } finally {
      if (subjectRef.current.establishmentId === detail.id && subjectRef.current.token === token) setSaving(false);
    }
  };

  const handlePrioritizationSaved = async () => {
    if (!detail) return;
    const id = detail.id;
    const refreshed = await apiClient.fetchAdminDetail(id, token);
    if (subjectRef.current.establishmentId !== id || subjectRef.current.token !== token) return;
    setDetail({ token, record: refreshed.establishment });
    setAudit(refreshed.audit ?? []);
    await onUpdated();
  };

  const handleVisibilityChange = async () => {
    if (!detail || !confirmState || saving) return;
    const id = detail.id;
    setSaving(true);
    setError(null);
    try {
      const updated = await apiClient.updateAdminEstablishment(id, { estado: confirmState }, token);
      if (subjectRef.current.establishmentId !== id || subjectRef.current.token !== token) return;
      setDetail({ token, record: { ...detail, ...updated } });
      setConfirmState(null);
      const refreshed = await apiClient.fetchAdminDetail(id, token);
      if (subjectRef.current.establishmentId === id && subjectRef.current.token === token) setAudit(refreshed.audit ?? []);
      await onUpdated();
    } catch (err) {
      if (subjectRef.current.establishmentId === id && subjectRef.current.token === token) setError(err instanceof Error ? err.message : 'No se pudo actualizar la visibilidad.');
    } finally {
      if (subjectRef.current.establishmentId === id && subjectRef.current.token === token) setSaving(false);
    }
  };

  const fotoSrc = resolveApiAssetUrl(detail?.fotografia_url);
  const firmaSrc = resolveApiAssetUrl(detail?.firma_url);
  const coverId = detail?.fotografias?.reduce<InventoryPrivatePhoto | undefined>(
    (first, photo) => !first || photo.orden < first.orden ? photo : first, undefined,
  )?.id;
  const coverState = usePrivateInventoryPhoto(detail?.id, coverId, token);
  const coverSrc = coverId ? (coverState.status === 'ready' ? coverState.src : null) : fotoSrc;
  const panelClass = "geo-section-enter min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 pt-4 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sm:px-6";
  const tabClass = "min-h-11 rounded-t-md border-b-2 border-transparent px-2 text-center text-sm font-semibold text-ink-secondary transition-colors data-[state=active]:border-accent data-[state=active]:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sm:px-4";
  const bottomPadding = { paddingBottom: 'max(16px, var(--safe-bottom))' };

  return (
    <Dialog.Root open={Boolean(establishmentId)} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="geo-overlay-enter fixed inset-0 z-[1550] bg-ink-primary/45 backdrop-blur-[2px]" />
        <Dialog.Content
          onOpenAutoFocus={() => {
            if (document.activeElement instanceof HTMLElement) returnFocusRef.current = document.activeElement;
          }}
          onCloseAutoFocus={(event) => {
            if (movingToCollector.current) {
              movingToCollector.current = false;
              event.preventDefault();
              return;
            }
            const trigger = returnFocusRef.current;
            if (trigger?.isConnected) {
              event.preventDefault();
              trigger.focus({ preventScroll: true });
            }
          }}
          className="geo-dialog-enter fixed inset-0 z-[1570] flex h-[100dvh] w-full flex-col overflow-hidden bg-surface shadow-panel-lift md:m-auto md:h-[min(90dvh,900px)] md:w-[calc(100%_-_3rem)] md:max-w-6xl md:rounded-2xl"
        >
          <header className="shrink-0 border-b border-border-subtle bg-surface px-4 pb-3 sm:flex sm:items-center sm:justify-between sm:gap-5 sm:px-6 sm:pb-4"
            style={{ paddingTop: 'max(8px, var(--safe-top))' }}>
            <Dialog.Close asChild>
              <button type="button" className="mb-1 inline-flex min-h-11 items-center gap-2 rounded-lg px-1 text-sm font-semibold text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent sm:order-last sm:mb-0 sm:shrink-0 sm:px-2">
                <ArrowLeft aria-hidden="true" className="h-4 w-4" />
                Volver al listado
              </button>
            </Dialog.Close>
            <div className="flex min-w-0 items-center gap-3 sm:pt-1">
              {detail && (
                coverSrc ? (
                  <img src={coverSrc} alt={coverId ? 'Portada del establecimiento' : `Fotografía ${detail.nombre}`}
                    className="h-14 w-14 shrink-0 rounded-lg bg-muted object-cover sm:h-16 sm:w-16" />
                ) : (
                  <div className="grid h-14 w-14 shrink-0 place-items-center rounded-lg bg-muted text-ink-muted sm:h-16 sm:w-16">
                    <ImageIcon aria-hidden="true" className="h-6 w-6" />
                  </div>
                )
              )}
              <div className="min-w-0">
                <Dialog.Title className="break-words font-display text-lg font-bold leading-tight tracking-tight text-ink-primary sm:text-2xl">
                  {detail?.nombre ?? 'Detalle administrativo'}
                </Dialog.Title>
                {detail && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink-secondary">
                    <span className="font-mono">{detail.codigo}</span>
                    <span className={`rounded-full px-2 py-0.5 font-semibold ${detail.estado === 'activo' ? 'bg-status-synced-bg text-status-synced' : 'bg-muted text-ink-secondary'}`}>
                      {detail.estado === 'activo' ? 'Activo' : 'Inactivo'}
                    </span>
                  </div>
                )}
              </div>
            </div>
            <Dialog.Description className="sr-only">Consulta los datos, las evidencias y el historial de la ficha.</Dialog.Description>
          </header>

          {loading && <p role="status" className="px-4 py-3 text-sm text-ink-secondary sm:px-6">Cargando ficha…</p>}
          {error && (
            <p role="alert" className="mx-4 mt-2 rounded-xl bg-status-error-bg p-3 text-xs font-semibold text-status-error sm:mx-6">
              {error}
            </p>
          )}

          {detail && (
            <Tabs.Root className="flex min-h-0 flex-1 flex-col" value={activeTab} onValueChange={(value) => {
              setActiveTab(value);
              if (value !== 'evidencias') setVisibleSignature(null);
            }}>
              <Tabs.List aria-label="Secciones del detalle" className="grid shrink-0 grid-cols-3 gap-1 border-b border-border-subtle bg-canvas/50 px-4 sm:flex sm:gap-3 sm:px-6">
                <Tabs.Trigger value="datos" className={tabClass}>Datos</Tabs.Trigger>
                <Tabs.Trigger value="evidencias" className={tabClass}>Evidencias</Tabs.Trigger>
                <Tabs.Trigger value="historial" className={tabClass}>Historial</Tabs.Trigger>
              </Tabs.List>
              <Tabs.Content value="datos" className={panelClass} style={bottomPadding}>
                <FichaACInspectionSection detail={detail} token={token} onPrioritizationSaved={handlePrioritizationSaved} onViewCollector={onViewCollector && ((id) => {
                  movingToCollector.current = true;
                  onViewCollector(id);
                })} />
                <details className="rounded-xl border border-border-subtle">
                  <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-ink-primary">Editar información del registro</summary>
                  <form onSubmit={handleSaveChanges} className="space-y-3.5 border-t border-border-subtle p-4">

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

                  {isInventorySectorCode(detail.sector_codigo) && (
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      {DATA_FIELDS.map(([key, label, maxLength]) => {
                        const field = {
                          id: `admin-edit-${key}`, value: editFields[key], maxLength,
                          onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
                            const value = e.target.value;
                            setEditFields((fields) => ({ ...fields, [key]: value }));
                            setSaveNotice('');
                          },
                          className: 'min-h-11 w-full rounded-lg border border-border-strong bg-surface px-3 text-base md:text-sm',
                        };
                        return <div key={key} className={key === 'descripcion' ? 'md:col-span-2' : ''}>
                          <label htmlFor={field.id} className="mb-1 block text-xs font-semibold text-ink-secondary">{label}</label>
                          {key === 'descripcion' ? <textarea {...field} rows={3} /> : <input {...field} type="text" />}
                        </div>;
                      })}
                    </div>
                  )}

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

                  <div className="flex flex-wrap justify-end gap-2 pt-2">
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-brand-cta px-5 text-sm font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-60"
                    >
                      <Save className="h-4 w-4" />
                      <span>{saving ? 'Guardando...' : 'Guardar cambios'}</span>
                    </button>
                  </div>
                  {saveNotice && <p role="status" className="text-xs text-ink-secondary">{saveNotice}</p>}
                  </form>
                </details>

                <details className="rounded-xl border border-border-subtle" onToggle={(event) => {
                  if (!event.currentTarget.open) setConfirmState(null);
                }}>
                  <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-ink-primary">Visibilidad en el mapa</summary>
                  <div className="space-y-3 border-t border-border-subtle px-4 py-3">
                    <p className="text-sm text-ink-secondary">{detail.estado === 'activo'
                      ? 'Esta ficha aparece en el mapa cuando coincide con los filtros.'
                      : 'Esta ficha no aparece en el mapa. Sus datos y evidencias se conservan.'}</p>
                    {confirmState ? (
                      <div className="flex flex-wrap gap-2">
                        <button type="button" disabled={saving} onClick={() => void handleVisibilityChange()}
                          className={`min-h-11 rounded-lg border px-3 text-sm font-semibold disabled:opacity-60 ${confirmState === 'inactivo' ? 'border-status-error/40 text-status-error' : 'border-border-strong text-accent'}`}>
                          {confirmState === 'inactivo' ? 'Confirmar desactivación' : 'Confirmar reactivación'}
                        </button>
                        <button type="button" disabled={saving} onClick={() => setConfirmState(null)}
                          className="min-h-11 rounded-lg border border-border-strong px-3 text-sm font-semibold disabled:opacity-60">Cancelar</button>
                      </div>
                    ) : (
                      <button type="button" disabled={saving}
                        onClick={() => setConfirmState(detail.estado === 'activo' ? 'inactivo' : 'activo')}
                        className="min-h-11 rounded-lg border border-border-strong px-3 text-sm font-semibold text-ink-secondary disabled:opacity-60">
                        {detail.estado === 'activo' ? 'Desactivar registro' : 'Reactivar registro'}
                      </button>
                    )}
                  </div>
                </details>
              </Tabs.Content>
              <Tabs.Content value="evidencias" className={panelClass} style={bottomPadding}>
                {detail.id === establishmentId && detail.sector_codigo && (
                  <>
                    <ClosingSignatureEvidence recordId={detail.id} token={token} />
                    <CommittedActorSurveyDisclosure recordId={detail.id} token={token} showSignatureFirst />
                  </>
                )}

                {/* Photos & Restricted Signature */}
                <div className="space-y-3">
                  <div className="rounded-xl border border-border-subtle bg-surface p-3.5 sm:p-4">
                    <h3 className="mb-2 text-base font-semibold text-ink-primary">Fotos del establecimiento</h3>
                    {detail.fotografias?.length ? (
                      <AdminEvidenceGallery
                        coverState={coverState}
                        key={detail.id}
                        establishmentId={detail.id}
                        token={token}
                        photos={detail.fotografias}
                        onPhotosUpdated={isInventorySectorCode(detail.sector_codigo) ? async () => {
                          const changedId = detail.id;
                          const refreshed = await apiClient.fetchAdminDetail(changedId, token);
                          const next: AdminEstablishmentDetail = refreshed.establishment;
                          if (subjectRef.current.establishmentId === changedId && subjectRef.current.token === token) {
                            setDetail((current) => current?.record.id === changedId && current.token === token
                              ? { token, record: { ...current.record, fotografias: next.fotografias } }
                              : current);
                            setAudit(refreshed.audit ?? []);
                          }
                          await onUpdated();
                        } : undefined}
                      />
                    ) : null}
                    {fotoSrc && !detail.fotografias?.length ? (
                      <img
                        src={fotoSrc}
                        alt={`Fotografía ${detail.nombre}`}
                        className="mt-2 aspect-[4/3] w-full rounded-lg bg-muted object-cover"
                      />
                    ) : !detail.fotografias?.length ? (
                      <p className="rounded-lg bg-muted px-3 py-2 text-sm text-ink-secondary">Sin fotografía registrada.</p>
                    ) : null}
                  </div>

                  {firmaSrc && <div className="rounded-xl border border-border-subtle bg-canvas p-2.5">
                    <span className="mb-1.5 flex items-center gap-1 text-xs font-semibold text-ink-secondary">
                      <Shield className="h-3.5 w-3.5 text-accent" />
                      Firma histórica (restringida)
                    </span>
                    {visibleSignature === firmaSrc ? (
                      <img
                        src={firmaSrc}
                        alt={`Firma de ${detail.consentimiento?.nombre_firmante || detail.responsable || detail.nombre}`}
                        className="h-36 w-full rounded-lg border border-border-subtle bg-surface object-contain p-1"
                      />
                    ) : (
                      <button type="button" onClick={() => setVisibleSignature(firmaSrc)}
                        className="min-h-11 rounded-lg border border-border-strong bg-surface px-3 text-xs font-semibold text-ink-primary">
                        Ver firma histórica
                      </button>
                    )}
                  </div>}
                </div>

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

              </Tabs.Content>
              <Tabs.Content value="historial" className={panelClass} style={bottomPadding}>
                {/* Audit Log */}
                <div className="space-y-2">
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink-primary">
                    <History className="h-4 w-4 text-accent" />
                    <span>Historial de auditoría ({audit.length})</span>
                  </h3>
                  {audit.length === 0 && <p className="rounded-lg bg-canvas p-3 text-sm text-ink-secondary">Aún no hay movimientos registrados.</p>}
                  <div className="space-y-2">
                    {audit.map((entry) => (
                      <div
                        key={entry.id}
                        className="rounded-xl border border-border-subtle bg-canvas p-3 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-ink-primary">{auditActionLabel(entry.accion)}</span>
                          <span className="tabular-nums text-ink-muted">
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
                <PreviousEvaluations detail={detail} />
              </Tabs.Content>
            </Tabs.Root>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function hasCapturedDetail(value: unknown): boolean {
  if (typeof value === 'string') return value.trim().length > 0;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value === 'boolean') return true;
  if (value && typeof value === 'object') return Object.values(value).some(hasCapturedDetail);
  return false;
}

function CaptureAuthor({ detail, token, onViewCollector }: {
  detail: AdminEstablishmentDetail;
  token: string;
  onViewCollector?: (id: string) => void;
}) {
  const id = detail.creado_por;
  const canLink = Boolean(id && token && onViewCollector);
  const [lookup, setLookup] = useState<{ token: string; account: CollectorAccount } | null>(null);
  const account = lookup?.account.id === id && lookup?.token === token ? lookup.account : null;

  useEffect(() => {
    if (!canLink || !id) return;
    const controller = new AbortController();
    void collectorAccounts.find(token, id, controller.signal).then((result) => {
      if (!controller.signal.aborted) setLookup(result ? { token, account: result } : null);
    }).catch(() => {
      if (!controller.signal.aborted) setLookup(null);
    });
    return () => controller.abort();
  }, [canLink, id, token]);

  const name = textOrFallback(detail.creado_por_nombre || account?.nombre);
  if (!canLink || !account || !onViewCollector) {
    return <DetailRow label="Autoría de captura" value={name} showMissing />;
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-2">
      <dt className="text-ink-secondary">Autoría de captura</dt>
      <dd className="text-right">
        <button type="button" onClick={() => onViewCollector(account.id)} aria-label={`Ver cuenta de ${name}`}
          className="min-h-11 max-w-full break-words rounded px-1 text-left font-semibold text-accent underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
          {name}
        </button>
      </dd>
    </div>
  );
}

function FichaACInspectionSection({ detail, token, onViewCollector, onPrioritizationSaved }: {
  detail: AdminEstablishmentDetail;
  token: string;
  onViewCollector?: (id: string) => void;
  onPrioritizationSaved: () => Promise<void>;
}) {
  const ficha = detail.ficha ?? null;
  const sectorText = isInventorySectorCode(detail.sector_codigo)
    ? `${detail.sector_codigo} · ${INVENTORY_SECTOR_LABELS[detail.sector_codigo]}`
    : 'Sin ruta asignada';
  const rutaText = [ficha?.ruta ?? detail.ruta, ficha?.subruta ?? detail.subruta]
    .filter((v) => Boolean(v?.trim()))
    .join(' · ');

  const safety = ficha?.seguridad_detalle?.medidas_seguridad || ficha?.seguridad;
  const hasSustainability = hasCapturedDetail(ficha?.sostenibilidad_detalle) || hasCapturedDetail(ficha?.sostenibilidad);
  const sortedEvals = sortEvaluationsNewestFirst(detail.priorizaciones ?? []);
  const latestEval = sortedEvals[0] ?? null;

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      {/* Autoría vs Responsable + Identificación */}
      <section aria-label="Inspección autorizada Ficha A" className="min-w-0 space-y-4 rounded-xl border border-border-subtle bg-surface px-4 py-3.5 text-sm shadow-panel">
        <h3 className="text-base font-semibold text-ink-primary">Datos del establecimiento</h3>

        <div className="grid gap-4 border-t border-border-subtle pt-3 sm:grid-cols-2">
          <div className="min-w-0">
            <h4 className="text-xs font-semibold text-ink-primary">Autoría original y clasificación</h4>
            <dl className="mt-2 space-y-1">
              <CaptureAuthor key={detail.creado_por ?? detail.id} detail={detail} token={token} onViewCollector={onViewCollector} />
              <DetailRow label="Sector" value={sectorText} />
              <DetailRow label="Ruta / Subruta" value={rutaText || NO_CAPTURADO} />
              <DetailRow label="Tipo" value={textOrFallback(ficha?.tipo ?? detail.tipo)} />
              <DetailRow label="Categoría" value={textOrFallback(ficha?.categoria)} />
              <DetailRow label="Dirección" value={textOrFallback(ficha?.direccion)} />
              <DetailRow label="Vereda / referencia" value={textOrFallback(ficha?.barrio_vereda_texto)} />
              <DetailRow label="Descripción" value={textOrFallback(ficha?.descripcion)} />
            </dl>
          </div>

          <div className="min-w-0 border-t border-border-subtle pt-3 sm:border-t-0 sm:pt-0">
            <h4 className="text-xs font-semibold text-ink-primary">Responsable del establecimiento</h4>
            <dl className="mt-2 space-y-1">
              <DetailRow
                label="Nombre"
                value={textOrFallback(ficha?.responsable_nombre || detail.responsable)}
                showMissing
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
        {(safety || hasSustainability) && <div className="grid gap-3 md:grid-cols-2">
          {safety && <div className="rounded-lg bg-canvas p-3">
            <h4 className="font-semibold text-ink-primary">Seguridad</h4>
            <dl className="mt-1.5 space-y-1">
              <DetailRow label="Medidas de seguridad" value={safety} />
            </dl>
          </div>}

          {hasSustainability && <div className="rounded-lg bg-canvas p-3">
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
              {ficha?.sostenibilidad?.trim() && <LegacyText text={ficha.sostenibilidad.trim()} />}
            </dl>
          </div>}
        </div>}

        {/* Acuerdos y autorizaciones */}
        <AcuerdosInspectionBlock acuerdos={ficha?.acuerdos_autorizacion_detalle ?? null} legacyText={ficha?.acuerdos} />
      </section>

      {/* Anexo C - Priorización completa */}
      <section aria-label="Priorización técnica" className="min-w-0 space-y-3 rounded-xl border border-border-subtle bg-surface px-4 py-3.5 text-xs shadow-panel">
        <h3 className="text-base font-semibold text-ink-primary">Priorización técnica</h3>
        {latestEval ? (
          <EvaluationCard title="Evaluación vigente" evaluation={latestEval} />
        ) : (
          <p className="text-sm text-ink-secondary">Sin evaluación de priorización.</p>
        )}
        {isInventorySectorCode(detail.sector_codigo) && (
          <AdminPrioritizationEditor
            key={latestEval?.id ?? latestEval?.creado_en ?? 'sin-evaluacion'}
            establishmentId={detail.id}
            token={token}
            latest={latestEval}
            onSaved={onPrioritizationSaved}
          />
        )}
      </section>
    </div>
  );
}

function PreviousEvaluations({ detail }: { detail: AdminEstablishmentDetail }) {
  const evaluations = sortEvaluationsNewestFirst(detail.priorizaciones ?? []).slice(1);
  if (!evaluations.length) return null;
  return (
    <section className="space-y-2" aria-label="Evaluaciones anteriores">
      <h3 className="text-sm font-semibold text-ink-primary">Evaluaciones anteriores ({evaluations.length})</h3>
      {evaluations.map((evaluation, index) => (
        <EvaluationCard key={evaluation.id ?? `${evaluation.creado_en}-${index}`}
          title={`Evaluación anterior · ${formatDateTime(evaluation.creado_en)}`} evaluation={evaluation} />
      ))}
    </section>
  );
}

function OperacionInspectionBlock({
  op,
  legacyText,
}: {
  op: InventoryOperacionDetalle | null;
  legacyText?: string | null;
}) {
  if (!hasCapturedDetail(op) && !hasCapturedDetail(legacyText)) return null;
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
      {op && legacyText?.trim() && <LegacyText text={legacyText.trim()} />}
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
  if (!hasCapturedDetail(serv) && !hasCapturedDetail(legacyText)) return null;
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
      {serv && legacyText?.trim() && <LegacyText text={legacyText.trim()} />}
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
  if (!hasCapturedDetail(acc) && !hasCapturedDetail(legacyText)) return null;
  return (
    <div className="rounded-lg bg-canvas p-3 space-y-2">
      <h4 className="font-semibold text-ink-primary">Accesibilidad e idiomas</h4>
      {acc ? (
        <dl className="space-y-1.5">
          {ACCESSIBILITY_FIELDS.map(({ key, label }) => {
            const item = acc[key];
            if (!hasCapturedDetail(item)) return null;
            return (
              <div key={key} className="rounded-md border border-border-subtle bg-surface px-2.5 py-1.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <dt className="font-semibold text-ink-secondary">{label}</dt>
                  <dd className="font-semibold text-ink-primary">{formatAccessibilityState(item?.estado)}</dd>
                </div>
                {item?.observacion?.trim() && <p className="mt-0.5 text-[11px] text-ink-secondary">
                  Observación: <span className="text-ink-primary">{item.observacion.trim()}</span>
                </p>}
              </div>
            );
          })}
        </dl>
      ) : (
        <p className="text-ink-secondary">{textOrFallback(legacyText)}</p>
      )}
      {acc && legacyText?.trim() && <LegacyText text={legacyText.trim()} />}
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
  if (!hasCapturedDetail(acuerdos) && !hasCapturedDetail(legacyText)) return null;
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
  if (!hasCapturedDetail(auth)) return null;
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
      <dl className="divide-y divide-border-subtle">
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
            <div key={criterion} className="py-2">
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
              {obs?.trim() && <p className="mt-1 text-[11px] text-ink-secondary">
                Obs.: <span className="text-ink-primary">{obs.trim()}</span>
              </p>}
            </div>
          );
        })}
      </dl>
    </div>
  );
}

function DetailRow({ label, value, showMissing = false }: { label: string; value: string; showMissing?: boolean }) {
  if (!showMissing && value === NO_CAPTURADO) return null;
  return (
    <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-baseline gap-x-3">
      <dt className="text-ink-secondary">{label}</dt>
      <dd className="break-words font-medium text-ink-primary">{value}</dd>
    </div>
  );
}

// El texto original de la captura duplica los campos estructurados; queda plegado.
function LegacyText({ text }: { text: string }) {
  return (
    <details className="text-xs text-ink-secondary">
      <summary className="cursor-pointer select-none text-ink-muted hover:text-ink-primary">Ver texto original de la captura</summary>
      <p className="mt-1 break-words">{text}</p>
    </details>
  );
}

const AUDIT_ACTION_LABELS: Record<string, string> = {
  CREACION_SINCRONIZACION: 'Creado desde el trabajo de campo',
  ACTUALIZACION_FICHA: 'Ficha actualizada',
  ACTUALIZACION_ADMIN: 'Actualizado por administración',
  DESACTIVACION_ADMIN: 'Desactivado por administración',
  ACTIVACION_ADMIN: 'Reactivado por administración',
  ADICION_FOTOGRAFIA: 'Fotografía añadida',
  REEMPLAZO_FOTOGRAFIA: 'Fotografía reemplazada',
  ELIMINACION_FOTOGRAFIA: 'Fotografía eliminada',
  REORDEN_FOTOGRAFIAS: 'Fotografías reordenadas',
};

function auditActionLabel(accion: string): string {
  const known = AUDIT_ACTION_LABELS[accion];
  if (known) return known;
  const text = accion.replace(/_/g, ' ').toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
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
