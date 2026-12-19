import { useEffect, useState } from 'react';
import { ApiError, apiClient } from '../../services/apiClient';

interface Props {
  recordId: string;
  token: string;
}

export function ClosingSignatureEvidence(props: Props) {
  return <Evidence key={JSON.stringify([props.recordId, props.token])} {...props} />;
}

function Evidence({ recordId, token }: Props) {
  const [status, setStatus] = useState<'checking' | 'present' | 'absent' | 'error'>('checking');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    apiClient.fetchClosingSignatureStatus(recordId, token, controller.signal)
      .then(({ tiene_firma }) => {
        if (!controller.signal.aborted) setStatus(tiene_firma ? 'present' : 'absent');
      }).catch((error: unknown) => {
        if (!controller.signal.aborted) setStatus(error instanceof ApiError && error.status === 404 ? 'absent' : 'error');
      });
    return () => controller.abort();
  }, [recordId, token]);

  if (status === 'absent') return null;
  if (status !== 'present') return <p role="status" className="text-xs text-ink-secondary">
    {status === 'checking' ? 'Consultando el cierre de la ficha…' : 'No se pudo comprobar la firma del cierre.'}
  </p>;

  return <section aria-label="Autorizaciones y firma de la ficha" className="space-y-2 rounded-xl border border-border-subtle bg-canvas p-3">
    <p className="text-sm font-semibold">Firma de cierre registrada</p>
    <p className="text-xs text-ink-secondary">Tratamiento de datos y uso de imagen autorizados. Evidencia privada.</p>
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
      className="min-h-11 rounded-lg border border-border-strong bg-surface px-3 text-xs font-semibold">
      {open ? 'Ocultar firma del cierre' : 'Ver firma del cierre'}
    </button>
    {open && <Signature recordId={recordId} token={token} />}
  </section>;
}

function Signature({ recordId, token }: Props) {
  const [src, setSrc] = useState<string>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let url: string | undefined;
    apiClient.fetchClosingSignature(recordId, token, controller.signal).then((blob) => {
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(blob);
      setSrc(url);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [recordId, token]);
  if (failed) return <p role="status">No se pudo cargar la firma del cierre.</p>;
  return src
    ? <img src={src} alt="Firma de las autorizaciones del punto" className="h-36 w-full rounded-lg border border-border-subtle bg-surface object-contain" />
    : <p role="status">Cargando firma privada…</p>;
}
