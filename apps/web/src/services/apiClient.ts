import type { InventoryActorSurvey, InventoryClosingPolicy } from '../types/inventory';
import { useAppStore } from '../store/useAppStore';
import type {
  AdminEstablishment,
  AdminMetrics,
  AuditEntry,
  PublicEstablishment,
  SyncJob,
  UserProfile,
} from '../types/establishment';
import type {
  CommitStagedEstablishmentResponse,
  EstablishmentOrInventoryStagingPayload,
  EstablishmentStagingResponse,
  InventoryMutationResponse,
  InventoryPrivateDetailResponse,
  InventoryPhotoUploadResponse,
  InventoryUpdatePayload,
  StagedPhotoUploadResponse,
} from '../types/sync';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1';

export type CommittedActorSurvey = Omit<InventoryActorSurvey, 'firma_data_url'> & {
  promedio: number;
  tiene_firma: boolean;
};

export interface CollectorInventoryRow {
  id: string;
  codigo: string;
  nombre: string;
  estado: string;
  sector_codigo: string;
  fecha_captura: string;
}

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function requestJSON<T>(
  path: string,
  options: RequestInit & { token?: string } = {}
): Promise<T> {
  const { token, headers, ...rest } = options;
  const mergedHeaders = new Headers(headers);
  if (!(rest.body instanceof FormData) && !mergedHeaders.has('Content-Type')) {
    mergedHeaders.set('Content-Type', 'application/json');
  }
  if (token) {
    mergedHeaders.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...rest,
    headers: mergedHeaders,
  });

  if (!res.ok) {
    throw await responseApiError(res, token);
  }

  return (await res.json()) as T;
}

async function requestBlob(
  path: string,
  options: RequestInit & { token?: string } = {}
): Promise<Blob> {
  const { token, headers, ...rest } = options;
  const mergedHeaders = new Headers(headers);
  if (token) mergedHeaders.set('Authorization', `Bearer ${token}`);
  const res = await fetch(`${API_BASE}${path}`, { ...rest, headers: mergedHeaders });
  if (!res.ok) throw await responseApiError(res, token);
  return res.blob();
}

// A 401 on a request that carried a token means that session is dead: ask for a new login.
export function reportUnauthorized(status: number, token?: string): void {
  if (status === 401 && token) useAppStore.getState().expireSession(undefined, token);
}

async function responseApiError(res: Response, token?: string): Promise<ApiError> {
  reportUnauthorized(res.status, token);
  let message = `Error HTTP ${res.status}`;
  let code: string | undefined;
  try {
    const errBody = (await res.json()) as { error?: string; code?: string };
    if (errBody.error) message = errBody.error;
    if (errBody.code) code = errBody.code;
  } catch {
    // ignore non-json error bodies
  }
  return new ApiError(message, res.status, code);
}

async function requestNoContent(
  path: string,
  options: RequestInit & { token?: string } = {}
): Promise<void> {
  const { token, headers, ...rest } = options;
  const mergedHeaders = new Headers(headers);
  if (!(rest.body instanceof FormData) && rest.body !== undefined && !mergedHeaders.has('Content-Type')) {
    mergedHeaders.set('Content-Type', 'application/json');
  }
  if (token) mergedHeaders.set('Authorization', `Bearer ${token}`);
  const res = await fetch(`${API_BASE}${path}`, { ...rest, headers: mergedHeaders });
  if (res.ok) return;
  throw await responseApiError(res, token);
}

export function resolveApiAssetUrl(pathOrUrl: string | null | undefined, token?: string): string | null {
  if (!pathOrUrl) return null;
  if (pathOrUrl.startsWith('data:') || pathOrUrl.startsWith('blob:') || pathOrUrl.startsWith('http')) {
    return pathOrUrl;
  }
  const base = API_BASE.replace(/\/api\/v1$/, '');
  const full = `${base}${pathOrUrl}`;
  if (token && pathOrUrl.includes('/files/private/')) {
    const sep = full.includes('?') ? '&' : '?';
    return `${full}${sep}token=${encodeURIComponent(token)}`;
  }
  return full;
}

export const apiClient = {
  async login(email: string, password: string): Promise<{ token: string; user: UserProfile }> {
    return requestJSON('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  async changePassword(
    token: string,
    actual: string,
    nueva: string
  ): Promise<{ token: string; user: UserProfile }> {
    return requestJSON('/auth/password', {
      method: 'POST',
      token,
      body: JSON.stringify({ actual, nueva }),
    });
  },

  async fetchPublicEstablishments(params?: {
    q?: string;
    comuna?: string;
    barrio?: string;
  }): Promise<{ items: PublicEstablishment[]; total: number }> {
    const search = new URLSearchParams();
    if (params?.q) search.set('q', params.q);
    if (params?.comuna) search.set('comuna', params.comuna);
    if (params?.barrio) search.set('barrio', params.barrio);
    const qs = search.toString() ? `?${search.toString()}` : '';
    const data = await requestJSON<{ items: Array<Omit<PublicEstablishment, 'sync_state'>>; total: number }>(
      `/establishments${qs}`
    );
    return {
      total: data.total,
      items: data.items.map((item) => ({
        ...item,
        fotografia_url: resolveApiAssetUrl(item.fotografia_url),
        miniatura_url: resolveApiAssetUrl(item.miniatura_url),
        sync_state: 'synced',
      })),
    };
  },

  async fetchCurrentConsentTerms(): Promise<{ version: string; text: string; hash_contenido: string; is_provisional: boolean }> {
    return requestJSON('/catalogs/consent-terms/current');
  },

  async upsertStaging(
    id: string,
    payload: EstablishmentOrInventoryStagingPayload,
    token: string
  ): Promise<EstablishmentStagingResponse> {
    return requestJSON(`/sync/establishments/${encodeURIComponent(id)}/staging`, {
      method: 'PUT',
      token,
      body: JSON.stringify(payload),
    });
  },

  async uploadStagedFile(
    id: string,
    tipo: 'fotografia' | 'miniatura' | 'firma',
    blob: Blob,
    sha256: string,
    token: string
  ): Promise<{ tipo: string; checksum: string }> {
    const form = new FormData();
    const ext = blob.type.includes('png') ? 'png' : blob.type.includes('webp') ? 'webp' : 'jpg';
    form.append('file', blob, `${tipo}.${ext}`);
    return requestJSON(`/sync/establishments/${id}/files/${tipo}`, {
      method: 'PUT',
      token,
      headers: { 'X-File-SHA256': sha256 },
      body: form,
    });
  },

  async commitStagedEstablishment(
    id: string,
    token: string
  ): Promise<CommitStagedEstablishmentResponse> {
    const res = await requestJSON<CommitStagedEstablishmentResponse>(
      `/sync/establishments/${encodeURIComponent(id)}/commit`,
      {
        method: 'POST',
        token,
      }
    );
    return {
      ...res,
      establishment: {
        ...res.establishment,
        fotografia_url: resolveApiAssetUrl(res.establishment.fotografia_url),
        miniatura_url: resolveApiAssetUrl(res.establishment.miniatura_url),
        sync_state: 'synced',
      },
    };
  },

  async uploadStagedGalleryPhoto(
    id: string,
    photoId: string,
    blob: Blob,
    sha256: string,
    token: string
  ): Promise<StagedPhotoUploadResponse> {
    const form = new FormData();
    const ext = blob.type.includes('png') ? 'png' : blob.type.includes('webp') ? 'webp' : 'jpg';
    form.append('file', blob, `fotografia-${photoId}.${ext}`);
    return requestJSON<StagedPhotoUploadResponse>(`/sync/establishments/${encodeURIComponent(id)}/files/fotografias/${encodeURIComponent(photoId)}`, {
      method: 'PUT',
      token,
      headers: { 'X-File-SHA256': sha256 },
      body: form,
    });
  },

  async updateInventory(
    id: string,
    payload: InventoryUpdatePayload,
    token: string
  ): Promise<InventoryMutationResponse> {
    return requestJSON(`/inventory/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      token,
      body: JSON.stringify(payload),
    });
  },

  async fetchInventoryDetail(id: string, token: string, signal?: AbortSignal): Promise<InventoryPrivateDetailResponse> {
    return requestJSON(`/inventory/${encodeURIComponent(id)}`, {
      method: 'GET',
      token,
      signal,
      cache: 'no-store',
    });
  },

  async fetchCollectorInventory(token: string, offset: number, signal?: AbortSignal): Promise<{
    items: CollectorInventoryRow[];
    next_offset: number | null;
  }> {
    return requestJSON(`/inventory/mine?limit=30&offset=${offset}`, { token, signal, cache: 'no-store' });
  },

  async fetchInventoryClosingPolicy(signal?: AbortSignal): Promise<InventoryClosingPolicy> {
    return requestJSON('/catalogs/inventory-closure/current', { signal, cache: 'no-store' });
  },

  async fetchClosingSignatureStatus(id: string, token: string, signal?: AbortSignal): Promise<{ tiene_firma: boolean }> {
    return requestJSON(`/admin/establishments/${encodeURIComponent(id)}/closing-signature?summary=1`, {
      token, signal, cache: 'no-store',
    });
  },

  async fetchClosingSignature(id: string, token: string, signal?: AbortSignal): Promise<Blob> {
    return requestBlob(`/admin/establishments/${encodeURIComponent(id)}/closing-signature`, {
      token, signal, cache: 'no-store', headers: { Accept: 'image/png' },
    });
  },

  async fetchCommittedActorSurvey(id: string, token: string, signal?: AbortSignal): Promise<CommittedActorSurvey> {
    return requestJSON(`/inventory/${encodeURIComponent(id)}/actor-survey`, {
      token, signal, cache: 'no-store',
    });
  },

  async fetchActorSignatureStatus(id: string, token: string, signal?: AbortSignal): Promise<{ tiene_firma: boolean }> {
    return requestJSON(`/inventory/${encodeURIComponent(id)}/actor-survey?summary=1`, {
      token, signal, cache: 'no-store',
    });
  },

  async fetchCommittedActorSignature(id: string, token: string, signal?: AbortSignal): Promise<Blob> {
    return requestBlob(`/inventory/${encodeURIComponent(id)}/actor-survey/signature`, {
      token, signal, cache: 'no-store', headers: { Accept: 'image/png' },
    });
  },

  async fetchPrivateInventoryPhoto(id: string, photoId: string, token: string, signal?: AbortSignal): Promise<Blob> {
    return requestBlob(
      `/inventory/${encodeURIComponent(id)}/photos/${encodeURIComponent(photoId)}`,
      {
        method: 'GET',
        token,
        signal,
        headers: { Accept: 'image/*' },
        cache: 'no-store',
      }
    );
  },

  async uploadInventoryPhoto(
    id: string,
    photoId: string,
    blob: Blob,
    sha256: string,
    token: string,
    replacePhotoId?: string
  ): Promise<InventoryPhotoUploadResponse> {
    const form = new FormData();
    const ext = blob.type.includes('png') ? 'png' : blob.type.includes('webp') ? 'webp' : 'jpg';
    form.append('file', blob, `fotografia-${photoId}.${ext}`);
    const headers = new Headers({ 'X-File-SHA256': sha256 });
    if (replacePhotoId) headers.set('X-Replace-Photo-ID', replacePhotoId);
    return requestJSON<InventoryPhotoUploadResponse>(
      `/inventory/${encodeURIComponent(id)}/photos/${encodeURIComponent(photoId)}`,
      { method: 'PUT', token, headers, body: form }
    );
  },

  async deleteInventoryPhoto(id: string, photoId: string, token: string): Promise<void> {
    return requestNoContent(
      `/inventory/${encodeURIComponent(id)}/photos/${encodeURIComponent(photoId)}`,
      { method: 'DELETE', token }
    );
  },

  async reorderInventoryPhotos(id: string, photoIds: string[], token: string): Promise<void> {
    return requestNoContent(`/inventory/${encodeURIComponent(id)}/photos/order`, {
      method: 'PUT',
      token,
      body: JSON.stringify({ photo_ids: photoIds }),
    });
  },

  async fetchAdminMetrics(token: string): Promise<AdminMetrics> {
    return requestJSON('/admin/metrics', { token });
  },

  async fetchAdminEstablishments(
    token: string,
    params?: { q?: string; comuna?: string; barrio?: string; estado?: string; limit?: number; offset?: number }
  ): Promise<{ items: AdminEstablishment[]; total: number }> {
    const search = new URLSearchParams();
    if (params?.limit) search.set('limit', String(params.limit));
    if (params?.offset) search.set('offset', String(params.offset));
    if (params?.q) search.set('q', params.q);
    if (params?.comuna) search.set('comuna', params.comuna);
    if (params?.barrio) search.set('barrio', params.barrio);
    if (params?.estado) search.set('estado', params.estado);
    const qs = search.toString() ? `?${search.toString()}` : '';
    return requestJSON(`/admin/establishments${qs}`, { token });
  },

  async fetchAdminDetail(
    id: string,
    token: string
  ): Promise<{ establishment: AdminEstablishment; audit: AuditEntry[] }> {
    return requestJSON(`/admin/establishments/${id}`, { token });
  },

  async updateAdminEstablishment(
    id: string,
    patch: {
      nombre?: string;
      responsable?: string;
      comuna_codigo?: string;
      barrio_codigo?: string | null;
      estado?: 'activo' | 'inactivo';
    },
    token: string
  ): Promise<AdminEstablishment> {
    return requestJSON(`/admin/establishments/${id}`, {
      method: 'PATCH',
      token,
      body: JSON.stringify(patch),
    });
  },

  async fetchSyncJobs(token: string): Promise<{ items: SyncJob[] }> {
    return requestJSON('/admin/arcgis/jobs', { token });
  },

  async retrySyncJob(jobId: string, token: string): Promise<SyncJob> {
    return requestJSON(`/admin/arcgis/jobs/${jobId}/retry`, {
      method: 'POST',
      token,
    });
  },

  async exportGeoJSON(token: string, params?: { q?: string; comuna?: string; barrio?: string; estado?: string }): Promise<Blob> {
    return fetchExportBlob('/admin/export/geojson', token, params);
  },

  async exportEsriJSON(token: string, params?: { q?: string; comuna?: string; barrio?: string; estado?: string }): Promise<Blob> {
    return fetchExportBlob('/admin/export/esri-json', token, params);
  },

  async exportAuthorizedInventory(token: string, params?: { q?: string; comuna?: string; barrio?: string; estado?: string }): Promise<Blob> {
    return fetchExportBlob('/admin/export/inventory', token, params);
  },
};

async function fetchExportBlob(
  path: string,
  token: string,
  params?: { q?: string; comuna?: string; barrio?: string; estado?: string }
): Promise<Blob> {
  const search = new URLSearchParams();
  if (params?.q) search.set('q', params.q);
  if (params?.comuna) search.set('comuna', params.comuna);
  if (params?.barrio) search.set('barrio', params.barrio);
  if (params?.estado) search.set('estado', params.estado);
  const qs = search.toString() ? `?${search.toString()}` : '';
  const res = await fetch(`${API_BASE}${path}${qs}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    reportUnauthorized(res.status, token);
    throw new ApiError(`No se pudo exportar (${res.status})`, res.status);
  }
  return res.blob();
}
