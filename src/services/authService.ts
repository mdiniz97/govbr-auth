import axios from 'axios';
import type { AxiosInstance, AxiosResponse } from 'axios';
import { ENDPOINTS, DEFAULT_SCOPES } from '../config';
import { GovBRAuthError } from '../errors';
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
  Environment
} from '../types';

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
function extractApiErrorMessage(data: unknown): string | undefined {
  if (typeof data !== 'object' || data === null) {
    return undefined;
  }

  const body = data as { error_description?: unknown; errors?: unknown };

  if (typeof body.error_description === 'string') {
    return body.error_description;
  }

  if (Array.isArray(body.errors)) {
    const first: unknown = body.errors[0];
    if (typeof first === 'object' && first !== null) {
      const title = (first as { title?: unknown }).title;
      if (typeof title === 'string') {
        return title;
      }
    }
  }

  return undefined;
}

/**
 * Core service for handling GOV.BR authentication and authorization.
 * Serviço principal para gerenciamento de autenticação e autorização do GOV.BR.
 */
export class AuthService {
  private readonly config: ResolvedGovBRConfig;
  private readonly endpoints: (typeof ENDPOINTS)[Environment];
  private readonly client: AxiosInstance;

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
      throw new Error('Missing required configuration parameters');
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
          const message = extractApiErrorMessage(data) ?? error.message;
          throw new GovBRAuthError(message, 'API_ERROR', error.response?.status, error, data);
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
   * Gets user's trust levels.
   * Obtém os níveis de confiabilidade do usuário.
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
    >(`${this.endpoints.confiabilidades}/contas/${cpf}/niveis`, {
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
    >(`${this.endpoints.confiabilidades}/contas/${cpf}/confiabilidades`, {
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
        `${this.endpoints.procuracoes}/procuracoes/${poaId}/historico-acessos`,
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
