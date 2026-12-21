import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminCollectorAccounts } from './AdminCollectorAccounts';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Administración de recolectores', () => {
  it('crea cuenta y bloquea la navegación hasta ocultar la clave', async () => {
    const user = userEvent.setup();
    const onNavigationLock = vi.fn();
    const fetcher = vi.fn(async (_path: string, options?: RequestInit) => {
      if (options?.method === 'POST') {
        expect(JSON.parse(String(options.body))).toEqual({ nombre: 'Persona Ejemplo', email: 'nuevo@example.invalid' });
        return Response.json({ user: { id: '1', nombre: 'Persona Ejemplo', email: 'nuevo@example.invalid', rol: 'recolector', activo: true }, initial_password: 'clave-presentada-una-vez-ficticia' }, { status: 201 });
      }
      return Response.json({ items: [], has_more: false });
    });
    vi.stubGlobal('fetch', fetcher);
    render(<AdminCollectorAccounts token="admin-test" onNavigationLock={onNavigationLock} />);
    await user.click(screen.getByRole('button', { name: 'Agregar recolector' }));
    expect(screen.getByRole('dialog', { name: 'Nuevo recolector' })).toBeVisible();
    await user.type(screen.getByLabelText('Nombre'), 'Persona Ejemplo');
    await user.type(screen.getByLabelText('Correo electrónico'), 'nuevo@example.invalid');
    await user.click(screen.getByRole('button', { name: 'Crear recolector' }));
    expect(await screen.findByText('clave-presentada-una-vez-ficticia')).toBeVisible();
    expect(onNavigationLock).toHaveBeenLastCalledWith(true);
    await user.click(screen.getByRole('button', { name: 'Ocultar contraseña' }));
    expect(screen.queryByText('clave-presentada-una-vez-ficticia')).not.toBeInTheDocument();
    expect(onNavigationLock).toHaveBeenLastCalledWith(false);
  });

  it('pide confirmación al restablecer o desactivar y no vuelve a mostrar una contraseña cerrada', async () => {
    const user = userEvent.setup();
    const account = { id: '1', nombre: 'Persona Ejemplo', email: 'nuevo@example.invalid', rol: 'recolector', activo: true };
    const fetcher = vi.fn(async (path: string, options?: RequestInit) => {
      if (options?.method === 'PATCH') {
        expect(JSON.parse(String(options.body))).toEqual({ nombre: account.nombre, email: account.email, activo: false });
        account.activo = false;
        return Response.json({ user: account });
      }
      if (path.endsWith('/1/reset-password')) return Response.json({ user: account, initial_password: 'clave-ficticia-para-el-caso-de-prueba' });
      return Response.json({ items: [account], has_more: false });
    });
    vi.stubGlobal('fetch', fetcher);
    render(<AdminCollectorAccounts token="admin-test" />);
    expect(await screen.findByText(account.nombre)).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Gestionar a Persona Ejemplo' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Gestionar recolector' })).getByRole('button', { name: 'Restablecer acceso' }));
    expect(fetcher.mock.calls.some(([path]) => path.endsWith('/reset-password'))).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByText('clave-ficticia-para-el-caso-de-prueba')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Ocultar contraseña' }));

    await user.click(await screen.findByRole('button', { name: 'Gestionar a Persona Ejemplo' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Gestionar recolector' })).getByRole('button', { name: 'Desactivar cuenta' }));
    expect(fetcher.mock.calls.some(([, options]) => options?.method === 'PATCH')).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByText('Desactivada')).toBeVisible();
    expect(screen.queryByText('clave-ficticia-para-el-caso-de-prueba')).not.toBeInTheDocument();
  });

  it('muestra las fichas activas e inactivas por UUID de autor y mantiene la página al abrir una', async () => {
    const user = userEvent.setup();
    const account = { id: '00000000-0000-4000-8000-000000000042', nombre: 'Recolección QA', email: 'team@example.invalid', rol: 'recolector', activo: false };
    const active = { id: 'activo-1', codigo: '1001', nombre: 'Punto activo', estado: 'activo', fecha_captura: '2026-12-17T00:00:00Z' };
    const inactive = { ...active, id: 'inactivo-2', codigo: '1002', nombre: 'Punto archivado', estado: 'inactivo' };
    const fetcher = vi.fn(async (path: string, options?: RequestInit) => {
      expect(options?.method).toBeUndefined();
      if (path.includes('/establishments?')) {
        expect(path).toContain(`/admin/users/${account.id}/establishments?`);
        return Response.json({ items: path.includes('offset=25') ? [inactive] : [active, inactive], total: 26 });
      }
      if (path.includes('/activity?')) {
        return Response.json({ items: [{ id: 'a1', establecimiento_id: 'x', codigo: '9', nombre: 'Ficha tocada QA', accion: 'ACTUALIZACION_FICHA', creado_en: '2026-12-17T12:00:00Z' }], has_more: false });
      }
      return Response.json({ items: [account], has_more: false });
    });
    vi.stubGlobal('fetch', fetcher);
    const inspect = vi.fn();
    render(<AdminCollectorAccounts token="admin-test" onInspectEstablishment={inspect} />);
    await user.click(await screen.findByRole('button', { name: 'Ver fichas de Recolección QA' }));
    expect(await screen.findByText('26 fichas guardadas')).toBeVisible();
    expect(screen.getByText('Punto activo')).toBeVisible();
    expect(await screen.findByText('Editó la ficha')).toBeVisible();
    expect(screen.getByText('Ficha tocada QA')).toBeVisible();
    expect(screen.getByText('Punto archivado')).toBeVisible();
    expect(screen.getByText('Inactivo')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Siguiente página de fichas' }));
    await user.click(await screen.findByRole('button', { name: 'Inspeccionar Punto archivado' }));
    expect(inspect).toHaveBeenCalledWith('inactivo-2');
    expect(screen.getByRole('button', { name: 'Página anterior de fichas' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Ver todos los usuarios' }));
    expect(await screen.findByRole('button', { name: 'Ver fichas de Recolección QA' })).toBeVisible();
  });
});
