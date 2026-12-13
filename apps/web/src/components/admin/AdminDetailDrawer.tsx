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
import { apiClient, resolveApiAssetUrl } from '../../services/apiClient';
import {
  COMUNAS_CORREGIMIENTOS,
  getBarriosByComuna,
  getTerritorioByCodigo,
} from '../../data/medellinTerritories';
import type { AdminEstablishment, AuditEntry } from '../../types/establishment';

interface AdminDetailDrawerProps {
  establishmentId: string | null;
  token: string;
  onClose: () => void;
  onUpdated: () => Promise<void>;
}

export function AdminDetailDrawer({
  establishmentId,
  token,
  onClose,
  onUpdated,
}: AdminDetailDrawerProps) {
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<AdminEstablishment | null>(null);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [editNombre, setEditNombre] = useState('');
  const [editResponsable, setEditResponsable] = useState('');
  const [editComuna, setEditComuna] = useState('');
  const [editBarrio, setEditBarrio] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);

  useEffect(() => {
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
        setDetail(res.establishment);
        setAudit(res.audit ?? []);
        setEditNombre(res.establishment.nombre);
        setEditResponsable(res.establishment.responsable);
        setEditComuna(res.establishment.comuna_codigo);
        setEditBarrio(res.establishment.barrio_codigo);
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

  const handleSaveChanges = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await apiClient.updateAdminEstablishment(
        detail.id,
        {
          nombre: editNombre.trim(),
          responsable: editResponsable.trim(),
          comuna_codigo: editComuna,
          barrio_codigo: isCorregimientoSinBarrios ? null : editBarrio,
        },
        token
      );
      setDetail(updated);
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
        <Dialog.Content className="fixed inset-y-0 right-0 z-[1570] flex w-full max-w-xl flex-col border-l border-border-subtle bg-surface shadow-float">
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
                Evidencias privadas, consentimiento, edición y trazabilidad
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
                    {fotoSrc ? (
                      <img
                        src={fotoSrc}
                        alt={`Fotografía ${detail.nombre}`}
                        className="h-36 w-full rounded-lg object-cover"
                      />
                    ) : (
                      <div className="flex h-36 items-center justify-center rounded-lg bg-muted text-xs text-ink-muted">
                        Sin fotografía
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-border-subtle bg-canvas p-2.5">
                    <span className="mb-1.5 flex items-center gap-1 text-xs font-semibold text-ink-secondary">
                      <Shield className="h-3.5 w-3.5 text-accent" />
                      Firma manuscrita (restringida)
                    </span>
                    {firmaSrc ? (
                      <img
                        src={firmaSrc}
                        alt={`Firma de ${detail.responsable}`}
                        className="h-36 w-full rounded-lg border border-border-subtle bg-surface object-contain p-1"
                      />
                    ) : (
                      <div className="flex h-36 items-center justify-center rounded-lg bg-muted text-xs text-ink-muted">
                        Firma no disponible
                      </div>
                    )}
                  </div>
                </div>

                {/* Consent Metadata */}
                {detail.consentimiento && (
                  <div className="rounded-xl border border-border-subtle bg-canvas p-3.5 text-xs space-y-1">
                    <div className="flex items-center gap-1.5 font-semibold text-ink-primary">
                      <FileCheck2 className="h-4 w-4 text-status-synced" />
                      <span>Consentimiento de derechos registrado</span>
                    </div>
                    <p className="text-ink-secondary">
                      Firmante: <strong className="text-ink-primary">{detail.consentimiento.nombre_firmante}</strong> · Versión:{' '}
                      <span className="font-mono">{detail.consentimiento.version_terminos}</span>
                    </p>
                    <p className="text-ink-secondary">
                      Aceptado el {new Date(detail.consentimiento.fecha_aceptacion).toLocaleString('es-CO')}
                    </p>
                  </div>
                )}

                {/* Edit Form */}
                <form onSubmit={handleSaveChanges} className="space-y-3.5 rounded-xl border border-border-subtle p-4">
                  <h3 className="text-sm font-semibold text-ink-primary">
                    Editar información del registro
                  </h3>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-ink-secondary">
                      Nombre del establecimiento
                    </label>
                    <input
                      type="text"
                      value={editNombre}
                      onChange={(e) => setEditNombre(e.target.value)}
                      required
                      className="min-h-[40px] w-full rounded-lg border border-border-strong bg-surface px-3 text-base md:text-sm"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-ink-secondary">
                      Persona responsable
                    </label>
                    <input
                      type="text"
                      value={editResponsable}
                      onChange={(e) => setEditResponsable(e.target.value)}
                      required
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
                            {new Date(entry.creado_en).toLocaleString('es-CO')}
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
