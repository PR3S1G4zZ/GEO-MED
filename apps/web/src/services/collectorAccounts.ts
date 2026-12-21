import { ApiError, reportUnauthorized } from './apiClient';

export interface CollectorAccount {
  id: string;
  nombre: string;
  email: string;
  rol: 'recolector';
  activo: boolean;
}
export type CollectorProfile = Pick<CollectorAccount, 'nombre' | 'email'>;
export type CollectorUpdate = CollectorProfile & Pick<CollectorAccount, 'activo'>;

export interface CollectorSavedPoint {
  id: string;
  codigo: string;
  nombre: string;
  estado: 'activo' | 'inactivo';
  sector_codigo?: string | null;
  fecha_captura: string;
}

export interface CollectorSavedPoints {
  items: CollectorSavedPoint[];
  total: number;
}

export interface CollectorActivityItem {
  id: string;
  establecimiento_id: string;
  codigo: string;
  nombre: string;
  accion: string;
  creado_en: string;
}

const base = import.meta.env.VITE_API_BASE_URL || '/api/v1';

async function request<T>(path: string, token: string, init: RequestInit = {}, resource = '/admin/collectors'): Promise<T> {
  const response = await fetch(`${base}${resource}${path}`, {
    ...init,
    cache: 'no-store',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  });
  if (!response.ok) {
    reportUnauthorized(response.status, token);
    const body = await response.json().catch(() => ({})) as { error?: string; code?: string };
    throw new ApiError(body.error || 'No se pudo gestionar esta cuenta.', response.status, body.code);
  }
  return response.json() as Promise<T>;
}

type CredentialResponse = { user: CollectorAccount; initial_password: string };
export const collectorAccounts = {
  list(token: string, offset: number, signal: AbortSignal) {
    return request<{ items: CollectorAccount[]; has_more: boolean }>(`?offset=${offset}&limit=30`, token, { signal });
  },
  async find(token: string, id: string, signal: AbortSignal) {
    const { items } = await request<{ items: CollectorAccount[] }>(`?id=${encodeURIComponent(id)}`, token, { signal });
    return items.find((account) => account.id === id && account.rol === 'recolector') ?? null;
  },
  savedPoints(token: string, id: string, offset: number, signal: AbortSignal) {
    return request<CollectorSavedPoints>(
      `/${encodeURIComponent(id)}/establishments?limit=25&offset=${offset}`, token, { signal }, '/admin/users',
    );
  },
  activity(token: string, id: string, offset: number, signal: AbortSignal) {
    return request<{ items: CollectorActivityItem[]; has_more: boolean }>(
      `/${encodeURIComponent(id)}/activity?limit=20&offset=${offset}`, token, { signal }, '/admin/users',
    );
  },
  create(token: string, profile: CollectorProfile) {
    return request<CredentialResponse>('', token, { method: 'POST', body: JSON.stringify(profile) });
  },
  update(token: string, id: string, values: CollectorUpdate) {
    return request<{ user: CollectorAccount }>(`/${encodeURIComponent(id)}`, token, { method: 'PATCH', body: JSON.stringify(values) });
  },
  reset(token: string, id: string) {
    return request<CredentialResponse>(`/${encodeURIComponent(id)}/reset-password`, token, { method: 'POST' });
  },
};
