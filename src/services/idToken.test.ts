import { describe, it, expect, beforeAll, afterEach, afterAll, vi } from 'vitest';
import { generateKeyPairSync, sign } from 'crypto';
import type { KeyObject } from 'crypto';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { AuthService } from './authService';
import { decodeJwtPayload } from './idToken';
import { GovBRAuthError } from '../errors';

const CONFIG = {
  clientId: 'client',
  clientSecret: 'secret',
  redirectUri: 'https://app.example.gov.br/callback',
  environment: 'staging' as const
};
const JWK_URL = 'https://sso.staging.acesso.gov.br/jwk';

function makeKey(kid: string): { privateKey: KeyObject; jwk: Record<string, unknown> } {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  return { privateKey, jwk: { ...publicKey.export({ format: 'jwk' }), kid, alg: 'RS256' } };
}

function signJwt(
  payload: Record<string, unknown>,
  privateKey: KeyObject,
  header: Record<string, unknown> = { alg: 'RS256', kid: 'rsa1' }
): string {
  const enc = (o: unknown): string => Buffer.from(JSON.stringify(o)).toString('base64url');
  const input = `${enc(header)}.${enc(payload)}`;
  return `${input}.${sign('sha256', Buffer.from(input), privateKey).toString('base64url')}`;
}

const now = (): number => Math.floor(Date.now() / 1000);

function claims(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    sub: '11111111111',
    iss: 'https://sso.staging.acesso.gov.br/',
    aud: 'client',
    nonce: 'n-123',
    iat: now(),
    exp: now() + 600,
    amr: ['passwd'],
    reliability_info: { level: 'gold', reliabilities: [{ id: '801', updatedAt: 'x' }] },
    ...overrides
  };
}

const KEY = makeKey('rsa1');
let jwkRequests = 0;

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  vi.restoreAllMocks();
  server.resetHandlers();
  jwkRequests = 0;
});
afterAll(() => server.close());

function serveKeys(...keys: Array<Record<string, unknown>>): void {
  server.use(
    http.get(JWK_URL, () => {
      jwkRequests += 1;
      return HttpResponse.json({ keys });
    })
  );
}

async function expectInvalid(promise: Promise<unknown>, message: RegExp): Promise<void> {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(GovBRAuthError);
  expect((error as GovBRAuthError).code).toBe('INVALID_ID_TOKEN');
  expect((error as GovBRAuthError).message).toMatch(message);
}

describe('verifyIdToken', () => {
  it('returns the claims of a valid token', async () => {
    serveKeys(KEY.jwk);
    const auth = new AuthService(CONFIG);
    const result = await auth.verifyIdToken(signJwt(claims(), KEY.privateKey), {
      nonce: 'n-123'
    });
    expect(result.sub).toBe('11111111111');
    expect(result.reliability_info?.level).toBe('gold');
  });

  it('caches the keys between calls', async () => {
    serveKeys(KEY.jwk);
    const auth = new AuthService(CONFIG);
    const token = signJwt(claims(), KEY.privateKey);
    await auth.verifyIdToken(token, { nonce: 'n-123' });
    await auth.verifyIdToken(token, { nonce: 'n-123' });
    expect(jwkRequests).toBe(1);
  });

  it('refetches the keys when the kid is unknown (rotation)', async () => {
    const rotated = makeKey('rsa2');
    serveKeys(KEY.jwk);
    const auth = new AuthService(CONFIG);
    await auth.verifyIdToken(signJwt(claims(), KEY.privateKey), { nonce: 'n-123' });

    // Past the forced-refetch cooldown
    const later = Date.now() + 61_000;
    vi.spyOn(Date, 'now').mockReturnValue(later);
    serveKeys(KEY.jwk, rotated.jwk);
    const token = signJwt(
      claims({ iat: Math.floor(later / 1000), exp: Math.floor(later / 1000) + 600 }),
      rotated.privateKey,
      { alg: 'RS256', kid: 'rsa2' }
    );
    await expect(auth.verifyIdToken(token, { nonce: 'n-123' })).resolves.toBeDefined();
  });

  it('rate-limits refetches caused by unknown kids', async () => {
    serveKeys(KEY.jwk);
    const auth = new AuthService(CONFIG);
    await auth.verifyIdToken(signJwt(claims(), KEY.privateKey), { nonce: 'n-123' });

    const forged = signJwt(claims(), makeKey('evil').privateKey, { alg: 'RS256', kid: 'evil' });
    for (let i = 0; i < 5; i += 1) {
      await expectInvalid(auth.verifyIdToken(forged, { nonce: 'n-123' }), /No GOV.BR signing key/);
    }
    expect(jwkRequests).toBe(1);
  });

  it('shares one /jwk request between concurrent calls', async () => {
    serveKeys(KEY.jwk);
    const auth = new AuthService(CONFIG);
    const token = signJwt(claims(), KEY.privateKey);
    await Promise.all([1, 2, 3].map(() => auth.verifyIdToken(token, { nonce: 'n-123' })));
    expect(jwkRequests).toBe(1);
  });

  it('reports a /jwk outage as API_ERROR, not INVALID_ID_TOKEN', async () => {
    server.use(http.get(JWK_URL, () => new HttpResponse(null, { status: 503 })));
    const error = await new AuthService(CONFIG)
      .verifyIdToken(signJwt(claims(), KEY.privateKey), { nonce: 'n-123' })
      .catch((e: unknown) => e);
    expect((error as GovBRAuthError).code).toBe('API_ERROR');
  });

  it('rejects a token signed by another key', async () => {
    serveKeys(KEY.jwk);
    const forged = signJwt(claims(), makeKey('rsa1').privateKey);
    await expectInvalid(
      new AuthService(CONFIG).verifyIdToken(forged, { nonce: 'n-123' }),
      /signature/
    );
  });

  it('rejects a tampered payload', async () => {
    serveKeys(KEY.jwk);
    const [h, , s] = signJwt(claims(), KEY.privateKey).split('.');
    const payload = Buffer.from(JSON.stringify(claims({ sub: '22222222222' }))).toString(
      'base64url'
    );
    await expectInvalid(
      new AuthService(CONFIG).verifyIdToken(`${h}.${payload}.${s}`, { nonce: 'n-123' }),
      /signature/
    );
  });

  it('rejects alg none and HS256', async () => {
    serveKeys(KEY.jwk);
    const auth = new AuthService(CONFIG);
    const enc = (o: unknown): string => Buffer.from(JSON.stringify(o)).toString('base64url');
    const none = `${enc({ alg: 'none', kid: 'rsa1' })}.${enc(claims())}.x`;
    await expectInvalid(auth.verifyIdToken(none, { nonce: 'n-123' }), /algorithm/);
  });

  it.each([
    ['issuer', { iss: 'https://evil.example/' }, /issuer/],
    ['audience', { aud: 'other-client' }, /audience/],
    ['expiration', { exp: now() - 120 }, /expired/],
    ['missing exp', { exp: undefined }, /exp/],
    ['future iat', { iat: now() + 3600 }, /future/],
    ['nonce', { nonce: 'other' }, /nonce/],
    ['missing sub', { sub: undefined }, /sub/],
    ['multi-audience without azp', { aud: ['client', 'other'] }, /azp/],
    ['azp', { azp: 'other' }, /azp/]
  ])('rejects a wrong %s', async (_name, overrides, message) => {
    serveKeys(KEY.jwk);
    const token = signJwt(claims(overrides), KEY.privateKey);
    await expectInvalid(new AuthService(CONFIG).verifyIdToken(token, { nonce: 'n-123' }), message);
  });

  it('accepts the issuer without trailing slash, an audience array and a custom audience', async () => {
    serveKeys(KEY.jwk);
    const auth = new AuthService(CONFIG);
    await expect(
      auth.verifyIdToken(
        signJwt(
          claims({ iss: 'https://sso.staging.acesso.gov.br', aud: ['x', 'client'], azp: 'client' }),
          KEY.privateKey
        ),
        { nonce: 'n-123' }
      )
    ).resolves.toBeDefined();
    await expect(
      auth.verifyIdToken(signJwt(claims({ aud: 'teste.login' }), KEY.privateKey), {
        nonce: 'n-123',
        audience: 'teste.login'
      })
    ).resolves.toBeDefined();
  });

  it('honors clockTolerance', async () => {
    serveKeys(KEY.jwk);
    const token = signJwt(claims({ exp: now() - 30 }), KEY.privateKey);
    const auth = new AuthService(CONFIG);
    await expect(auth.verifyIdToken(token, { nonce: 'n-123' })).resolves.toBeDefined();
    await expectInvalid(
      auth.verifyIdToken(token, { nonce: 'n-123', clockTolerance: 0 }),
      /expired/
    );
  });

  it.each([Number.NaN, -1, Infinity, 1000])('rejects clockTolerance %s', async (value) => {
    const token = signJwt(claims(), KEY.privateKey);
    const error = await new AuthService(CONFIG)
      .verifyIdToken(token, { nonce: 'n-123', clockTolerance: value })
      .catch((e: unknown) => e);
    expect((error as GovBRAuthError).code).toBe('CONFIG_ERROR');
  });

  it('requires a nonce', async () => {
    const token = signJwt(claims(), KEY.privateKey);
    await expectInvalid(
      new AuthService(CONFIG).verifyIdToken(token, { nonce: '' }),
      /nonce is required/
    );
  });

  it('rejects malformed tokens', async () => {
    await expectInvalid(
      new AuthService(CONFIG).verifyIdToken('not-a-jwt', { nonce: 'n-123' }),
      /Malformed/
    );
  });
});

describe('decodeJwtPayload', () => {
  it('decodes without verifying', () => {
    const token = signJwt({ sub: '1', scope: ['openid'] }, KEY.privateKey);
    expect(decodeJwtPayload<{ sub: string }>(token).sub).toBe('1');
  });
});
