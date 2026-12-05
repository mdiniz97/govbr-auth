/**
 * Environment type for GOV.BR API
 * Tipo de ambiente para a API do GOV.BR
 */
export type Environment = 'production' | 'staging';

/**
 * Configuration interface for GovBRAuth
 * Interface de configuração para GovBRAuth
 */
export interface GovBRConfig {
  /** Client ID provided by GOV.BR / ID do cliente fornecido pelo GOV.BR */
  clientId: string;
  /** Client secret provided by GOV.BR / Chave secreta fornecida pelo GOV.BR */
  clientSecret: string;
  /** Redirect URI for OAuth flow / URI de redirecionamento para o fluxo OAuth */
  redirectUri: string;
  /** Environment selection / Seleção de ambiente */
  environment?: Environment;
  /** OAuth scopes / Escopos OAuth */
  scopes?: string[];
}

/**
 * Parameters for authorization URL generation
 * Parâmetros para geração da URL de autorização
 */
export interface AuthorizeParams {
  /** Response type for OAuth flow / Tipo de resposta para o fluxo OAuth */
  responseType?: string;
  /** Nonce for OpenID Connect / Nonce para OpenID Connect */
  nonce?: string;
  /** State for CSRF protection / State para proteção CSRF */
  state?: string;
  /** PKCE code challenge / Desafio de código PKCE */
  codeChallenge?: string;
  /** PKCE code challenge method / Método de desafio de código PKCE */
  codeChallengeMethod?: string;
}

/**
 * Result of the authorization URL generation, including the values that must
 * be persisted (e.g. in session) to complete and validate the OAuth flow
 * State MUST be validated on callback and codeVerifier is required by getTokens
 *
 * Resultado da geração da URL de autorização, incluindo os valores que devem
 * ser persistidos (ex: em sessão) para completar e validar o fluxo OAuth
 * O state DEVE ser validado no callback e o codeVerifier é exigido pelo getTokens
 */
export interface AuthorizationRequest {
  /** Authorization URL to redirect the user to / URL de autorização para redirecionar o usuário */
  url: string;
  /** State used in the request — validate it on callback / State usado na requisição — valide-o no callback */
  state: string;
  /** Nonce used in the request / Nonce usado na requisição */
  nonce: string;
  /**
   * PKCE code verifier — pass it to getTokens. Undefined when a custom
   * codeChallenge was provided via params.
   * Verificador de código PKCE — passe-o ao getTokens. Undefined quando um
   * codeChallenge customizado foi fornecido via params.
   */
  codeVerifier?: string;
  /** PKCE code challenge embedded in the URL / Desafio de código PKCE embutido na URL */
  codeChallenge: string;
}

/**
 * Token response from GOV.BR
 * Resposta de tokens do GOV.BR
 */
export interface TokenResponse {
  /** Access token / Token de acesso */
  access_token: string;
  /** ID token for OpenID Connect / Token de ID para OpenID Connect */
  id_token: string;
  /** Token type (usually "Bearer") / Tipo do token (geralmente "Bearer") */
  token_type: string;
  /** Token expiration time in seconds / Tempo de expiração do token em segundos */
  expires_in: number;
  /** Granted scopes, space-separated / Escopos concedidos, separados por espaço */
  scope?: string;
}

/**
 * Known authentication methods (amr claim). GOV.BR may add new ones, so any
 * string is accepted.
 *
 * Métodos de autenticação conhecidos (claim amr). O GOV.BR pode adicionar
 * novos, então qualquer string é aceita.
 *
 * - passwd: login and password / login e senha
 * - x509*: digital certificate / certificado digital
 * - bankNNN: internet banking (bank code) / internet banking (código do banco)
 * - app_qrcode: gov.br app QR code / QR code do app gov.br
 * - mfa, otp: two-factor authentication / autenticação em dois fatores
 * - otp_offline: offline code from the gov.br app / código offline do app gov.br
 */
export type AuthenticationMethod =
  | 'passwd'
  | 'x509'
  | 'x509_token'
  | 'x509_neoid'
  | 'x509_safeid'
  | 'x509_birdid'
  | 'x509_serasa'
  | 'x509_vidaas'
  | 'x509_remoteid'
  | 'bank001'
  | 'bank033'
  | 'bank041'
  | 'bank070'
  | 'bank104'
  | 'bank121'
  | 'bank237'
  | 'bank341'
  | 'bank389'
  | 'bank748'
  | 'bank756'
  | 'app_qrcode'
  | 'mfa'
  | 'otp'
  | 'otp_offline'
  | (string & Record<never, never>);

/**
 * Claims of the GOV.BR access token (decode with decodeJwtPayload).
 * Claims do access token do GOV.BR (decodifique com decodeJwtPayload).
 */
export interface AccessTokenClaims {
  /** User's CPF / CPF do usuário */
  sub: string;
  /** User's CPF / CPF do usuário */
  preferred_username?: string;
  /** Client ID / Client ID */
  aud: string | string[];
  /** Issuer / Emissor */
  iss: string;
  /** Granted scopes / Escopos concedidos */
  scope: string | string[];
  /** Authentication methods used / Métodos de autenticação utilizados */
  amr?: AuthenticationMethod[];
  /** Expiration (epoch seconds) / Expiração (segundos epoch) */
  exp: number;
  /** Issued at (epoch seconds) / Emitido em (segundos epoch) */
  iat: number;
  /** Token ID / ID do token */
  jti?: string;
  /** CNPJ (only for PJ digital certificate logins) / CNPJ (somente em login com certificado PJ) */
  cnpj?: string;
  [claim: string]: unknown;
}

/**
 * User information from GOV.BR
 * Informações do usuário do GOV.BR
 */
export interface UserInfo {
  /** User's CPF / CPF do usuário */
  sub: string;
  /** User's full name / Nome completo do usuário */
  name: string;
  /** Profile page URL / URL da página de perfil */
  profile?: string;
  /** User's email / Email do usuário */
  email?: string;
  /** User's phone number / Número de telefone do usuário */
  phone_number?: string;
  /** Email verification status / Status de verificação do email */
  email_verified?: boolean;
  /** Phone number verification status / Status de verificação do telefone */
  phone_number_verified?: boolean;
  /**
   * Protected picture URL; fetch it with the access token
   * URL protegida da foto; busque-a com o access token
   */
  picture?: string;
  /**
   * Not documented for userinfo; read it from the id_token claims instead.
   * Não documentado no userinfo; leia-o das claims do id_token.
   */
  amr?: AuthenticationMethod[];
  /** User's social name / Nome social do usuário */
  social_name?: string;
  /**
   * Not documented for userinfo; read it from the id_token claims instead.
   * Não documentado no userinfo; leia-o das claims do id_token.
   */
  cnpj?: string;
}

/**
 * Trust level information
 * Informação de nível de confiabilidade
 */
export interface ConfiabilidadeNivel {
  /** Trust level ID / ID do nível de confiabilidade */
  id: string;
  /** Last update date / Data da última atualização */
  dataAtualizacao: string;
}

/**
 * Trust seal information
 * Informação de selo de confiabilidade
 */
export interface ConfiabilidadeSelo {
  /** Trust seal ID / ID do selo de confiabilidade */
  id: string;
  /** Last update date / Data da última atualização */
  dataAtualizacao: string;
}

/**
 * Power of attorney status
 * Situação da procuração eletrônica
 */
export type ProcuracaoStatus =
  | 'ACTIVE'
  | 'CANCELED'
  | 'CANCELED_BY_ACCOUNT_LOCK'
  | 'CANCELED_BY_ACCOUNT_REMOVAL'
  | 'CANCELED_BY_ACCOUNT_REREGISTER'
  | 'EXPIRED'
  | 'RENOUNCED'
  | 'REVOKED';

/**
 * Account (grantor or agent) referenced by a power of attorney
 * Conta (outorgante ou procurador) referenciada por uma procuração
 */
export interface ProcuracaoConta {
  /** Account identifier / Identificador da conta */
  id: string;
  /** Person's full name / Nome completo da pessoa */
  name: string;
  /** Person's address / Endereço da pessoa */
  address?: string;
}

/**
 * Service covered by a power of attorney
 * Serviço coberto por uma procuração
 */
export interface ProcuracaoServico {
  /** Client system identifier / Identificador do sistema cliente */
  clientId: string;
  /** Service numeric code / Código numérico do serviço */
  serviceId: number;
  /** Service name / Nome do serviço */
  serviceName?: string;
}

/**
 * Electronic power of attorney (Procuração Eletrônica GOV.BR)
 * Procuração Eletrônica GOV.BR
 */
export interface Procuracao {
  /** Power of attorney ID / ID da procuração */
  id: number;
  /** Grantor (who delegates) / Outorgante (quem delega poderes) */
  grantorAccount: ProcuracaoConta;
  /** Agent (who represents) / Procurador (quem recebe poderes) */
  agentAccount: ProcuracaoConta;
  /** Creation date in UTC / Data de criação em UTC */
  createdAtUtc: string;
  /** Expiration date in UTC / Data de expiração em UTC */
  expiresAtUtc: string;
  /** Revocation date in UTC, if revoked / Data de revogação em UTC, se revogada */
  revokedAtUtc: string | null;
  /** Renouncement date in UTC, if renounced / Data de renúncia em UTC, se renunciada */
  renouncedAtUtc: string | null;
  /** Cancellation date in UTC, if canceled / Data de cancelamento em UTC, se cancelada */
  canceledAtUtc: string | null;
  /** Current status / Situação atual */
  status: ProcuracaoStatus;
  /** Date of the current status in UTC / Data da situação atual em UTC */
  statusAtUtc?: string;
  /** Services usable with this power of attorney / Serviços utilizáveis com esta procuração */
  services: ProcuracaoServico[];
}

/**
 * Filters for querying powers of attorney
 * Filtros para consulta de procurações
 */
export interface GetProcuracoesFilters {
  /** Grantor's CPF / CPF do outorgante */
  outorgante?: string;
  /** Agent's CPF / CPF do procurador */
  procurador?: string;
  /** Client system identifier (must match the token's aud claim) / Identificador do sistema cliente (deve coincidir com o claim aud do token) */
  clientId?: string;
  /** Status filter, e.g. "ativo" / Filtro de situação, ex: "ativo" */
  situacao?: string;
}

/**
 * Response of the powers of attorney query
 * Resposta da consulta de procurações
 */
export interface GetProcuracoesResponse {
  /** Powers of attorney found / Procurações encontradas */
  poas: Procuracao[];
}

/**
 * Access history entry for a power of attorney usage.
 * Registering usage is MANDATORY per GOV.BR documentation.
 *
 * Registro de histórico de acesso de uso de procuração.
 * O registro de uso é OBRIGATÓRIO conforme documentação do GOV.BR.
 */
export interface ProcuracaoHistoricoAcesso {
  /** Client system identifier (must match the token's aud claim) / Identificador do sistema cliente (deve coincidir com o claim aud do token) */
  clientId: string;
  /** Service numeric code / Código numérico do serviço */
  serviceId: number;
  /** Event timestamp, e.g. "2023-10-05T10:11:47.000" / Data e hora do evento, ex: "2023-10-05T10:11:47.000" */
  instanteEvento: string;
}

/**
 * Response of the access history registration
 * Resposta do registro de histórico de acesso
 */
export interface ProcuracaoHistoricoAcessoResponse {
  /** Generated history entry ID / ID do registro de histórico gerado */
  id: number;
}
/**
 * Reliability level as reported in the id_token (reliability_info.level).
 * Nível de confiabilidade conforme informado no id_token (reliability_info.level).
 */
export type ReliabilityLevel = 'bronze' | 'silver' | 'gold';

/**
 * Reliability information embedded in the id_token when the
 * govbr_confiabilidades_idtoken scope is requested.
 *
 * Informações de confiabilidade embutidas no id_token quando o escopo
 * govbr_confiabilidades_idtoken é solicitado.
 */
export interface ReliabilityInfo {
  /** Account level / Nível da conta */
  level: ReliabilityLevel;
  /** Trust seals held by the account / Selos de confiabilidade da conta */
  reliabilities: Array<{
    /** Seal ID, e.g. "801" / ID do selo, ex: "801" */
    id: string;
    /** Last update, e.g. "2025-07-02T14:17:16.001-0300" / Última atualização */
    updatedAt: string;
  }>;
}

/**
 * Claims of the GOV.BR id_token.
 * Claims do id_token do GOV.BR.
 */
export interface IdTokenClaims {
  /** User's CPF / CPF do usuário */
  sub: string;
  /** User's CPF / CPF do usuário */
  preferred_username?: string;
  /** Issuer / Emissor */
  iss: string;
  /** Audience (client ID) / Audiência (client ID) */
  aud: string | string[];
  /** Expiration (epoch seconds) / Expiração (segundos epoch) */
  exp: number;
  /** Issued at (epoch seconds) / Emitido em (segundos epoch) */
  iat: number;
  /** Authentication time (epoch seconds) / Momento da autenticação (segundos epoch) */
  auth_time?: number;
  /** Nonce sent on the authorization request / Nonce enviado na requisição de autorização */
  nonce?: string;
  /** Token ID / ID do token */
  jti?: string;
  /** Granted scopes / Escopos concedidos */
  scope?: string | string[];
  /** Authentication methods used / Métodos de autenticação utilizados */
  amr?: AuthenticationMethod[];
  /** User's full name / Nome completo do usuário */
  name?: string;
  /** User's social name / Nome social do usuário */
  social_name?: string;
  /** Email (only when verified) / Email (somente quando verificado) */
  email?: string;
  /** Email verified — GOV.BR may send it as a string / Email verificado — o GOV.BR pode enviá-lo como string */
  email_verified?: boolean | 'true' | 'false';
  /** Phone (only when verified) / Telefone (somente quando verificado) */
  phone_number?: string;
  /** Phone verified — GOV.BR may send it as a string / Telefone verificado — o GOV.BR pode enviá-lo como string */
  phone_number_verified?: boolean | 'true' | 'false';
  /** Profile page URL / URL da página de perfil */
  profile?: string;
  /** Protected picture URL (fetch with the access token) / URL protegida da foto (busque com o access token) */
  picture?: string;
  /** Reliability info / Informações de confiabilidade */
  reliability_info?: ReliabilityInfo;
  /** CNPJ (only for PJ digital certificate logins) / CNPJ (somente em login com certificado PJ) */
  cnpj?: string;
  /** Company name from the PJ certificate / Razão social do certificado PJ */
  cnpj_certificate_name?: string;
  [claim: string]: unknown;
}

/**
 * Options for id_token verification.
 * Opções para verificação do id_token.
 */
export interface VerifyIdTokenOptions {
  /**
   * Nonce returned by generateAuthorizationUrl (persisted in session). Required.
   * Nonce retornado por generateAuthorizationUrl (persistido em sessão). Obrigatório.
   */
  nonce: string;
  /**
   * Expected audience. Defaults to the configured clientId.
   * Audiência esperada. Padrão: o clientId configurado.
   */
  audience?: string;
  /**
   * Allowed clock skew in seconds. Defaults to 60.
   * Tolerância de relógio em segundos. Padrão: 60.
   */
  clockTolerance?: number;
}

/**
 * Company linked to a CPF (scope govbr_empresa).
 * Empresa vinculada a um CPF (escopo govbr_empresa).
 */
export interface Empresa {
  /** Company CNPJ / CNPJ da empresa */
  cnpj: string;
  /** Legal name from Receita Federal / Razão social da Receita Federal */
  razaoSocial: string;
  /** Link creation date / Data da vinculação */
  dataCriacao: string;
}

/**
 * Role of a person in a company.
 * Atuação de uma pessoa em uma empresa.
 */
export type AtuacaoEmpresa =
  | 'SOCIO'
  | 'CONTADOR'
  | 'REPRESENTANTE_LEGAL'
  | 'COLABORADOR'
  | 'NAO_ATUANTE'
  | (string & Record<never, never>);

/**
 * A person's participation in a company (scope govbr_empresa).
 * Participação de uma pessoa em uma empresa (escopo govbr_empresa).
 */
export interface ParticipanteEmpresa {
  /** Person's CPF / CPF da pessoa */
  cpf: string;
  /** Role in the company / Atuação na empresa */
  atuacao: AtuacaoEmpresa;
  /** Whether this person registered the link — GOV.BR sends it as a string / Se esta pessoa cadastrou o vínculo — o GOV.BR envia como string */
  cadastrador: boolean | 'true' | 'false';
  /** CPF of who registered the link (absent when cadastrador is true) / CPF de quem cadastrou (ausente quando cadastrador é true) */
  cpfCadastrador?: string;
  /** Link creation date / Data de criação do vínculo */
  dataCriacao: string;
  /** Link expiration date / Data de expiração do vínculo */
  dataExpiracao?: string;
}

/**
 * Digital certificate used to log in (scope govbr_recupera_certificadox509).
 * Certificado digital usado no login (escopo govbr_recupera_certificadox509).
 */
export interface CertificadoInfo {
  /** Cloud certificate provider (cloud certificates only) / Provedor do certificado em nuvem (somente nuvem) */
  provider?: string;
  /** Authentication methods, usually ["x509"] / Métodos de autenticação, geralmente ["x509"] */
  amr: string[];
  /** Certificate name / Nome do certificado */
  certificate: string;
  /** "device" for A1/A3, "cloud" for cloud certificates / "device" para A1/A3, "cloud" para certificados em nuvem */
  type: 'device' | 'cloud' | (string & Record<never, never>);
}

/**
 * Parameters for the seals catalog URL.
 * Parâmetros da URL do catálogo de selos.
 */
export interface CatalogoConfiabilidadesParams {
  /**
   * Level IDs the user must reach (1 Bronze, 2 Prata, 3 Ouro), or the raw
   * `niveis` value. Optional.
   * IDs de nível que o usuário deve atingir (1 Bronze, 2 Prata, 3 Ouro), ou
   * o valor bruto de `niveis`. Opcional.
   */
  niveis?: number[] | string;
  /**
   * "all" requires every level (niveis=2,3); "any" requires one of them
   * (niveis=(2/3)). Defaults to "all".
   * "all" exige todos os níveis (niveis=2,3); "any" exige um deles
   * (niveis=(2/3)). Padrão: "all".
   */
  match?: 'all' | 'any';
  /**
   * Where to return after the catalog. Defaults to the configured redirectUri.
   * Para onde voltar após o catálogo. Padrão: o redirectUri configurado.
   */
  redirectUri?: string;
}
