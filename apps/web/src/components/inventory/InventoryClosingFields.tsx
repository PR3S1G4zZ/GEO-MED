import { SignaturePad } from '../form/SignaturePad';
import type { InventoryClosingAuthorization, InventoryClosingPolicy } from '../../types/inventory';

export type ActiveClosingPolicy = InventoryClosingPolicy & {
  habilitado: true;
  modo: 'prueba' | 'oficial';
  version_terminos: string;
  texto: string;
};

export function getActiveClosingPolicy(policy?: InventoryClosingPolicy): ActiveClosingPolicy | null {
  if (
    policy?.habilitado &&
    (policy.modo === 'prueba' || policy.modo === 'oficial') &&
    policy.version_terminos?.trim() &&
    policy.texto?.trim()
  ) return policy as ActiveClosingPolicy;
  return null;
}

export function isClosingComplete(value: InventoryClosingAuthorization | null): value is InventoryClosingAuthorization {
  return Boolean(value?.autoriza_datos && value.autoriza_imagen && value.firma_data_url);
}

interface Props {
  policy: ActiveClosingPolicy | null;
  value: InventoryClosingAuthorization | null;
  onChange: (value: InventoryClosingAuthorization) => void;
  error?: string;
}

export function InventoryClosingFields({ policy, value, onChange, error }: Props) {
  const bothAccepted = Boolean(value?.autoriza_datos && value.autoriza_imagen);
  const answers = [
    ['autoriza_datos', 'Autorización de tratamiento de datos'],
    ['autoriza_imagen', 'Autorización de uso de imagen'],
  ] as const;

  return (
    <div className="space-y-3">
      {!policy ? (
        <p className="rounded-lg bg-muted p-3 text-sm text-ink-secondary">
          La firma no está habilitada hasta contar con la autorización institucional. Puedes guardar un borrador.
        </p>
      ) : (
        <>
          {policy.modo === 'prueba' && (
            <p className="rounded-lg bg-muted p-3 text-sm text-ink-secondary">
              Modo de prueba. No uses datos ni firmas reales.
            </p>
          )}
          <details className="rounded-lg border border-border-subtle p-3">
            <summary className="cursor-pointer text-sm font-semibold text-ink-primary">
              Texto de autorización
            </summary>
            <p className="mt-2 whitespace-pre-line text-sm text-ink-secondary">{policy.texto}</p>
          </details>
        </>
      )}
      {answers.map(([key, label]) => (
        <label key={key} className="flex min-h-11 items-start gap-3 rounded-xl border border-border-subtle bg-canvas/60 p-3">
          <input
            type="checkbox"
            aria-required="true"
            aria-invalid={Boolean(error && !value?.[key])}
            checked={Boolean(value?.[key])}
            disabled={!policy}
            onChange={(event) => {
              if (!policy) return;
              onChange({
                autoriza_datos: value?.autoriza_datos ?? false,
                autoriza_imagen: value?.autoriza_imagen ?? false,
                [key]: event.target.checked,
                firma_data_url: '',
                version_terminos: policy.version_terminos,
              });
            }}
            className="mt-0.5 h-5 w-5 shrink-0 rounded accent-accent"
          />
          <span className="text-sm font-semibold text-ink-primary">{label} <span aria-hidden="true">*</span></span>
        </label>
      ))}
      <p className="text-sm font-semibold text-ink-primary">Firma <span aria-hidden="true">*</span></p>
      {policy && value && bothAccepted ? (
        <SignaturePad
          ariaLabel="Área de firma"
          clearLabel="Borrar firma"
          helperText="Dibuja la firma con el dedo, el lápiz o el mouse."
          onChange={({ hasSignature, previewUrl }) => {
            onChange({ ...value, firma_data_url: hasSignature ? previewUrl ?? '' : '' });
          }}
        />
      ) : (
        <p className="rounded-lg bg-muted p-3 text-sm text-ink-secondary">
          La firma se habilita al aceptar ambas autorizaciones.
        </p>
      )}
      {error && <p role="alert" className="text-sm font-semibold text-status-error">{error}</p>}
    </div>
  );
}
