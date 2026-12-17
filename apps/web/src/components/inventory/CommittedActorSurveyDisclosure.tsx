import { useEffect, useId, useState } from 'react';
import { ApiError, apiClient, type CommittedActorSurvey } from '../../services/apiClient';
import { ACTOR_DOCUMENT_TYPES } from '../../types/inventory';

const dimensions = [
  'Organización', 'Guianza y narrativa', 'Itinerario y tiempos', 'Experiencias',
  'Accesibilidad e inclusión', 'Seguridad', 'Sostenibilidad', 'Servicios',
];

interface Props { recordId: string; token: string; showSignatureFirst?: boolean }

export function CommittedActorSurveyDisclosure(props: Props) {
  // Switching the record or authorization destroys any opened private evidence.
  return <ActorSurveyDisclosureContent key={JSON.stringify([props.recordId, props.token])} {...props} />;
}

function ActorSurveyDisclosureContent({ recordId, token, showSignatureFirst }: Props) {
  const titleId = useId();
  const [open, setOpen] = useState(false);
  return (
    <section aria-labelledby={titleId} className="rounded-xl border border-border-subtle bg-canvas p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={titleId} className="text-sm font-semibold text-ink-primary">Encuesta del actor</h3>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="min-h-11 px-2 text-xs font-semibold text-accent">
          {open ? 'Ocultar encuesta' : 'Ver encuesta guardada'}
        </button>
      </div>
      {showSignatureFirst && <SignatureStatus recordId={recordId} token={token} />}
      {open && <SavedSurvey recordId={recordId} token={token} showSignatureFirst={showSignatureFirst} />}
    </section>
  );
}

function SavedSurvey({ recordId, token, showSignatureFirst }: Props) {
  const [survey, setSurvey] = useState<CommittedActorSurvey | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    apiClient.fetchCommittedActorSurvey(recordId, token, controller.signal).then((value) => {
      if (!controller.signal.aborted) setSurvey(value);
    }).catch((err: unknown) => {
      if (controller.signal.aborted) return;
      if (err instanceof ApiError && err.status === 404) setProblem('No hay una encuesta guardada para esta ficha.');
      else if (err instanceof ApiError && err.status === 403) setProblem('No tienes permiso para consultar esta encuesta.');
      else setProblem('No se pudo consultar la encuesta. Cierra el detalle e inténtalo de nuevo.');
    });
    return () => controller.abort();
  }, [recordId, token]);

  if (problem) return <p className="text-xs text-ink-secondary" role="status">{problem}</p>;
  if (!survey) return <p className="text-xs text-ink-secondary" role="status">Consultando encuesta privada…</p>;

  const docLabel = ACTOR_DOCUMENT_TYPES.find(([doc]) => doc === survey.tipo_documento)?.[1] ?? survey.tipo_documento;
  const labelValue = (label: string, value: string | number) => (
    <div key={label} className="min-w-0 break-words">
      <dt className="text-ink-secondary">{label}</dt>
      <dd className="font-semibold text-ink-primary">{value}</dd>
    </div>
  );
  return (
    <div className="space-y-3 text-xs">
      <p className="font-semibold text-ink-primary">
        Promedio: {survey.promedio.toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / 5
      </p>
      <dl className="grid gap-2 sm:grid-cols-2">
        {labelValue('Tipo de actor', survey.tipo_actor)}
        {labelValue('Nombre', survey.nombre)}
        {labelValue('Tipo de documento', docLabel)}
        {labelValue('Número de documento', survey.numero_documento)}
        {survey.respuestas.map((score, i) => labelValue(dimensions[i] ?? `Criterio ${i + 1}`, `${score} / 5`))}
        {labelValue('Valoración global', `${survey.valoracion_global} / 5`)}
        {labelValue('Recomendación', `${survey.recomendacion} / 5`)}
        {labelValue('¿Qué fue lo mejor del recorrido?', survey.mejor_parte || 'Sin respuesta')}
        {labelValue('¿Qué mejoraría?', survey.mejoraria || 'Sin respuesta')}
        {labelValue('Sugerencias', survey.sugerencias || 'Sin respuesta')}
        {labelValue('Autorización de datos', survey.autoriza_datos ? 'Sí' : 'No')}
        {labelValue('Autorización de imagen', survey.autoriza_imagen ? 'Sí' : 'No')}
      </dl>
      {!showSignatureFirst && (survey.tiene_firma
        ? <SignatureControl recordId={recordId} token={token} />
        : <p className="text-ink-secondary">Sin firma registrada.</p>)}
    </div>
  );
}

function SignatureStatus({ recordId, token }: Props) {
  const [state, setState] = useState<'loading' | 'signed' | 'unsigned' | 'absent' | 'error'>('loading');
  useEffect(() => {
    const controller = new AbortController();
    apiClient.fetchActorSignatureStatus(recordId, token, controller.signal).then(({ tiene_firma }) => {
      if (!controller.signal.aborted) setState(tiene_firma ? 'signed' : 'unsigned');
    }).catch((err: unknown) => {
      if (!controller.signal.aborted) setState(err instanceof ApiError && err.status === 404 ? 'absent' : 'error');
    });
    return () => controller.abort();
  }, [recordId, token]);

  if (state === 'signed') return <SignatureControl recordId={recordId} token={token} />;
  const message = state === 'loading' ? 'Consultando si la ficha tiene firma…'
    : state === 'absent' ? 'Aún no hay encuesta guardada.'
    : state === 'unsigned' ? 'Encuesta guardada sin firma registrada.'
    : 'No se pudo comprobar la firma.';
  return <p className="mb-2 text-xs text-ink-secondary" role="status">{message}</p>;
}

function SignatureControl({ recordId, token }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-border-subtle p-3 text-xs">
      <div>
        <p className="font-semibold text-ink-primary">Firma registrada</p>
        <p className="text-ink-secondary">Privada. El trazo solo se muestra al abrirlo.</p>
      </div>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="min-h-11 rounded-lg border border-border-strong bg-surface px-3 font-semibold">
        {open ? 'Ocultar firma de la encuesta' : 'Ver firma de la encuesta'}
      </button>
      {open && <div className="basis-full"><StoredSignature recordId={recordId} token={token} /></div>}
    </div>
  );
}

function StoredSignature({ recordId, token }: Props) {
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let objectURL: string | undefined;
    apiClient.fetchCommittedActorSignature(recordId, token, controller.signal).then((blob) => {
      if (!controller.signal.aborted) {
        objectURL = URL.createObjectURL(blob);
        setSrc(objectURL);
      }
    }).catch(() => {
      if (!controller.signal.aborted) setError(true);
    });
    return () => {
      controller.abort();
      if (objectURL) URL.revokeObjectURL(objectURL);
    };
  }, [recordId, token]);

  if (error) return <p role="status">No se pudo cargar la firma de la encuesta.</p>;
  return src
    ? <img src={src} alt="Firma de la encuesta del actor" className="h-36 w-full rounded-lg border border-border-subtle bg-surface object-contain" />
    : <p role="status">Cargando firma privada…</p>;
}
