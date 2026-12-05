import { createPublicKey, verify as cryptoVerify } from 'crypto';
import type { JsonWebKey } from 'crypto';
import { GovBRAuthError } from '../errors';

/**
 * A JSON Web Key as published by the GOV.BR /jwk endpoint.
 * Uma JSON Web Key conforme publicada pelo endpoint /jwk do GOV.BR.
 */
export interface Jwk extends JsonWebKey {
  kid?: string;
  alg?: string;
  use?: string;
}

/**
 * Response of the GOV.BR /jwk endpoint.
 * Resposta do endpoint /jwk do GOV.BR.
 */
export interface JwkSet {
  keys: Jwk[];
}

interface JwtHeader {
  alg?: string;
  kid?: string;
  typ?: string;
}

interface DecodedJwt {
  header: JwtHeader;
  payload: Record<string, unknown>;
  signingInput: string;
  signature: Buffer;
}

function invalid(message: string): GovBRAuthError {
  return new GovBRAuthError(message, 'INVALID_ID_TOKEN');
}

function parseSegment(segment: string, name: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new Error('not an object');
    }
    return parsed as Record<string, unknown>;
  } catch {
    throw invalid(`Malformed JWT ${name}`);
  }
}

function decode(token: string): DecodedJwt {
  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((p) => p.length === 0)) {
    throw invalid('Malformed JWT: expected three dot-separated segments');
  }
  const [headerB64, payloadB64, signatureB64] = parts as [string, string, string];

  return {
    header: parseSegment(headerB64, 'header') as JwtHeader,
    payload: parseSegment(payloadB64, 'payload'),
    signingInput: `${headerB64}.${payloadB64}`,
    signature: Buffer.from(signatureB64, 'base64url')
  };
}

/**
 * Decodes a JWT payload WITHOUT verifying its signature. Use only for tokens
 * you already trust (e.g. an access token you just received from the token
 * endpoint over TLS). For the id_token, use verifyIdToken.
 *
 * Decodifica o payload de um JWT SEM verificar a assinatura. Use apenas para
 * tokens já confiáveis (ex: um access token recém-recebido do endpoint de
 * token via TLS). Para o id_token, use verifyIdToken.
 */
export function decodeJwtPayload<T = Record<string, unknown>>(token: string): T {
  return decode(token).payload as T;
}

/**
 * Selects the key that matches the token header (kid, RS256).
 * Seleciona a chave correspondente ao header do token (kid, RS256).
 */
export function findSigningKey(jwks: JwkSet, kid: string | undefined): Jwk | undefined {
  const candidates = jwks.keys.filter(
    (k) => k.kty === 'RSA' && (k.alg === undefined || k.alg === 'RS256') && k.use !== 'enc'
  );
  if (kid !== undefined) {
    return candidates.find((k) => k.kid === kid);
  }
  return candidates.length === 1 ? candidates[0] : undefined;
}

export interface ClaimExpectations {
  issuer: string;
  audience: string;
  nonce: string;
  clockTolerance: number;
  now: number;
}

function normalizeIssuer(iss: string): string {
  return iss.endsWith('/') ? iss.slice(0, -1) : iss;
}

/**
 * Header of an id_token, needed to pick the verification key.
 * Header de um id_token, necessário para escolher a chave de verificação.
 */
export function readHeader(token: string): JwtHeader {
  return decode(token).header;
}

/**
 * Verifies the RS256 signature and the standard OIDC claims (iss, aud, exp,
 * iat, nbf, nonce) of an id_token. Returns the payload on success and throws
 * GovBRAuthError('INVALID_ID_TOKEN') otherwise.
 *
 * Verifica a assinatura RS256 e as claims padrão OIDC (iss, aud, exp, iat,
 * nbf, nonce) de um id_token. Retorna o payload em caso de sucesso e lança
 * GovBRAuthError('INVALID_ID_TOKEN') caso contrário.
 */
export function verifyJwt(
  token: string,
  key: Jwk,
  expected: ClaimExpectations
): Record<string, unknown> {
  const { header, payload, signingInput, signature } = decode(token);

  if (header.alg !== 'RS256') {
    throw invalid(`Unsupported id_token algorithm: ${String(header.alg)}`);
  }

  let valid = false;
  try {
    const publicKey = createPublicKey({ key, format: 'jwk' });
    valid = cryptoVerify('sha256', Buffer.from(signingInput), publicKey, signature);
  } catch {
    valid = false;
  }
  if (!valid) {
    throw invalid('Invalid id_token signature');
  }

  const { iss, aud, azp, sub, exp, iat, nbf, nonce } = payload;
  const { now, clockTolerance } = expected;

  if (typeof iss !== 'string' || normalizeIssuer(iss) !== normalizeIssuer(expected.issuer)) {
    throw invalid(`Unexpected id_token issuer: ${String(iss)}`);
  }

  const audiences = Array.isArray(aud) ? aud : [aud];
  if (!audiences.includes(expected.audience)) {
    throw invalid('id_token audience does not match');
  }
  // OIDC Core 3.1.3.7: with several audiences (or when present), azp must be the client
  if ((audiences.length > 1 || azp !== undefined) && azp !== expected.audience) {
    throw invalid('id_token azp does not match');
  }

  if (typeof sub !== 'string' || sub.length === 0) {
    throw invalid('id_token is missing sub');
  }

  if (typeof exp !== 'number') {
    throw invalid('id_token is missing exp');
  }
  if (now - clockTolerance >= exp) {
    throw invalid('id_token has expired');
  }
  if (typeof iat === 'number' && iat > now + clockTolerance) {
    throw invalid('id_token was issued in the future (check the server clock)');
  }
  if (typeof nbf === 'number' && nbf > now + clockTolerance) {
    throw invalid('id_token is not yet valid (check the server clock)');
  }

  if (nonce !== expected.nonce) {
    throw invalid('id_token nonce does not match');
  }

  return payload;
}
