import {
  ArrowLeft,
  Calendar,
  Crosshair,
  Download,
  Edit3,
  Lock,
  MapPin,
  PowerOff,
  Store,
} from 'lucide-react';
import type { PublicEstablishment } from '../../types/establishment';
import { SyncBadge } from '../common/SyncBadge';
import { useAppStore } from '../../store/useAppStore';

interface EstablishmentDetailPanelProps {
  establishment: PublicEstablishment;
  onClose: () => void;
  onOpenAdminAction?: () => void;
}

export function EstablishmentDetailPanel({
  establishment,
  onClose,
  onOpenAdminAction,
}: EstablishmentDetailPanelProps) {
  const centerMap = useAppStore((s) => s.centerMap);
  const authSession = useAppStore((s) => s.authSession);
  const setLoginModalOpen = useAppStore((s) => s.setLoginModalOpen);

  const isAdmin = authSession?.user.rol === 'administrador';
  const formattedDate = new Date(establishment.fecha_captura).toLocaleString('es-CO', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  return (
    <div className="flex h-full flex-col bg-surface">
      {/* Top Bar */}
      <div className="flex items-center justify-between border-b border-border-subtle px-4 py-3">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-semibold text-ink-secondary transition hover:bg-muted hover:text-ink-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Volver al listado</span>
        </button>
        <SyncBadge state={establishment.sync_state} />
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Hero Image */}
        <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-border-subtle bg-muted">
          {establishment.fotografia_url ? (
            <img
              src={establishment.fotografia_url}
              alt={`Fotografía de ${establishment.nombre}`}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-ink-muted">
              <Store className="h-10 w-10 text-accent/60" />
              <span className="text-xs font-semibold">Sin fotografía disponible</span>
            </div>
          )}
          <div className="absolute left-3 top-3 rounded-lg border border-border-subtle bg-surface/95 px-2.5 py-1 font-mono text-xs font-semibold text-ink-primary shadow-sm tabular-nums">
            Código {establishment.codigo}
          </div>
        </div>

        {/* Title & Territory */}
        <div>
          <h2 className="text-lg font-semibold leading-snug text-ink-primary">
            {establishment.nombre}
          </h2>
          <p className="mt-1 flex items-start gap-1.5 text-sm text-ink-secondary">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
            <span>
              {establishment.comuna_codigo} · {establishment.comuna_nombre}
              {establishment.barrio_nombre
                ? ` — ${establishment.barrio_nombre}`
                : ' — Sin barrio urbano oficial en catálogo'}
            </span>
          </p>
        </div>

        {/* Technical Georeference Specs */}
        <div className="grid grid-cols-2 gap-2 rounded-xl border border-border-subtle bg-canvas p-3">
          <div>
            <span className="block text-xs text-ink-muted">Coordenadas (EPSG:4326)</span>
            <span className="font-mono text-xs font-semibold text-ink-primary tabular-nums">
              {establishment.latitud.toFixed(5)}, {establishment.longitud.toFixed(5)}
            </span>
          </div>
          <div>
            <span className="block text-xs text-ink-muted">Precisión estimada</span>
            <span className="font-mono text-xs font-semibold text-ink-primary tabular-nums">
              ±{Math.round(establishment.precision_gps)} m
            </span>
          </div>
          <div className="col-span-2 border-t border-border-subtle pt-2">
            <span className="flex items-center gap-1.5 text-xs text-ink-secondary">
              <Calendar className="h-3.5 w-3.5 text-ink-muted" />
              Capturado el {formattedDate}
            </span>
          </div>
        </div>

        {/* Primary Action */}
        <button
          type="button"
          onClick={() => centerMap(establishment.latitud, establishment.longitud, 17)}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink-primary transition hover:bg-muted"
        >
          <Crosshair className="h-4 w-4 text-accent" />
          <span>Centrar en el mapa</span>
        </button>

        {/* Role-gated Institutional Evidence */}
        <div className="rounded-xl border border-border-subtle bg-muted/60 p-3.5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-ink-secondary">
            <Lock className="h-3.5 w-3.5 text-ink-muted" />
            <span>Información institucional restringida</span>
          </div>
          {isAdmin ? (
            <div className="mt-2.5 space-y-2 text-sm text-ink-primary">
              <p className="text-xs text-ink-secondary">
                Como administrador puedes inspeccionar responsable, consentimiento, firma manuscrita y exportar el registro desde el módulo administrativo.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={onOpenAdminAction}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink-primary hover:bg-muted"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>Editar / Evidencias</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenAdminAction}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink-primary hover:bg-muted"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Exportar</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenAdminAction}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-status-error/30 bg-status-error-bg px-3 py-1.5 text-xs font-semibold text-status-error"
                >
                  <PowerOff className="h-3.5 w-3.5" />
                  <span>Desactivar</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-2 space-y-2">
              <p className="text-xs leading-relaxed text-ink-secondary">
                Los datos de la persona responsable, autorización de derechos y firma manuscrita están restringidos a usuarios autorizados.
              </p>
              {!authSession && (
                <button
                  type="button"
                  onClick={() => setLoginModalOpen(true)}
                  className="inline-flex min-h-[36px] items-center rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink-primary transition hover:bg-muted"
                >
                  Iniciar sesión institucional
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
