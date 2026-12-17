import {
  ArrowLeft,
  Crosshair,
  Download,
  Edit3,
  Lock,
  PowerOff,
} from 'lucide-react';
import type { PublicEstablishment } from '../../types/establishment';
import { GoogleMapsLink } from '../common/GoogleMapsLink';
import { SyncBadge } from '../common/SyncBadge';
import { useAppStore } from '../../store/useAppStore';

interface EstablishmentDetailPanelProps {
  establishment: PublicEstablishment;
  onClose: () => void;
  onCenterMap?: () => void;
  onOpenAdminAction?: () => void;
  hideBackBar?: boolean;
}

export function EstablishmentDetailPanel({
  establishment,
  onClose,
  onCenterMap,
  onOpenAdminAction,
  hideBackBar = false,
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
      {/* Top Bar (Desktop Rail) */}
      {!hideBackBar && (
        <div className="flex shrink-0 items-center border-b border-border-subtle px-5 py-1">
          <button
            type="button"
            onClick={onClose}
            className="geo-press -ml-2 inline-flex min-h-[44px] items-center gap-2 rounded-full px-3 text-sm font-semibold text-ink-secondary hover:bg-accent-soft hover:text-accent"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Resultados</span>
          </button>
        </div>
      )}

      {/* Scrollable Body */}
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4 md:py-5">
        <header>
          <h2 className="break-words font-display text-xl font-bold leading-tight tracking-tight text-ink-primary md:text-2xl">
            {establishment.nombre}
          </h2>
          <p className="mt-1.5 text-sm leading-snug text-ink-secondary">
            {establishment.barrio_nombre
              ? `${establishment.barrio_nombre} · Comuna ${Number(establishment.comuna_codigo)}`
              : `${establishment.comuna_nombre} · Sin barrio urbano oficial en catálogo`}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
            {establishment.codigo !== 'PEND' && (
              <span className="rounded-full bg-muted px-2.5 py-0.5 font-medium text-ink-primary">
                Código <span className="font-mono font-semibold">{establishment.codigo}</span>
              </span>
            )}
            <SyncBadge state={establishment.sync_state} />
          </div>
          <div className="mt-3 empty:hidden">
            <GoogleMapsLink latitude={establishment.latitud} longitude={establishment.longitud} />
          </div>
        </header>

        {establishment.fotografia_url ? (
          <figure className="aspect-[2/1] overflow-hidden rounded-xl border border-border-subtle bg-muted">
            <img
              src={establishment.fotografia_url}
              alt={`Fotografía de ${establishment.nombre}`}
              className="h-full w-full object-cover"
            />
          </figure>
        ) : (
          <p className="text-xs text-ink-secondary">Sin fotografía disponible</p>
        )}

        <details className="border-y border-border-subtle py-2">
          <summary className="min-h-11 cursor-pointer py-2 font-semibold text-ink-primary">
            Ubicación registrada
          </summary>
          <dl className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 text-[13px]">
            <dt className="text-ink-secondary">Latitud</dt>
            <dd className="text-right font-semibold tabular-nums">{establishment.latitud.toFixed(5)}°</dd>
            <dt className="text-ink-secondary">Longitud</dt>
            <dd className="text-right font-semibold tabular-nums">{establishment.longitud.toFixed(5)}°</dd>
            <dt className="text-ink-secondary">Precisión GPS</dt>
            <dd className="text-right font-semibold tabular-nums">±{Math.round(establishment.precision_gps)} m</dd>
          </dl>
          <p className="mt-3 text-xs leading-relaxed text-ink-secondary">
            EPSG:4326 · Captura del {formattedDate}
          </p>
          <button
            type="button"
            onClick={() => {
              centerMap(establishment.latitud, establishment.longitud, 17);
              onCenterMap?.();
            }}
            className="geo-press -ml-2 mt-1 inline-flex min-h-[44px] items-center gap-2 rounded-full px-3 text-sm font-semibold text-accent hover:bg-accent-soft"
          >
            <Crosshair className="h-4 w-4 text-brand-cyan" />
            <span>Centrar en el mapa</span>
          </button>
        </details>

        {/* Role-gated Institutional Evidence */}
        <section aria-label="Acceso institucional" className="pt-1">
          <h3 className="section-underline flex items-center gap-2 font-display text-base font-semibold text-ink-primary">
            <Lock className="h-3.5 w-3.5 text-brand-purple" />
            <span>Acceso institucional</span>
          </h3>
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
            <div className="mt-3 space-y-2">
              <p className="text-[13px] leading-relaxed text-ink-secondary">
                Los datos de la persona responsable, la autorización de derechos y la firma requieren permiso institucional.
              </p>
              {!authSession && (
                <button
                  type="button"
                  onClick={() => setLoginModalOpen(true)}
                  className="geo-press -ml-2 inline-flex min-h-[44px] items-center rounded-full px-3 text-sm font-semibold text-accent hover:bg-accent-soft"
                >
                  Iniciar sesión institucional
                </button>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
