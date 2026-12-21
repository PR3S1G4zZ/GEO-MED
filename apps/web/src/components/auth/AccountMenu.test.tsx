import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient, ApiError } from '../../services/apiClient';
import { useAppStore } from '../../store/useAppStore';
import { AccountMenu } from './AccountMenu';
import { ChangePasswordDialog } from './ChangePasswordDialog';

const recolector = {
  token: 'token-viejo',
  user: { id: 'u1', email: 'montoya@geomed.test', nombre: 'Javier Montoya', rol: 'recolector' as const },
};

beforeEach(() => {
  window.localStorage.clear();
  useAppStore.setState({ authSession: null, viewMode: 'explore', loginModalOpen: false, passwordModalOpen: false });
});
afterEach(() => vi.restoreAllMocks());

describe('Menú de cuenta', () => {
  it('sin sesión solo ofrece el acceso', async () => {
    render(<AccountMenu />);
    await userEvent.click(screen.getByRole('button', { name: 'Acceso' }));
    expect(useAppStore.getState().loginModalOpen).toBe(true);
  });

  it('con sesión abre un menú en vez de repetir el login y permite cerrar sesión', async () => {
    useAppStore.getState().setAuthSession(recolector);
    render(<AccountMenu />);
    await userEvent.click(screen.getByRole('button', { name: /Javier Montoya/ }));

    expect(useAppStore.getState().loginModalOpen).toBe(false);
    expect(screen.getByRole('menuitem', { name: 'Mis registros' })).toBeVisible();
    expect(screen.queryByRole('menuitem', { name: /Panel de administración/ })).toBeNull();

    await userEvent.click(screen.getByRole('menuitem', { name: 'Cerrar sesión' }));
    expect(useAppStore.getState().authSession).toBeNull();
    expect(window.localStorage.getItem('geo_auth_session')).toBeNull();
  });

  it('el administrador ve el panel y al salir vuelve al mapa', async () => {
    useAppStore.getState().setAuthSession({ ...recolector, user: { ...recolector.user, rol: 'administrador' } });
    useAppStore.setState({ viewMode: 'admin' });
    render(<AccountMenu />);
    await userEvent.click(screen.getByRole('button', { name: /Javier Montoya/ }));
    expect(screen.getByRole('menuitem', { name: /Panel de administración/ })).toBeVisible();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Cerrar sesión' }));
    expect(useAppStore.getState().viewMode).toBe('explore');
  });

  it('se cierra con Escape', async () => {
    useAppStore.getState().setAuthSession(recolector);
    render(<AccountMenu />);
    await userEvent.click(screen.getByRole('button', { name: /Javier Montoya/ }));
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
  });
});

describe('Cambio de contraseña', () => {
  const open = () => {
    useAppStore.getState().setAuthSession(recolector);
    useAppStore.setState({ passwordModalOpen: true });
    render(<ChangePasswordDialog />);
  };

  it('no envía si la confirmación no coincide', async () => {
    const spy = vi.spyOn(apiClient, 'changePassword');
    open();
    await userEvent.type(screen.getByLabelText('Contraseña actual'), 'ClaveActual2026!');
    await userEvent.type(screen.getByLabelText('Contraseña nueva'), 'UnaClaveNueva2026');
    await userEvent.type(screen.getByLabelText('Repite la contraseña nueva'), 'OtraDistinta2026');
    await userEvent.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('no coincide');
    expect(spy).not.toHaveBeenCalled();
  });

  it('guarda el token nuevo al cambiarla', async () => {
    vi.spyOn(apiClient, 'changePassword').mockResolvedValue({ token: 'token-nuevo', user: recolector.user });
    open();
    await userEvent.type(screen.getByLabelText('Contraseña actual'), 'ClaveActual2026!');
    await userEvent.type(screen.getByLabelText('Contraseña nueva'), 'UnaClaveNueva2026');
    await userEvent.type(screen.getByLabelText('Repite la contraseña nueva'), 'UnaClaveNueva2026');
    await userEvent.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));
    await waitFor(() => expect(useAppStore.getState().authSession?.token).toBe('token-nuevo'));
    expect(await screen.findByText('Contraseña actualizada.')).toBeVisible();
  });

  it('no revive la sesión si la persona cerró sesión mientras esperaba la respuesta', async () => {
    let resolve!: (value: { token: string; user: typeof recolector.user }) => void;
    vi.spyOn(apiClient, 'changePassword').mockReturnValue(new Promise((r) => (resolve = r)));
    open();
    await userEvent.type(screen.getByLabelText('Contraseña actual'), 'ClaveActual2026!');
    await userEvent.type(screen.getByLabelText('Contraseña nueva'), 'UnaClaveNueva2026');
    await userEvent.type(screen.getByLabelText('Repite la contraseña nueva'), 'UnaClaveNueva2026');
    await userEvent.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));

    useAppStore.getState().logout();
    resolve({ token: 'token-nuevo', user: recolector.user });

    await waitFor(() => expect(apiClient.changePassword).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(useAppStore.getState().authSession).toBeNull();
    expect(window.localStorage.getItem('geo_auth_session')).toBeNull();
  });

  it('no pisa la sesión de otra cuenta que entró mientras esperaba la respuesta', async () => {
    let resolve!: (value: { token: string; user: typeof recolector.user }) => void;
    vi.spyOn(apiClient, 'changePassword').mockReturnValue(new Promise((r) => (resolve = r)));
    open();
    await userEvent.type(screen.getByLabelText('Contraseña actual'), 'ClaveActual2026!');
    await userEvent.type(screen.getByLabelText('Contraseña nueva'), 'UnaClaveNueva2026');
    await userEvent.type(screen.getByLabelText('Repite la contraseña nueva'), 'UnaClaveNueva2026');
    await userEvent.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));

    const otra = { token: 'token-otra-cuenta', user: { ...recolector.user, id: 'u2', email: 'otra@geomed.test' } };
    useAppStore.getState().setAuthSession(otra);
    resolve({ token: 'token-nuevo', user: recolector.user });

    await new Promise((r) => setTimeout(r, 0));
    expect(useAppStore.getState().authSession?.token).toBe('token-otra-cuenta');
  });

  it('muestra el mensaje del servidor si la clave actual es incorrecta', async () => {
    vi.spyOn(apiClient, 'changePassword').mockRejectedValue(
      new ApiError('la contraseña actual no es correcta', 422, 'WRONG_PASSWORD')
    );
    open();
    await userEvent.type(screen.getByLabelText('Contraseña actual'), 'mala');
    await userEvent.type(screen.getByLabelText('Contraseña nueva'), 'UnaClaveNueva2026');
    await userEvent.type(screen.getByLabelText('Repite la contraseña nueva'), 'UnaClaveNueva2026');
    await userEvent.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('la contraseña actual no es correcta');
    expect(useAppStore.getState().authSession?.token).toBe('token-viejo');
  });
});
