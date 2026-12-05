import type { Environment } from '../types';

export const ENDPOINTS = {
  staging: {
    issuer: 'https://sso.staging.acesso.gov.br/',
    authorize: 'https://sso.staging.acesso.gov.br/authorize',
    token: 'https://sso.staging.acesso.gov.br/token',
    jwk: 'https://sso.staging.acesso.gov.br/jwk',
    userinfo: 'https://sso.staging.acesso.gov.br/userinfo',
    logout: 'https://sso.staging.acesso.gov.br/logout',
    confiabilidades: 'https://api.staging.acesso.gov.br/confiabilidades/v3',
    procuracoes: 'https://api.staging.acesso.gov.br/procuracoes/v2'
  },
  production: {
    issuer: 'https://sso.acesso.gov.br/',
    authorize: 'https://sso.acesso.gov.br/authorize',
    token: 'https://sso.acesso.gov.br/token',
    jwk: 'https://sso.acesso.gov.br/jwk',
    userinfo: 'https://sso.acesso.gov.br/userinfo',
    logout: 'https://sso.acesso.gov.br/logout',
    confiabilidades: 'https://api.acesso.gov.br/confiabilidades/v3',
    procuracoes: 'https://api.acesso.gov.br/procuracoes/v2'
  }
} as const;

/**
 * Default scopes per GOV.BR integration guide (roteiro técnico):
 * openid+email+profile+govbr_confiabilidades+govbr_confiabilidades_idtoken
 */
export const DEFAULT_SCOPES = [
  'openid',
  'email',
  'profile',
  'govbr_confiabilidades',
  'govbr_confiabilidades_idtoken'
] as const;

export type Endpoints = (typeof ENDPOINTS)[Environment];
