import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SESSION_EXPIRED_MESSAGE } from '../utils/session';

function makeToken(exp: number): string {
  const encode = (value: object) =>
    btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${encode({ alg: 'HS256' })}.${encode({ exp })}.firma`;
}

const user = { id: 'u1', nombre: 'Ana', email: 'ana@medellin.local', rol: 'recolector' } as const;

async function freshStore() {
  vi.resetModules();
  return (await import('./useAppStore')).useAppStore;
}

describe('sesión en el store', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => window.localStorage.clear());

  it('al abrir con una sesión vencida la descarta y pide iniciar sesión', async () => {
    const token = makeToken(Math.floor(Date.now() / 1000) - 60);
    window.localStorage.setItem('geo_auth_session', JSON.stringify({ token, user }));

    const store = await freshStore();

    expect(store.getState().authSession).toBeNull();
    expect(store.getState().loginModalOpen).toBe(true);
    expect(store.getState().authNotice).toBe(SESSION_EXPIRED_MESSAGE);
    expect(window.localStorage.getItem('geo_auth_session')).toBeNull();
  });

  it('conserva una sesión vigente sin molestar', async () => {
    const token = makeToken(Math.floor(Date.now() / 1000) + 3600);
    window.localStorage.setItem('geo_auth_session', JSON.stringify({ token, user }));

    const store = await freshStore();

    expect(store.getState().authSession?.token).toBe(token);
    expect(store.getState().loginModalOpen).toBe(false);
  });

  it('un 401 tardío de un token anterior no cierra la sesión nueva', async () => {
    const store = await freshStore();
    store.getState().setAuthSession({ token: 'token-nuevo', user });

    store.getState().expireSession(undefined, 'token-viejo');
    expect(store.getState().authSession?.token).toBe('token-nuevo');

    store.getState().expireSession(undefined, 'token-nuevo');
    expect(store.getState().authSession).toBeNull();
    expect(store.getState().loginModalOpen).toBe(true);
    expect(store.getState().authNotice).toBe(SESSION_EXPIRED_MESSAGE);
  });

  it('iniciar sesión limpia el aviso', async () => {
    const store = await freshStore();
    store.getState().expireSession();
    store.getState().setAuthSession({ token: 'otro', user });
    expect(store.getState().authNotice).toBeNull();
  });
});
