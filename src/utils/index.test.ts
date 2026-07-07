import { describe, it, expect } from 'vitest';
import {
  generateNonce,
  generateState,
  generateCodeVerifier,
  generateCodeChallenge,
  base64URLEncode,
  base64Encode
} from './index';

describe('generateNonce / generateState', () => {
  it('generates 32-char hex strings', () => {
    expect(generateNonce()).toMatch(/^[a-f0-9]{32}$/);
    expect(generateState()).toMatch(/^[a-f0-9]{32}$/);
  });

  it('generates unique values', () => {
    expect(generateNonce()).not.toBe(generateNonce());
    expect(generateState()).not.toBe(generateState());
  });
});

describe('generateCodeVerifier', () => {
  it('generates a 43-char base64url string (32 random bytes)', () => {
    expect(generateCodeVerifier()).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
});

describe('generateCodeChallenge', () => {
  it('derives the S256 challenge from RFC 7636 appendix B test vector', () => {
    expect(generateCodeChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'
    );
  });

  it('produces base64url output without padding', () => {
    const challenge = generateCodeChallenge(generateCodeVerifier());
    expect(challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
});

describe('base64URLEncode', () => {
  it('encodes without padding and with url-safe alphabet', () => {
    expect(base64URLEncode('client:secret')).toBe('Y2xpZW50OnNlY3JldA');
    expect(base64URLEncode('a?b>c')).not.toContain('+');
    expect(base64URLEncode('a?b>c')).not.toContain('/');
    expect(base64URLEncode('a?b>c')).not.toContain('=');
  });
});

describe('base64Encode', () => {
  it('encodes as standard base64 with padding (RFC 7617 Basic auth)', () => {
    expect(base64Encode('client:secret')).toBe('Y2xpZW50OnNlY3JldA==');
  });
});
