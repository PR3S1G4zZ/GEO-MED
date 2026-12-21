import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SyncQueueDrawer } from './SyncQueueDrawer';
import type { LocalEstablishmentRecord } from '../../db/localDb';

function makeRecord(overrides: Partial<LocalEstablishmentRecord>): LocalEstablishmentRecord {
  return {
    id: '10000000-0000-4000-8000-000000000001',
    codigo: 'BORR',
    nombre: 'Punto en borrador',
    responsable: null,
    comuna_codigo: '90',
    comuna_nombre: 'Santa Elena',
    barrio_codigo: null,
    barrio_nombre: null,
    latitud: null,
    longitud: null,
    precision_gps: null,
    fecha_captura: null,
    fecha_sincronizacion: null,
    estado: 'activo',
    sync_state: 'draft',
    consentimiento: null,
    sync_error: null,
    retry_count: 0,
    next_retry_at: null,
    created_at: '2026-12-15T10:00:00.000Z',
    updated_at: '2026-12-15T10:00:00.000Z',
    ...overrides,
  };
}

describe('SyncQueueDrawer', () => {
  it('muestra "Retomar borrador" solo en borradores y ejecuta onResumeDraft con su ID', async () => {
    const user = userEvent.setup();
    const onResumeDraft = vi.fn();
    const draftId = '10000000-0000-4000-8000-000000000011';
    const pendingId = '10000000-0000-4000-8000-000000000012';

    render(
      <SyncQueueDrawer
        open
        onOpenChange={() => {}}
        records={[
          makeRecord({ id: draftId, nombre: 'Borrador A+C', sync_state: 'draft', es_inventario: true }),
          makeRecord({
            id: pendingId,
            codigo: 'PEND',
            nombre: 'Ficha pendiente',
            sync_state: 'pending',
            es_inventario: true,
          }),
        ]}
        isOnline
        isSyncing={false}
        isAuthenticated
        onSyncAll={async () => {}}
        onRetryOne={async () => {}}
        onDeleteDraft={async () => {}}
        onResumeDraft={onResumeDraft}
        onOpenLogin={() => {}}
      />
    );

    const resumeButtons = screen.getAllByRole('button', { name: 'Retomar borrador' });
    expect(resumeButtons).toHaveLength(1);

    await user.click(resumeButtons[0]!);
    expect(onResumeDraft).toHaveBeenCalledTimes(1);
    expect(onResumeDraft).toHaveBeenCalledWith(draftId);
  });

  it('lista la ficha pendiente de otra cuenta con su error, sin acciones, aunque no haya sesión', () => {
    render(
      <SyncQueueDrawer
        open
        onOpenChange={() => {}}
        records={[
          makeRecord({
            id: '10000000-0000-4000-8000-000000000021',
            codigo: 'PEND',
            nombre: 'Ficha del teléfono',
            sync_state: 'failed',
            sync_error: 'Tu sesión venció (rechazo del servidor 401: token vencido)',
            capturado_por_nombre: 'Carlos Recolector',
            es_inventario: true,
          }),
        ]}
        canManage={() => false}
        isOnline
        isSyncing={false}
        isAuthenticated={false}
        onSyncAll={async () => {}}
        onRetryOne={async () => {}}
        onDeleteDraft={async () => {}}
        onOpenLogin={() => {}}
      />
    );

    expect(screen.getByText('Ficha del teléfono')).toBeInTheDocument();
    expect(screen.getByText(/rechazo del servidor 401: token vencido/)).toBeInTheDocument();
    expect(screen.getByText(/Capturada por Carlos Recolector/)).toBeInTheDocument();
    expect(screen.getByText('1 por sincronizar')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Reintentar/ })).not.toBeInTheDocument();
  });
});
