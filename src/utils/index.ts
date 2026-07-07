import { createHash, randomBytes } from 'crypto';

/**
 * Generates a random nonce for OpenID Connect requests.
 * Gera um nonce aleatório para requisições OpenID Connect.
 */
export function generateNonce(): string {
  return randomBytes(16).toString('hex');
}

/**
 * Generates a random state for CSRF protection.
 * Gera um state aleatório para proteção contra CSRF.
 */
export function generateState(): string {
  return randomBytes(16).toString('hex');
}

/**
 * Generates a PKCE code verifier (RFC 7636).
 * Gera um verificador de código PKCE (RFC 7636).
 */
export function generateCodeVerifier(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * Derives the PKCE code challenge from a code verifier using S256 (RFC 7636).
 * Deriva o desafio de código PKCE a partir de um verificador usando S256 (RFC 7636).
 */
export function generateCodeChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

/**
 * Encodes a string as base64url (no padding).
 * Codifica uma string em base64url (sem padding).
 */
export function base64URLEncode(str: string): string {
  return Buffer.from(str).toString('base64url');
}

/**
 * Encodes a string as standard base64 with padding, as required by
 * HTTP Basic authentication (RFC 7617).
 * Codifica uma string em base64 padrão com padding, conforme exigido
 * pela autenticação HTTP Basic (RFC 7617).
 */
export function base64Encode(str: string): string {
  return Buffer.from(str).toString('base64');
}
