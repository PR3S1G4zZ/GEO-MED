import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminCollectorAccounts } from './AdminCollectorAccounts';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Administración de recolectores', () => {
  it('crea cuenta, muestra la clave una sola vez y permite volver al inventario', async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    const fetcher = vi.fn(async (_path: string, options?: RequestInit) => {
      if (options?.method === 'POST') {
        expect(JSON.parse(String(options.body))).toEqual({ nombre: 'Persona Ejemplo', email: 'nuevo@example.invalid' });
        return Response.json({ user: { id: '1', nombre: 'Persona Ejemplo', email: 'nuevo@example.invalid', rol: 'recolector', activo: true }, initial_password: 'clave-presentada-una-vez-ficticia' }, { status: 201 });
      }
      return Response.json({ items: [], has_more: false });
    });
    vi.stubGlobal('fetch', fetcher);
    render(<AdminCollectorAccounts token="admin-test" onBack={onBack} />);
    await user.click(screen.getByRole('button', { name: 'Agregar recolector' }));
    await user.type(screen.getByLabelText('Nombre'), 'Persona Ejemplo');
    await user.type(screen.getByLabelText('Correo electrónico'), 'nuevo@example.invalid');
    await user.click(screen.getByRole('button', { name: 'Crear recolector' }));
    expect(await screen.findByText('clave-presentada-una-vez-ficticia')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Ocultar contraseña' }));
    expect(screen.queryByText('clave-presentada-una-vez-ficticia')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Volver al inventario' }));
    expect(onBack).toHaveBeenCalledOnce();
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
    render(<AdminCollectorAccounts token="admin-test" onBack={vi.fn()} />);
    expect(await screen.findByText(account.nombre)).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Restablecer acceso' }));
    expect(fetcher.mock.calls.some(([path]) => path.endsWith('/reset-password'))).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByText('clave-ficticia-para-el-caso-de-prueba')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Ocultar contraseña' }));

    await user.click(await screen.findByRole('button', { name: 'Desactivar' }));
    expect(fetcher.mock.calls.some(([, options]) => options?.method === 'PATCH')).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByText('Desactivada')).toBeVisible();
    expect(screen.queryByText('clave-ficticia-para-el-caso-de-prueba')).not.toBeInTheDocument();
  });
});
