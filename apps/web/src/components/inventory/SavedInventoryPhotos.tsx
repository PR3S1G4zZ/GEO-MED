import { useEffect, useState } from 'react';
import { apiClient } from '../../services/apiClient';
import type { InventoryPrivatePhoto } from '../../types/sync';

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function SavedPhoto({ id, photoId, token, index }: { id: string; photoId: string; token: string; index: number }) {
  const [photo, setPhoto] = useState<{ token: string; url?: string } | null>(null);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let url: string | undefined;
    setBroken(false);
    apiClient.fetchPrivateInventoryPhoto(id, photoId, token, controller.signal).then((blob) => {
      if (controller.signal.aborted) return;
      if (!blob.size || !IMAGE_TYPES.has(blob.type)) {
        setPhoto({ token });
        return;
      }
      url = URL.createObjectURL(blob);
      setPhoto({ token, url });
    }).catch(() => {
      if (!controller.signal.aborted) setPhoto({ token });
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, photoId, token]);

  const label = index === 0 ? 'Foto de portada' : `Foto ${index + 1}`;
  const visible = photo?.token === token ? photo : null;
  return (
    <li className={index === 0 ? 'col-span-2' : 'min-w-0'}>
      <figure className="overflow-hidden rounded-xl border border-border-subtle bg-muted">
        {visible?.url && !broken ? (
          <img src={visible.url} alt={label} onError={() => setBroken(true)}
            className={index === 0 ? 'aspect-[2/1] max-h-64 w-full object-contain' : 'aspect-[4/3] w-full object-cover'} />
        ) : (
          <p className="p-3 text-xs text-ink-secondary">
            {!visible ? `Cargando ${label.toLowerCase()}…` : `No se pudo abrir: ${label.toLowerCase()}.`}
          </p>
        )}
      </figure>
    </li>
  );
}

export function SavedInventoryPhotos({ recordId, token, photos }: { recordId: string; token: string; photos?: InventoryPrivatePhoto[] }) {
  if (!photos?.length) return null;
  const ordered = [...photos].sort((a, b) => a.orden - b.orden);
  return (
    <section aria-label="Fotografías privadas de la ficha" className="space-y-2">
      <h4 className="text-sm font-semibold text-ink-primary">Fotos del punto</h4>
      <ul className="grid grid-cols-2 gap-2">
        {ordered.map(({ id: photoId }, index) => <SavedPhoto key={photoId} id={recordId} photoId={photoId} token={token} index={index} />)}
      </ul>
    </section>
  );
}
