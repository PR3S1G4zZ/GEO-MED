import { describe, expect, it } from 'vitest';
import { isTokenExpired, tokenExpiresAtMs } from './session';

function makeToken(exp?: number): string {
  const encode = (value: object) =>
    btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${encode({ alg: 'HS256' })}.${encode(exp === undefined ? { sub: 'u' } : { exp })}.firma`;
}

describe('sesión JWT', () => {
  it('lee el vencimiento del token', () => {
    expect(tokenExpiresAtMs(makeToken(1_800_000_000))).toBe(1_800_000_000_000);
  });

  it('marca como vencido un token pasado y como vigente uno futuro', () => {
    const now = 1_800_000_000_000;
    expect(isTokenExpired(makeToken(1_799_999_999), now)).toBe(true);
    expect(isTokenExpired(makeToken(1_800_000_001), now)).toBe(false);
  });

  it('no declara vencido un token ilegible o sin exp: decide el servidor', () => {
    expect(isTokenExpired('token-de-prueba')).toBe(false);
    expect(isTokenExpired(makeToken())).toBe(false);
    expect(isTokenExpired('a.%%%.c')).toBe(false);
  });
});
