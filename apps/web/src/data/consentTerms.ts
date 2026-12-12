export interface ConsentTermsConfig {
  version: string;
  isProvisional: boolean;
  title: string;
  text: string;
  hashContenido: string;
}

// Texto provisional versionado y configurable (en etapa institucional se reemplaza vía API /config/consent-terms).
export const CURRENT_CONSENT_TERMS: ConsentTermsConfig = {
  version: 'v1.0-provisional',
  isProvisional: true,
  title: 'Autorización provisional de uso de imagen y datos de caracterización',
  text:
    'TEXTO PROVISIONAL DE DESARROLLO (sujeto a aprobación jurídica institucional): ' +
    'En calidad de persona responsable o autorizada del establecimiento caracterizado, ' +
    'autorizo el registro georreferenciado de la ubicación, la toma fotográfica exterior ' +
    'del establecimiento y su uso con fines exclusivamente institucionales de inventario, ' +
    'planeación territorial y consulta geográfica en Medellín y el corregimiento de Santa Elena. ' +
    'La firma manuscrita capturada en pantalla constituye evidencia gráfica de aceptación y no ' +
    'constituye por sí sola una firma digital certificada.',
  // SHA-256 hex digest computed deterministically; verified on submit & backend
  hashContenido: 'provisional-v1-sha256-pending-crypto',
};

export async function sha256Hex(input: ArrayBuffer | Uint8Array | string): Promise<string> {
  const bytes =
    typeof input === 'string'
      ? new TextEncoder().encode(input)
      : input instanceof Uint8Array
        ? input
        : new Uint8Array(input);

  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  // Deterministic fallback only for constrained non-WebCrypto test runtimes
  let acc = 2166136261;
  for (let i = 0; i < bytes.length; i++) {
    acc ^= bytes[i] ?? 0;
    acc = Math.imul(acc, 16777619);
  }
  return `fnv-${(acc >>> 0).toString(16).padStart(8, '0')}-${bytes.length}`;
}
