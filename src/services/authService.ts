import axios from 'axios';
import type { AxiosInstance, AxiosResponse } from 'axios';
import { ENDPOINTS, DEFAULT_SCOPES } from '../config';
import { GovBRAuthError } from '../errors';
import { findSigningKey, readHeader, verifyJwt } from './idToken';
import type { JwkSet } from './idToken';
import {
  generateNonce,
  generateState,
  generateCodeVerifier,
  generateCodeChallenge,
  base64Encode
} from '../utils';
import type {
  GovBRConfig,
  AuthorizeParams,
  AuthorizationRequest,
  TokenResponse,
  UserInfo,
  ConfiabilidadeNivel,
  ConfiabilidadeSelo,
  GetProcuracoesFilters,
  GetProcuracoesResponse,
  ProcuracaoHistoricoAcesso,
  ProcuracaoHistoricoAcessoResponse,
  IdTokenClaims,
  VerifyIdTokenOptions,
  Empresa,
  ParticipanteEmpresa,
  CertificadoInfo,
  CatalogoConfiabilidadesParams,
  Environment
} from '../types';

/** How long the GOV.BR signing keys are cached / Tempo de cache das chaves de assinatura do GOV.BR */
const JWKS_CACHE_TTL_MS = 60 * 60 * 1000;
const DEFAULT_CLOCK_TOLERANCE_S = 60;
/** Minimum interval between forced key refetches / Intervalo mínimo entre buscas forçadas de chaves */
const JWKS_MIN_REFETCH_MS = 60 * 1000;

/**
 * Configuration with defaults applied.
 * Configuração com valores padrão aplicados.
 */
interface ResolvedGovBRConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  environment: Environment;
  scopes: readonly string[];
}

/**
 * Extracts a human-readable message from GOV.BR error responses, which use
 * either the OAuth format ({ error, error_description }) or the API format
 * ({ errors: [{ status, code, title }] }).
 *
 * Extrai uma mensagem legível das respostas de erro do GOV.BR, que usam
 * o formato OAuth ({ error, error_description }) ou o formato de API
 * ({ errors: [{ status, code, title }] }).
 */
function extractApiError(data: unknown): { message?: string; code?: string } {
  if (typeof data !== 'object' || data === null) {
    return {};
  }

  // Part of the GOV.BR documentation spells it "erro_description"
  // Parte da documentação do GOV.BR escreve "erro_description"
  const body = data as {
    error?: unknown;
    error_description?: unknown;
    erro_description?: unknown;
    errors?: unknown;
  };

  const code = typeof body.error === 'string' ? body.error : undefined;
  const description = body.error_description ?? body.erro_description;

  if (typeof description === 'string') {
    return { message: description, code };
  }

  if (Array.isArray(body.errors)) {
    const first: unknown = body.errors[0];
    if (typeof first === 'object' && first !== null) {
      const { title, code: itemCode } = first as { title?: unknown; code?: unknown };
      return {
        message: typeof title === 'string' ? title : undefined,
        code: typeof itemCode === 'string' ? itemCode : code
      };
    }
  }

  return { code };
}

/**
 * Validates a CPF before it is placed in a URL path: accepts digits with
 * optional "." and "-" formatting and returns the 11 digits.
 *
 * Valida um CPF antes de colocá-lo no path de uma URL: aceita dígitos com
 * formatação opcional "." e "-" e retorna os 11 dígitos.
 */
function normalizeCpf(cpf: string): string {
  const digits = typeof cpf === 'string' ? cpf.replace(/[.-]/g, '') : '';
  if (!/^\d{11}$/.test(digits)) {
    throw new GovBRAuthError('CPF must have 11 digits', 'INVALID_CPF');
  }
  return digits;
}

/**
 * Validates a CNPJ before it is placed in a URL path: accepts digits with
 * optional ".", "/" and "-" formatting and returns the 14 digits.
 *
 * Valida um CNPJ antes de colocá-lo no path de uma URL: aceita dígitos com
 * formatação opcional ".", "/" e "-" e retorna os 14 dígitos.
 */
function normalizeCnpj(cnpj: string): string {
  const digits = typeof cnpj === 'string' ? cnpj.replace(/[./-]/g, '') : '';
  if (!/^\d{14}$/.test(digits)) {
    throw new GovBRAuthError('CNPJ must have 14 digits', 'INVALID_CNPJ');
  }
  return digits;
}

/**
 * Core service for handling GOV.BR authentication and authorization.
 * Serviço principal para gerenciamento de autenticação e autorização do GOV.BR.
 */
export class AuthService {
  private readonly config: ResolvedGovBRConfig;
  private readonly endpoints: (typeof ENDPOINTS)[Environment];
  private readonly client: AxiosInstance;
  private jwksCache?: { jwks: JwkSet; fetchedAt: number };
  private jwksInFlight?: Promise<JwkSet>;

  /**
   * Creates a new instance of AuthService.
   * Cria uma nova instância do AuthService.
   *
   * @param config - Configuration object / Objeto de configuração
   * @throws {Error} If required configuration parameters are missing
   *                 Se parâmetros obrigatórios de configuração estiverem faltando
   */
  constructor(config: GovBRConfig) {
    if (!config.clientId || !config.clientSecret || !config.redirectUri) {
      throw new GovBRAuthError('Missing required configuration parameters', 'CONFIG_ERROR');
    }

    this.config = {
      clientId: config.clientId,
      clientSecret: config.clientSecret,
      redirectUri: config.redirectUri,
      environment: config.environment ?? 'production',
      scopes: config.scopes ?? DEFAULT_SCOPES
    };

    this.endpoints = ENDPOINTS[this.config.environment];
    this.client = axios.create({
      timeout: 10000,
      headers: {
        'Content-Type': 'application/json'
      }
    });

    this.setupAxiosInterceptors();
  }

  /**
   * Sets up Axios interceptors for error handling.
   * Configura interceptadores do Axios para tratamento de erros.
   *
   * @private
   */
  private setupAxiosInterceptors(): void {
    this.client.interceptors.response.use(
      (response) => response,
      (error: unknown) => {
        if (axios.isAxiosError(error)) {
          const data: unknown = error.response?.data;
          const { message, code } = extractApiError(data);
          throw new GovBRAuthError(
            message ?? error.message,
            'API_ERROR',
            error.response?.status,
            error,
            data,
            code
          );
        }
        throw error;
      }
    );
  }

  /**
   * Generates the authorization URL for the OAuth flow, along with the
   * values that must be persisted (e.g. in session) to complete it:
   * state (MUST be validated on callback, per GOV.BR documentation),
   * nonce and the PKCE codeVerifier (required by getTokens).
   *
   * Gera a URL de autorização para o fluxo OAuth, junto com os valores
   * que devem ser persistidos (ex: em sessão) para completá-lo:
   * state (DEVE ser validado no callback, conforme documentação do GOV.BR),
   * nonce e o codeVerifier do PKCE (exigido pelo getTokens).
   *
   * @param params - Optional authorization parameters / Parâmetros opcionais de autorização
   * @returns Authorization request data / Dados da requisição de autorização
   */
  public generateAuthorizationUrl(params: AuthorizeParams = {}): AuthorizationRequest {
    const state = params.state || generateState();
    const nonce = params.nonce || generateNonce();

    let codeVerifier: string | undefined;
    let codeChallenge = params.codeChallenge;

    if (!codeChallenge) {
      codeVerifier = generateCodeVerifier();
      codeChallenge = generateCodeChallenge(codeVerifier);
    }

    const queryParams = new URLSearchParams({
      response_type: params.responseType || 'code',
      client_id: this.config.clientId,
      scope: this.config.scopes.join(' '),
      redirect_uri: this.config.redirectUri,
      nonce,
      state,
      code_challenge: codeChallenge,
      code_challenge_method: params.codeChallengeMethod || 'S256'
    });

    return {
      url: `${this.endpoints.authorize}?${queryParams.toString()}`,
      state,
      nonce,
      codeVerifier,
      codeChallenge
    };
  }

  /**
   * Exchanges authorization code for access tokens.
   * Troca o código de autorização por tokens de acesso.
   *
   * @param code - Authorization code from callback / Código de autorização do callback
   * @param codeVerifier - PKCE code verifier returned by generateAuthorizationUrl
   *                       Verificador de código PKCE retornado por generateAuthorizationUrl
   * @returns Promise with token response / Promise com resposta dos tokens
   */
  public async getTokens(code: string, codeVerifier: string): Promise<TokenResponse> {
    const basicAuth = base64Encode(`${this.config.clientId}:${this.config.clientSecret}`);

    const response: AxiosResponse<TokenResponse> = await this.client.post<TokenResponse>(
      this.endpoints.token,
      new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: this.config.redirectUri,
        code_verifier: codeVerifier
      }),
      {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Basic ${basicAuth}`
        }
      }
    );

    return response.data;
  }

  /**
   * Verifies the id_token returned by getTokens: RS256 signature against the
   * GOV.BR /jwk keys, issuer, audience, expiration and nonce. Returns the
   * claims on success; throws GovBRAuthError with code INVALID_ID_TOKEN when
   * the token is invalid, or API_ERROR when the GOV.BR keys could not be
   * fetched (an outage, not a bad token). Signing keys are cached for one hour and refetched when an
   * unknown kid shows up (key rotation).
   *
   * Verifica o id_token retornado por getTokens: assinatura RS256 com as
   * chaves do /jwk do GOV.BR, emissor, audiência, expiração e nonce. Retorna
   * as claims em caso de sucesso; lança GovBRAuthError com código
   * INVALID_ID_TOKEN quando o token é inválido, ou API_ERROR quando não foi
   * possível buscar as chaves do GOV.BR (indisponibilidade, não token ruim).
   * As chaves são cacheadas por uma hora e buscadas
   * novamente quando aparece um kid desconhecido (rotação de chaves).
   *
   * @param idToken - id_token from getTokens / id_token retornado por getTokens
   * @param options - Expected nonce and optional overrides / Nonce esperado e ajustes opcionais
   * @returns Promise with the verified claims / Promise com as claims verificadas
   */
  public async verifyIdToken(
    idToken: string,
    options: VerifyIdTokenOptions
  ): Promise<IdTokenClaims> {
    if (!options || typeof options.nonce !== 'string' || options.nonce.length === 0) {
      throw new GovBRAuthError('nonce is required to verify the id_token', 'INVALID_ID_TOKEN');
    }
    const clockTolerance = options.clockTolerance ?? DEFAULT_CLOCK_TOLERANCE_S;
    if (!Number.isFinite(clockTolerance) || clockTolerance < 0 || clockTolerance > 300) {
      throw new GovBRAuthError(
        'clockTolerance must be a number of seconds between 0 and 300',
        'CONFIG_ERROR'
      );
    }

    const { kid } = readHeader(idToken);
    let key = findSigningKey(await this.getJwks(false), kid);
    if (!key) {
      key = findSigningKey(await this.getJwks(true), kid);
    }
    if (!key) {
      throw new GovBRAuthError(
        `No GOV.BR signing key matches kid ${String(kid)}`,
        'INVALID_ID_TOKEN'
      );
    }

    return verifyJwt(idToken, key, {
      issuer: this.endpoints.issuer,
      audience: options.audience ?? this.config.clientId,
      nonce: options.nonce,
      clockTolerance,
      now: Math.floor(Date.now() / 1000)
    }) as IdTokenClaims;
  }

  /**
   * Fetches (and caches) the GOV.BR signing keys.
   * Busca (e cacheia) as chaves de assinatura do GOV.BR.
   *
   * @private
   */
  private async getJwks(forceRefresh: boolean): Promise<JwkSet> {
    const cached = this.jwksCache;
    if (cached) {
      const age = Date.now() - cached.fetchedAt;
      // Forced refetches (unknown kid) are rate-limited so forged tokens
      // cannot make us hit GOV.BR on every request
      // Buscas forçadas (kid desconhecido) têm limite de frequência para que
      // tokens forjados não gerem uma requisição ao GOV.BR a cada chamada
      if (age < (forceRefresh ? JWKS_MIN_REFETCH_MS : JWKS_CACHE_TTL_MS)) {
        return cached.jwks;
      }
    }

    // Concurrent callers share one request / Chamadas concorrentes compartilham uma requisição
    this.jwksInFlight ??= this.fetchJwks().finally(() => {
      this.jwksInFlight = undefined;
    });
    return this.jwksInFlight;
  }

  private async fetchJwks(): Promise<JwkSet> {
    const response: AxiosResponse<JwkSet> = await this.client.get<JwkSet>(this.endpoints.jwk);
    if (!response.data || !Array.isArray(response.data.keys)) {
      throw new GovBRAuthError('Invalid JWK set returned by GOV.BR', 'API_ERROR');
    }

    this.jwksCache = { jwks: response.data, fetchedAt: Date.now() };
    return response.data;
  }

  /**
   * Retrieves user information using the access token.
   * Obtém informações do usuário usando o token de acesso.
   *
   * @param accessToken - Valid access token / Token de acesso válido
   * @returns Promise with user information / Promise com informações do usuário
   */
  public async getUserInfo(accessToken: string): Promise<UserInfo> {
    const response: AxiosResponse<UserInfo> = await this.client.get<UserInfo>(
      this.endpoints.userinfo,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`
        }
      }
    );

    return response.data;
  }

  /**
   * Retrieves the user's photo. GOV.BR returns it Base64-encoded.
   * Obtém a foto do usuário. O GOV.BR a retorna codificada em Base64.
   *
   * @param accessToken - Valid access token / Token de acesso válido
   * @returns Promise with the Base64 photo / Promise com a foto em Base64
   */
  public async getUserPicture(accessToken: string): Promise<string> {
    const response: AxiosResponse<string> = await this.client.get<string>(this.endpoints.picture, {
      responseType: 'text',
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    });

    return response.data;
  }

  /**
   * Lists the companies linked to a CPF. Requires the govbr_empresa scope.
   * Lista as empresas vinculadas a um CPF. Requer o escopo govbr_empresa.
   *
   * @param accessToken - Valid access token / Token de acesso válido
   * @param cpf - User's CPF / CPF do usuário
   * @returns Promise with the companies / Promise com as empresas
   */
  public async getEmpresas(accessToken: string, cpf: string): Promise<Empresa[]> {
    const response: AxiosResponse<Empresa[]> = await this.client.get<Empresa[]>(
      `${this.endpoints.empresas}/empresas`,
      {
        params: { 'filtrar-por-participante': normalizeCpf(cpf) },
        headers: {
          Authorization: `Bearer ${accessToken}`
        }
      }
    );

    return response.data;
  }

  /**
   * Gets a person's role in a company. Requires the govbr_empresa scope.
   * Obtém a atuação de uma pessoa em uma empresa. Requer o escopo govbr_empresa.
   *
   * @param accessToken - Valid access token / Token de acesso válido
   * @param cnpj - Company CNPJ / CNPJ da empresa
   * @param cpf - Person's CPF / CPF da pessoa
   * @returns Promise with the participation / Promise com a participação
   */
  public async getParticipanteEmpresa(
    accessToken: string,
    cnpj: string,
    cpf: string
  ): Promise<ParticipanteEmpresa> {
    const response: AxiosResponse<ParticipanteEmpresa> = await this.client.get<ParticipanteEmpresa>(
      `${this.endpoints.empresas}/empresas/${normalizeCnpj(cnpj)}/participantes/${normalizeCpf(cpf)}`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`
        }
      }
    );

    return response.data;
  }

  /**
   * Gets the digital certificate used to log in. Requires the
   * govbr_recupera_certificadox509 scope.
   * Obtém o certificado digital usado no login. Requer o escopo
   * govbr_recupera_certificadox509.
   *
   * @param accessToken - Valid access token / Token de acesso válido
   * @returns Promise with the certificate info / Promise com as informações do certificado
   */
  public async getCertificadoInfo(accessToken: string): Promise<CertificadoInfo> {
    const response: AxiosResponse<CertificadoInfo> = await this.client.get<CertificadoInfo>(
      this.endpoints.x509Info,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`
        }
      }
    );

    return response.data;
  }

  /**
   * Builds the seals catalog URL, where the user can raise their account
   * level. Redirect the user's browser to it.
   * Monta a URL do catálogo de selos, onde o usuário pode elevar o nível da
   * conta. Redirecione o navegador do usuário para ela.
   *
   * @example auth.generateCatalogoConfiabilidadesUrl({ niveis: [NIVEIS.PRATA, NIVEIS.OURO], match: 'any' })
   */
  public generateCatalogoConfiabilidadesUrl(params: CatalogoConfiabilidadesParams = {}): string {
    const queryParams = new URLSearchParams({ client_id: this.config.clientId });

    if (typeof params.niveis === 'string') {
      queryParams.set('niveis', params.niveis);
    } else if (params.niveis && params.niveis.length > 0) {
      const ids = params.niveis.map(String);
      queryParams.set('niveis', params.match === 'any' ? `(${ids.join('/')})` : ids.join(','));
    }

    queryParams.set('redirect_uri', params.redirectUri ?? this.config.redirectUri);

    return `${this.endpoints.catalogoConfiabilidades}?${queryParams.toString()}`;
  }

  /**
   * Gets user's trust levels.
   * Obtém os níveis de confiabilidade do usuário.
   *
   * @deprecated GOV.BR marks this API as obsolete: "as novas integrações não
   * devem utilizar este método". Read `reliability_info` from the verified
   * id_token (scope govbr_confiabilidades_idtoken) or use getConfiabilidadeSelos.
   * O GOV.BR marca esta API como obsoleta. Leia `reliability_info` do id_token
   * verificado (escopo govbr_confiabilidades_idtoken) ou use getConfiabilidadeSelos.
   *
   * @param accessToken - Valid access token / Token de acesso válido
   * @param cpf - User's CPF / CPF do usuário
   * @returns Promise with trust levels / Promise com níveis de confiabilidade
   */
  public async getConfiabilidadeNiveis(
    accessToken: string,
    cpf: string
  ): Promise<ConfiabilidadeNivel[]> {
    const response: AxiosResponse<ConfiabilidadeNivel[]> = await this.client.get<
      ConfiabilidadeNivel[]
    >(`${this.endpoints.confiabilidades}/contas/${normalizeCpf(cpf)}/niveis`, {
      params: { 'response-type': 'ids' },
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    });

    return response.data;
  }

  /**
   * Gets user's trust seals.
   * Obtém os selos de confiabilidade do usuário.
   *
   * @param accessToken - Valid access token / Token de acesso válido
   * @param cpf - User's CPF / CPF do usuário
   * @returns Promise with trust seals / Promise com selos de confiabilidade
   */
  public async getConfiabilidadeSelos(
    accessToken: string,
    cpf: string
  ): Promise<ConfiabilidadeSelo[]> {
    const response: AxiosResponse<ConfiabilidadeSelo[]> = await this.client.get<
      ConfiabilidadeSelo[]
    >(`${this.endpoints.confiabilidades}/contas/${normalizeCpf(cpf)}/confiabilidades`, {
      params: { 'response-type': 'ids' },
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    });

    return response.data;
  }

  /**
   * Retrieves the powers of attorney (Procuração Eletrônica) in which the
   * authenticated user is the agent. Requires the access token scope
   * poav2_retrievePoasByAgentAccountIdAndGrantorAccountIdAndClientIdAndIsActive_agent.
   *
   * Consulta as procurações eletrônicas nas quais o usuário autenticado é o
   * procurador. Requer o escopo
   * poav2_retrievePoasByAgentAccountIdAndGrantorAccountIdAndClientIdAndIsActive_agent
   * no token de acesso.
   *
   * @param accessToken - Valid access token / Token de acesso válido
   * @param filters - Query filters / Filtros de consulta
   * @returns Promise with powers of attorney / Promise com as procurações
   */
  public async getProcuracoes(
    accessToken: string,
    filters: GetProcuracoesFilters = {}
  ): Promise<GetProcuracoesResponse> {
    const params: Record<string, string> = {};
    if (filters.outorgante) {
      params['filtrar-por-outorgante'] = filters.outorgante;
    }
    if (filters.procurador) {
      params['filtrar-por-procurador'] = filters.procurador;
    }
    if (filters.clientId) {
      params['filtrar-por-clientid'] = filters.clientId;
    }
    if (filters.situacao) {
      params['filtrar-por-situacao'] = filters.situacao;
    }

    const response: AxiosResponse<GetProcuracoesResponse> =
      await this.client.get<GetProcuracoesResponse>(`${this.endpoints.procuracoes}/procuracoes`, {
        params,
        headers: {
          Authorization: `Bearer ${accessToken}`
        }
      });

    return response.data;
  }

  /**
   * Registers an access history entry for a power of attorney usage.
   * Registering usage is MANDATORY per GOV.BR documentation. Requires the
   * access token scope poav2_createPoaAccessHistory_agent.
   *
   * Registra um histórico de acesso de uso de procuração. O registro de uso é
   * OBRIGATÓRIO conforme documentação do GOV.BR. Requer o escopo
   * poav2_createPoaAccessHistory_agent no token de acesso.
   *
   * @param accessToken - Valid access token / Token de acesso válido
   * @param poaId - Power of attorney ID / ID da procuração
   * @param historico - Access history entry / Registro de histórico de acesso
   * @returns Promise with the created history ID / Promise com o ID do histórico criado
   */
  public async registrarAcessoProcuracao(
    accessToken: string,
    poaId: number | string,
    historico: ProcuracaoHistoricoAcesso
  ): Promise<ProcuracaoHistoricoAcessoResponse> {
    const response: AxiosResponse<ProcuracaoHistoricoAcessoResponse> =
      await this.client.post<ProcuracaoHistoricoAcessoResponse>(
        `${this.endpoints.procuracoes}/procuracoes/${encodeURIComponent(String(poaId))}/historico-acessos`,
        { poaAccessHistory: historico },
        {
          headers: {
            Authorization: `Bearer ${accessToken}`
          }
        }
      );

    return response.data;
  }

  /**
   * Generates the logout URL.
   * Gera a URL de logout.
   *
   * @param postLogoutRedirectUri - URL to redirect after logout / URL para redirecionamento após logout
   * @returns Logout URL string / String da URL de logout
   */
  public generateLogoutUrl(postLogoutRedirectUri: string): string {
    const queryParams = new URLSearchParams({
      post_logout_redirect_uri: postLogoutRedirectUri
    });

    return `${this.endpoints.logout}?${queryParams.toString()}`;
  }
}
