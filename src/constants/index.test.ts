import { describe, it, expect } from 'vitest';
import { hasMinimumLevel, parseConfiabilidadeId, getSeloInfo, SELOS } from './index';

describe('hasMinimumLevel', () => {
  it('compares levels', () => {
    expect(hasMinimumLevel('gold', 'silver')).toBe(true);
    expect(hasMinimumLevel('silver', 'silver')).toBe(true);
    expect(hasMinimumLevel('bronze', 'silver')).toBe(false);
  });

  it('is false for unknown or missing levels', () => {
    expect(hasMinimumLevel(undefined, 'bronze')).toBe(false);
    expect(hasMinimumLevel('platinum', 'bronze')).toBe(false);
    expect(hasMinimumLevel('constructor', 'bronze')).toBe(false);
  });
});

describe('parseConfiabilidadeId / getSeloInfo', () => {
  it('reads both the API ("101 (kba_previdencia)") and id_token ("801") formats', () => {
    expect(parseConfiabilidadeId('101 (kba_previdencia)')).toBe(101);
    expect(parseConfiabilidadeId('801')).toBe(801);
    expect(parseConfiabilidadeId(901)).toBe(901);
    expect(parseConfiabilidadeId('abc')).toBeUndefined();
  });

  it('looks up the catalog', () => {
    expect(getSeloInfo('801')).toEqual({ id: 801, nome: 'certificado_digital', nivel: 'gold' });
    expect(getSeloInfo('301 (servidor_publico)')?.descontinuado).toBe(true);
    expect(getSeloInfo('999')).toBeUndefined();
    expect(Object.isFrozen(SELOS)).toBe(true);
  });
});
