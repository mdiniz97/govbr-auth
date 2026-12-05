import type { ReliabilityLevel } from '../types';

/**
 * Scopes documented by GOV.BR.
 * Escopos documentados pelo GOV.BR.
 */
export const SCOPES = {
  OPENID: 'openid',
  EMAIL: 'email',
  PROFILE: 'profile',
  PHONE: 'phone',
  /** Reliability APIs / APIs de confiabilidade */
  CONFIABILIDADES: 'govbr_confiabilidades',
  /** reliability_info in the id_token / reliability_info no id_token */
  CONFIABILIDADES_IDTOKEN: 'govbr_confiabilidades_idtoken',
  /** Companies linked to the CPF / Empresas vinculadas ao CPF */
  EMPRESA: 'govbr_empresa',
  /** Digital certificate info / Informações do certificado digital */
  RECUPERA_CERTIFICADO_X509: 'govbr_recupera_certificadox509'
} as const;

/**
 * Account level IDs used by the levels API and the seals catalog.
 * IDs de nível usados pela API de níveis e pelo catálogo de selos.
 */
export const NIVEIS = {
  BRONZE: 1,
  PRATA: 2,
  OURO: 3
} as const;

export type NivelId = (typeof NIVEIS)[keyof typeof NIVEIS];

const LEVEL_RANK: Record<ReliabilityLevel, number> = { bronze: 1, silver: 2, gold: 3 };

/**
 * Whether a reliability level (from reliability_info.level) meets a minimum.
 * Se um nível de confiabilidade (de reliability_info.level) atinge um mínimo.
 *
 * @example hasMinimumLevel(claims.reliability_info?.level, 'silver')
 */
export function hasMinimumLevel(level: string | undefined, minimum: ReliabilityLevel): boolean {
  const rank = level === undefined ? undefined : (LEVEL_RANK as Record<string, number>)[level];
  return typeof rank === 'number' && rank >= LEVEL_RANK[minimum];
}

/**
 * Seal catalog entry.
 * Entrada do catálogo de selos.
 */
export interface SeloInfo {
  id: number;
  nome: string;
  nivel: ReliabilityLevel;
  /** Seal no longer issued / Selo não é mais emitido */
  descontinuado?: boolean;
}

const selo = (
  id: number,
  nome: string,
  nivel: ReliabilityLevel,
  descontinuado?: boolean
): SeloInfo => (descontinuado ? { id, nome, nivel, descontinuado } : { id, nome, nivel });

/**
 * Seal catalog from the GOV.BR technical guide, keyed by seal ID.
 * Catálogo de selos do roteiro técnico do GOV.BR, indexado pelo ID do selo.
 */
export const SELOS: Readonly<Record<number, SeloInfo>> = Object.freeze(
  Object.fromEntries(
    [
      selo(101, 'kba_previdencia', 'bronze'),
      selo(201, 'cadastro_basico', 'bronze'),
      selo(301, 'servidor_publico', 'silver', true),
      selo(401, 'biovalid_facial', 'silver'),
      selo(501, 'balcao_sat_previdencia', 'bronze'),
      selo(502, 'balcao_denatran', 'bronze'),
      selo(503, 'balcao_correios', 'bronze'),
      selo(504, 'balcao', 'bronze'),
      selo(601, 'balcao_nai_previdencia', 'bronze'),
      selo(602, 'bb_internet_banking', 'silver'),
      selo(603, 'banrisul_internet_banking', 'silver'),
      selo(604, 'bradesco_internet_banking', 'silver'),
      selo(605, 'cef_internet_banking', 'silver'),
      selo(606, 'brb_internet_banking', 'silver'),
      selo(607, 'sicoob_internet_banking', 'silver'),
      selo(608, 'santander_internet_banking', 'silver'),
      selo(609, 'agibank_internet_banking', 'silver'),
      selo(610, 'itau_internet_banking', 'silver'),
      selo(618, 'mercantil_internet_banking', 'silver'),
      selo(624, 'sicred_internet_banking', 'silver'),
      selo(625, 'picpay_internet_banking', 'silver'),
      selo(626, 'nubank_internet_banking', 'silver'),
      selo(627, 'btgpactual_internet_banking', 'silver'),
      selo(628, 'inter_internet_banking', 'silver'),
      selo(629, 'c6_internet_banking', 'silver'),
      selo(630, 'bmg_internet_banking', 'silver'),
      selo(701, 'tse_facial', 'gold'),
      selo(702, 'biometria_digital', 'gold'),
      selo(801, 'certificado_digital', 'gold'),
      selo(901, 'cin_facial', 'gold')
    ].map((s) => [s.id, s])
  )
);

/**
 * Extracts the numeric ID from a seal or level ID. The API returns
 * "101 (kba_previdencia)" while the id_token returns "101".
 *
 * Extrai o ID numérico de um selo ou nível. A API retorna
 * "101 (kba_previdencia)" enquanto o id_token retorna "101".
 */
export function parseConfiabilidadeId(id: string | number): number | undefined {
  if (typeof id === 'number') {
    return Number.isInteger(id) ? id : undefined;
  }
  const match = /^\s*(\d+)/.exec(id);
  return match ? Number(match[1]) : undefined;
}

/**
 * Looks up a seal in the catalog from any ID format.
 * Busca um selo no catálogo a partir de qualquer formato de ID.
 */
export function getSeloInfo(id: string | number): SeloInfo | undefined {
  const numeric = parseConfiabilidadeId(id);
  return numeric === undefined ? undefined : SELOS[numeric];
}
