export const SESSION_EXPIRED_MESSAGE =
  'Tu sesión venció. Inicia sesión de nuevo; tus registros siguen guardados en este dispositivo.';

export function tokenExpiresAtMs(token: string): number | null {
  const payload = token.split('.')[1];
  if (!payload) return null;
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='))) as { exp?: unknown };
    return typeof claims.exp === 'number' ? claims.exp * 1000 : null;
  } catch {
    return null;
  }
}

// A token without a readable exp is treated as valid; the server stays the authority.
export function isTokenExpired(token: string, now = Date.now()): boolean {
  const expiresAt = tokenExpiresAtMs(token);
  return expiresAt !== null && expiresAt <= now;
}
