import { useEffect, useId, useState, type ReactNode } from 'react';
import { sha256Hex } from '../../data/consentTerms';
import { processEstablishmentPhoto } from '../../utils/imageProcessing';
import { apiClient } from '../../services/apiClient';
import type { InventoryPrivatePhoto } from '../../types/sync';

type PhotoState = { status: 'loading' | 'error' } | { status: 'ready'; src: string };

export function usePrivateInventoryPhoto(establishmentId: string | undefined, photoId: string | undefined, token: string): PhotoState {
  const request = establishmentId && photoId ? `${establishmentId}/${photoId}` : null;
  const [state, setState] = useState<{ request: string; token: string; photo: PhotoState } | null>(null);

  useEffect(() => {
    if (!request || !establishmentId || !photoId || !token) return;
    let disposed = false;
    let objectURL: string | undefined;
    void apiClient.fetchPrivateInventoryPhoto(establishmentId, photoId, token).then((blob) => {
      if (disposed) return;
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(blob.type)) {
        setState({ request, token, photo: { status: 'error' } });
        return;
      }
      objectURL = URL.createObjectURL(blob);
      setState({ request, token, photo: { status: 'ready', src: objectURL } });
    }).catch(() => {
      if (!disposed) setState({ request, token, photo: { status: 'error' } });
    });
    return () => {
      disposed = true;
      if (objectURL) URL.revokeObjectURL(objectURL);
    };
  }, [establishmentId, photoId, request, token]);

  return state?.request === request && state?.token === token ? state.photo : { status: 'loading' };
}

function PrivatePhoto({ establishmentId, token, photoId, index, portada = false, preloaded, children }: {
  establishmentId: string;
  token: string;
  photoId: string;
  index: number;
  portada?: boolean;
  preloaded?: PhotoState;
  children?: ReactNode;
}) {
  const fetched = usePrivateInventoryPhoto(establishmentId, preloaded ? undefined : photoId, token);
  const state = preloaded ?? fetched;
  const [invalidSrc, setInvalidSrc] = useState<string | null>(null);
  const available = state.status === 'ready' && invalidSrc !== state.src;
  const unavailable = state.status === 'error' || (state.status === 'ready' && !available);
  const size = portada ? 'max-h-64 sm:max-h-72' : 'max-h-36';

  return (
    <li className="geo-section-enter min-w-0 overflow-hidden rounded-xl border border-border-subtle bg-surface shadow-panel">
      <div className="relative">
        {available ? (
          <img
            src={state.src}
            alt={`Foto ${index}`}
            className={`aspect-[4/3] w-full bg-muted object-contain ${size}`}
            onError={() => setInvalidSrc(state.src)}
          />
        ) : (
          <p className={`grid aspect-[4/3] w-full place-items-center bg-muted p-2 text-center text-xs text-ink-secondary ${size} ${unavailable ? '' : 'animate-pulse'}`}>
            {unavailable ? `No se pudo abrir la foto ${index}.` : `Cargando foto ${index}…`}
          </p>
        )}
        <span aria-hidden="true" className="absolute left-2 top-2 grid size-7 place-items-center rounded-full bg-brand-blue text-xs font-bold text-white shadow-panel">{index}</span>
        <span className={`absolute right-2 top-2 rounded-full px-2.5 py-1 text-[11px] font-semibold shadow-panel ${portada ? 'bg-status-synced-bg text-status-synced' : 'bg-surface text-ink-secondary'}`}>
          {portada ? 'Portada pública' : `Foto ${index}`}
        </span>
      </div>
      {children}
    </li>
  );
}

interface PreparedReplacement {
  photoId: string;
  uploadId: string;
  blob: Blob;
  preview: string;
}

const buttonClass = 'min-h-11 rounded-lg border border-border-strong bg-surface px-3 text-xs font-semibold text-ink-primary disabled:opacity-50';

export function AdminEvidenceGallery({ establishmentId, token, photos, coverState, onPhotosUpdated }: {
  establishmentId: string;
  token: string;
  photos: InventoryPrivatePhoto[];
  coverState?: PhotoState;
  onPhotosUpdated?: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [replacement, setReplacement] = useState<PreparedReplacement | null>(null);
  const locked = busy || preparing;
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const id = useId();
  const ordered = [...photos].sort((a, b) => a.orden - b.orden);
  const [cover, ...additional] = ordered;
  if (!cover) return null;

  const save = async (action: () => Promise<unknown>) => {
    if (busy || !onPhotosUpdated) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      await onPhotosUpdated();
      setNotice('Fotos actualizadas.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron actualizar las fotos.');
    } finally {
      setBusy(false);
    }
  };

  const prepareReplacement = async (photoId: string, file: File) => {
    if (locked) return;
    setPreparing(true);
    setReplacement(null);
    setError('');
    setNotice('');
    try {
      const { photoBlob, photoDataUrl } = await processEstablishmentPhoto(file);
      setReplacement({ photoId, uploadId: crypto.randomUUID(), blob: photoBlob, preview: photoDataUrl });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo preparar la vista previa.');
    } finally {
      setPreparing(false);
    }
  };

  const saveReplacement = (proposal: PreparedReplacement) => save(async () => {
    const checksum = await sha256Hex(await proposal.blob.arrayBuffer());
    await apiClient.uploadInventoryPhoto(establishmentId, proposal.uploadId, proposal.blob, checksum, token, proposal.photoId);
    setReplacement(null);
  });

  const controls = (photo: InventoryPrivatePhoto, index: number) => (
    <div className="space-y-2 border-t border-border-subtle p-2.5">
      <div className="flex flex-wrap gap-2">
        <label className={`${buttonClass} relative flex cursor-pointer items-center focus-within:ring-2 focus-within:ring-accent`}>
          Reemplazar foto {index + 1}
          <input type="file" accept="image/jpeg,image/png,image/webp" disabled={locked} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void prepareReplacement(photo.id, file);
          }} />
        </label>
        {index > 0 && (
          <button type="button" className={buttonClass} disabled={locked || Boolean(replacement)}
            onClick={() => void save(() => apiClient.reorderInventoryPhotos(
              establishmentId, [photo.id, ...ordered.filter((item) => item.id !== photo.id).map((item) => item.id)], token
            ))}>
            Usar foto {index + 1} como portada
          </button>
        )}
      </div>
      {replacement?.photoId === photo.id && (
        <div className="geo-section-enter rounded-lg border border-accent/30 bg-accent-soft p-2.5">
          <p className="text-sm font-semibold">Vista previa del reemplazo</p>
          <img
            src={replacement.preview}
            alt={`Vista previa del reemplazo de la foto ${index + 1}`}
            className="mt-2 aspect-[4/3] max-h-48 w-full rounded-lg bg-muted object-contain ring-2 ring-accent"
          />
          <p className="mt-2 text-xs text-ink-secondary">Reemplazará la foto {index + 1} que ves arriba. La actual se conserva hasta que guardes.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className="min-h-11 rounded-lg bg-accent px-3 text-xs font-semibold text-white disabled:opacity-50" disabled={locked}
              onClick={() => void saveReplacement(replacement)}>Guardar reemplazo</button>
            <button type="button" className={buttonClass} disabled={locked}
              onClick={() => { setReplacement(null); setError(''); }}>Descartar reemplazo</button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span className="text-xs text-ink-secondary">{ordered.length} {ordered.length === 1 ? 'foto' : 'fotos'}</span>
        {onPhotosUpdated && (
          <button type="button" aria-expanded={editing} aria-controls={editing ? id : undefined}
            onClick={() => { setEditing(!editing); setReplacement(null); setError(''); }} className={buttonClass} disabled={locked}>
            {editing ? 'Cerrar edición de fotos' : 'Editar fotos'}
          </button>
        )}
      </div>
      <div id={editing ? id : undefined} className={`mt-2 grid min-w-0 items-start gap-3 ${additional.length ? 'md:grid-cols-[minmax(0,5fr)_minmax(0,4fr)]' : 'max-w-lg'}`}>
        <ul aria-label="Portada de la ficha">
          <PrivatePhoto key={cover.id} establishmentId={establishmentId} token={token} photoId={cover.id} index={1} portada preloaded={coverState}>
            {editing && onPhotosUpdated && controls(cover, 0)}
          </PrivatePhoto>
        </ul>
        {additional.length > 0 && (
          <ul aria-label="Otras fotos privadas de la ficha" className={`grid min-w-0 gap-2 ${editing ? 'grid-cols-1 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2' : 'grid-cols-2'}`}>
            {additional.map((photo, i) => (
              <PrivatePhoto key={photo.id} establishmentId={establishmentId} token={token} photoId={photo.id} index={i + 2}>
                {editing && onPhotosUpdated && controls(photo, i + 1)}
              </PrivatePhoto>
            ))}
          </ul>
        )}
      </div>
      {(busy || preparing || notice) && <p role="status" className="mt-2 text-xs text-ink-secondary">{busy ? 'Guardando fotos…' : preparing ? 'Preparando vista previa…' : notice}</p>}
      {error && <p role="alert" className="mt-2 text-xs text-status-error">{error}</p>}
    </>
  );
}
