import { describe, it, expect, beforeAll, afterEach, afterAll } from 'vitest';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { AuthService } from './authService';
import { GovBRAuthError } from '../errors';
import { generateCodeChallenge } from '../utils';
import type { TokenResponse } from '../types';

const CONFIG = {
  clientId: 'client',
  clientSecret: 'secret',
  redirectUri: 'https://app.example.gov.br/callback',
  environment: 'staging' as const
};

const TOKENS: TokenResponse = {
  access_token: 'access-token',
  id_token: 'id-token',
  token_type: 'Bearer',
  expires_in: 3600
};

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('constructor', () => {
  it('throws when required parameters are missing', () => {
    expect(() => new AuthService({ ...CONFIG, clientId: '' })).toThrow(
      'Missing required configuration parameters'
    );
    expect(() => new AuthService({ ...CONFIG, clientSecret: '' })).toThrow();
    expect(() => new AuthService({ ...CONFIG, redirectUri: '' })).toThrow();

    let error: unknown;
    try {
      new AuthService({ ...CONFIG, clientId: '' });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(GovBRAuthError);
    expect((error as GovBRAuthError).code).toBe('CONFIG_ERROR');
  });

  it('defaults to production endpoints', () => {
    const auth = new AuthService({ ...CONFIG, environment: undefined });
    expect(auth.generateAuthorizationUrl().url).toContain('https://sso.acesso.gov.br/authorize');
  });
});

describe('generateAuthorizationUrl', () => {
  it('returns url plus the state, nonce and codeVerifier needed to finish the flow', () => {
    const auth = new AuthService(CONFIG);
    const result = auth.generateAuthorizationUrl();

    const url = new URL(result.url);
    expect(url.origin + url.pathname).toBe('https://sso.staging.acesso.gov.br/authorize');
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('client_id')).toBe('client');
    expect(url.searchParams.get('redirect_uri')).toBe(CONFIG.redirectUri);
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('state')).toBe(result.state);
    expect(url.searchParams.get('nonce')).toBe(result.nonce);
    expect(url.searchParams.get('code_challenge')).toBe(result.codeChallenge);

    expect(result.codeVerifier).toBeDefined();
    expect(generateCodeChallenge(result.codeVerifier as string)).toBe(result.codeChallenge);
  });

  it('uses the default scopes from the GOV.BR integration guide', () => {
    const auth = new AuthService(CONFIG);
    const url = new URL(auth.generateAuthorizationUrl().url);
    expect(url.searchParams.get('scope')).toBe(
      'openid email profile govbr_confiabilidades govbr_confiabilidades_idtoken'
    );
  });

  it('honors custom state, nonce and scopes', () => {
    const auth = new AuthService({ ...CONFIG, scopes: ['openid', 'email'] });
    const result = auth.generateAuthorizationUrl({ state: 'my-state', nonce: 'my-nonce' });

    const url = new URL(result.url);
    expect(result.state).toBe('my-state');
    expect(result.nonce).toBe('my-nonce');
    expect(url.searchParams.get('state')).toBe('my-state');
    expect(url.searchParams.get('nonce')).toBe('my-nonce');
    expect(url.searchParams.get('scope')).toBe('openid email');
  });

  it('does not generate a codeVerifier when a custom codeChallenge is provided', () => {
    const auth = new AuthService(CONFIG);
    const result = auth.generateAuthorizationUrl({ codeChallenge: 'external-challenge' });

    expect(result.codeVerifier).toBeUndefined();
    expect(result.codeChallenge).toBe('external-challenge');
    expect(new URL(result.url).searchParams.get('code_challenge')).toBe('external-challenge');
  });
});

describe('getTokens', () => {
  it('sends standard base64 Basic auth and the form-encoded grant', async () => {
    let authorization: string | null = null;
    let contentType: string | null = null;
    let body = '';

    server.use(
      http.post('https://sso.staging.acesso.gov.br/token', async ({ request }) => {
        authorization = request.headers.get('authorization');
        contentType = request.headers.get('content-type');
        body = await request.text();
        return HttpResponse.json(TOKENS);
      })
    );

    const auth = new AuthService(CONFIG);
    const tokens = await auth.getTokens('auth-code', 'verifier-123');

    expect(tokens).toEqual(TOKENS);
    // 'client:secret' in standard base64 keeps the '==' padding required by RFC 7617
    expect(authorization).toBe('Basic Y2xpZW50OnNlY3JldA==');
    expect(contentType).toContain('application/x-www-form-urlencoded');

    const form = new URLSearchParams(body);
    expect(form.get('grant_type')).toBe('authorization_code');
    expect(form.get('code')).toBe('auth-code');
    expect(form.get('code_verifier')).toBe('verifier-123');
    expect(form.get('redirect_uri')).toBe(CONFIG.redirectUri);
  });

  it('wraps API errors in GovBRAuthError with the provider message', async () => {
    server.use(
      http.post('https://sso.staging.acesso.gov.br/token', () =>
        HttpResponse.json(
          { error: 'invalid_grant', error_description: 'Código expirado' },
          { status: 400 }
        )
      )
    );

    const auth = new AuthService(CONFIG);
    const error = await auth.getTokens('expired-code', 'verifier').catch((e: unknown) => e);

    expect(error).toBeInstanceOf(GovBRAuthError);
    const authError = error as GovBRAuthError;
    expect(authError.code).toBe('API_ERROR');
    expect(authError.providerCode).toBe('invalid_grant');
    expect(authError.statusCode).toBe(400);
    expect(authError.message).toBe('Código expirado');
    expect(authError.responseData).toEqual({
      error: 'invalid_grant',
      error_description: 'Código expirado'
    });
  });

  it('reads the "erro_description" spelling used in parts of the GOV.BR docs', async () => {
    server.use(
      http.post('https://sso.staging.acesso.gov.br/token', () =>
        HttpResponse.json({ error: '401', erro_description: 'Bad credentials' }, { status: 401 })
      )
    );

    const error = await new AuthService(CONFIG)
      .getTokens('code', 'verifier')
      .catch((e: unknown) => e);
    expect((error as GovBRAuthError).message).toBe('Bad credentials');
  });
});

describe('getUserInfo', () => {
  it('sends the bearer token to the userinfo endpoint', async () => {
    let authorization: string | null = null;

    server.use(
      http.get('https://sso.staging.acesso.gov.br/userinfo', ({ request }) => {
        authorization = request.headers.get('authorization');
        return HttpResponse.json({ sub: '11111111111', name: 'Fulano', amr: ['passwd'] });
      })
    );

    const auth = new AuthService(CONFIG);
    const userInfo = await auth.getUserInfo('access-token');

    expect(authorization).toBe('Bearer access-token');
    expect(userInfo.sub).toBe('11111111111');
  });
});

describe('confiabilidades', () => {
  it('queries niveis and selos with response-type=ids', async () => {
    const urls: string[] = [];

    server.use(
      http.get(
        'https://api.staging.acesso.gov.br/confiabilidades/v3/contas/:cpf/niveis',
        ({ request }) => {
          urls.push(request.url);
          return HttpResponse.json([{ id: 'prata', dataAtualizacao: '2024-01-01' }]);
        }
      ),
      http.get(
        'https://api.staging.acesso.gov.br/confiabilidades/v3/contas/:cpf/confiabilidades',
        ({ request }) => {
          urls.push(request.url);
          return HttpResponse.json([{ id: 'certificado_digital', dataAtualizacao: '2024-01-01' }]);
        }
      )
    );

    const auth = new AuthService(CONFIG);
    const niveis = await auth.getConfiabilidadeNiveis('access-token', '11111111111');
    const selos = await auth.getConfiabilidadeSelos('access-token', '11111111111');

    expect(niveis[0]?.id).toBe('prata');
    expect(selos[0]?.id).toBe('certificado_digital');
    expect(urls.every((u) => u.includes('response-type=ids'))).toBe(true);
    expect(urls[0]).toContain('/contas/11111111111/niveis');
    expect(urls[1]).toContain('/contas/11111111111/confiabilidades');
  });

  it('accepts a formatted CPF and rejects anything that is not 11 digits', async () => {
    let requestUrl = '';
    server.use(
      http.get(
        'https://api.staging.acesso.gov.br/confiabilidades/v3/contas/:cpf/confiabilidades',
        ({ request }) => {
          requestUrl = request.url;
          return HttpResponse.json([]);
        }
      )
    );

    const auth = new AuthService(CONFIG);
    await auth.getConfiabilidadeSelos('access-token', '111.111.111-11');
    expect(requestUrl).toContain('/contas/11111111111/confiabilidades');

    for (const bad of ['123', '11111111111/../../x', '1111111111a', '']) {
      const error = await auth.getConfiabilidadeSelos('access-token', bad).catch((e: unknown) => e);
      expect((error as GovBRAuthError).code).toBe('INVALID_CPF');
    }
  });
});

describe('procuracoes', () => {
  it('queries powers of attorney with the filtrar-por-* params', async () => {
    let requestUrl = '';

    server.use(
      http.get('https://api.staging.acesso.gov.br/procuracoes/v2/procuracoes', ({ request }) => {
        requestUrl = request.url;
        return HttpResponse.json({ poas: [] });
      })
    );

    const auth = new AuthService(CONFIG);
    const result = await auth.getProcuracoes('access-token', {
      outorgante: '99999999999',
      procurador: '11111111111',
      clientId: 'client',
      situacao: 'ativo'
    });

    expect(result.poas).toEqual([]);
    const url = new URL(requestUrl);
    expect(url.searchParams.get('filtrar-por-outorgante')).toBe('99999999999');
    expect(url.searchParams.get('filtrar-por-procurador')).toBe('11111111111');
    expect(url.searchParams.get('filtrar-por-clientid')).toBe('client');
    expect(url.searchParams.get('filtrar-por-situacao')).toBe('ativo');
  });

  it('registers access history with the poaAccessHistory envelope', async () => {
    let receivedBody: unknown;
    let authorization: string | null = null;

    server.use(
      http.post(
        'https://api.staging.acesso.gov.br/procuracoes/v2/procuracoes/:poaId/historico-acessos',
        async ({ request, params }) => {
          authorization = request.headers.get('authorization');
          receivedBody = await request.json();
          expect(params['poaId']).toBe('8743');
          return HttpResponse.json({ id: 12345 }, { status: 201 });
        }
      )
    );

    const auth = new AuthService(CONFIG);
    const result = await auth.registrarAcessoProcuracao('access-token', 8743, {
      clientId: 'client',
      serviceId: 10,
      instanteEvento: '2023-10-05T10:11:47.000'
    });

    expect(result.id).toBe(12345);
    expect(authorization).toBe('Bearer access-token');
    expect(receivedBody).toEqual({
      poaAccessHistory: {
        clientId: 'client',
        serviceId: 10,
        instanteEvento: '2023-10-05T10:11:47.000'
      }
    });
  });

  it('wraps procuração API errors using the errors[].title message', async () => {
    server.use(
      http.get('https://api.staging.acesso.gov.br/procuracoes/v2/procuracoes', () =>
        HttpResponse.json(
          {
            errors: [
              {
                status: 403,
                code: 'REQUEST_POAACCESSHISTORY_CLIENTID_MUSTMATCHREQUESTACCESSTOKENAUD',
                title: 'O identificador do sistema deve coincidir com o sistema do access token.'
              }
            ]
          },
          { status: 403 }
        )
      )
    );

    const auth = new AuthService(CONFIG);
    const error = await auth.getProcuracoes('access-token').catch((e: unknown) => e);

    expect(error).toBeInstanceOf(GovBRAuthError);
    const authError = error as GovBRAuthError;
    expect(authError.statusCode).toBe(403);
    expect(authError.message).toBe(
      'O identificador do sistema deve coincidir com o sistema do access token.'
    );
  });
});

describe('generateLogoutUrl', () => {
  it('builds the logout URL with post_logout_redirect_uri', () => {
    const auth = new AuthService(CONFIG);
    const logoutUrl = auth.generateLogoutUrl('https://app.example.gov.br');

    const url = new URL(logoutUrl);
    expect(url.origin + url.pathname).toBe('https://sso.staging.acesso.gov.br/logout');
    expect(url.searchParams.get('post_logout_redirect_uri')).toBe('https://app.example.gov.br');
  });
});

describe('guide APIs', () => {
  it('fetches the Base64 picture as text', async () => {
    let authorization: string | null = null;
    server.use(
      http.get('https://sso.staging.acesso.gov.br/userinfo/picture', ({ request }) => {
        authorization = request.headers.get('authorization');
        return HttpResponse.text('iVBORw0KGgo=');
      })
    );

    const picture = await new AuthService(CONFIG).getUserPicture('access-token');
    expect(picture).toBe('iVBORw0KGgo=');
    expect(authorization).toBe('Bearer access-token');
  });

  it('lists companies with filtrar-por-participante', async () => {
    let requestUrl = '';
    server.use(
      http.get('https://api.staging.acesso.gov.br/empresas/v2/empresas', ({ request }) => {
        requestUrl = request.url;
        return HttpResponse.json([
          { cnpj: '12345678000100', razaoSocial: 'Empresa', dataCriacao: '2025-05-28' }
        ]);
      })
    );

    const empresas = await new AuthService(CONFIG).getEmpresas('access-token', '111.111.111-11');
    expect(empresas[0]?.cnpj).toBe('12345678000100');
    expect(new URL(requestUrl).searchParams.get('filtrar-por-participante')).toBe('11111111111');
  });

  it('gets a participant with validated CNPJ and CPF', async () => {
    let requestUrl = '';
    server.use(
      http.get(
        'https://api.staging.acesso.gov.br/empresas/v2/empresas/:cnpj/participantes/:cpf',
        ({ request }) => {
          requestUrl = request.url;
          return HttpResponse.json({
            cpf: '11111111111',
            atuacao: 'CONTADOR',
            cadastrador: 'false'
          });
        }
      )
    );

    const auth = new AuthService(CONFIG);
    const participante = await auth.getParticipanteEmpresa(
      'access-token',
      '12.345.678/0001-00',
      '11111111111'
    );
    expect(participante.atuacao).toBe('CONTADOR');
    expect(requestUrl).toContain('/empresas/12345678000100/participantes/11111111111');

    const error = await auth
      .getParticipanteEmpresa('access-token', '123/../x', '11111111111')
      .catch((e: unknown) => e);
    expect((error as GovBRAuthError).code).toBe('INVALID_CNPJ');
  });

  it('gets the certificate info', async () => {
    server.use(
      http.get('https://sso.staging.acesso.gov.br/api/x509/info', () =>
        HttpResponse.json({ amr: ['x509'], certificate: 'CERT', type: 'device' })
      )
    );

    const info = await new AuthService(CONFIG).getCertificadoInfo('access-token');
    expect(info.type).toBe('device');
  });

  it('builds the seals catalog URL', () => {
    const auth = new AuthService(CONFIG);

    const all = new URL(auth.generateCatalogoConfiabilidadesUrl({ niveis: [2, 3] }));
    expect(all.origin + all.pathname).toBe('https://confiabilidades.staging.acesso.gov.br/');
    expect(all.searchParams.get('client_id')).toBe('client');
    expect(all.searchParams.get('niveis')).toBe('2,3');
    expect(all.searchParams.get('redirect_uri')).toBe(CONFIG.redirectUri);

    const any = new URL(auth.generateCatalogoConfiabilidadesUrl({ niveis: [2, 3], match: 'any' }));
    expect(any.searchParams.get('niveis')).toBe('(2/3)');

    const none = new URL(auth.generateCatalogoConfiabilidadesUrl());
    expect(none.searchParams.has('niveis')).toBe(false);
  });
});
