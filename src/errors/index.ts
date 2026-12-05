/**
 * Error codes raised by the library itself (not by GOV.BR).
 * Códigos de erro gerados pela própria biblioteca (não pelo GOV.BR).
 */
export type GovBRAuthErrorCode =
  | 'API_ERROR'
  | 'CONFIG_ERROR'
  | 'INVALID_CPF'
  | 'INVALID_CNPJ'
  | 'INVALID_ID_TOKEN'
  | (string & Record<never, never>);

export class GovBRAuthError extends Error {
  constructor(
    message: string,
    public readonly code: GovBRAuthErrorCode,
    public readonly statusCode?: number,
    public readonly originalError?: Error,
    public readonly responseData?: unknown,
    /**
     * Error code returned by GOV.BR, when present (e.g. "invalid_grant",
     * "ACCESSTOKEN_SCOPE_MUSTCONTAINSEXPECTEDSCOPE").
     * Código de erro retornado pelo GOV.BR, quando presente (ex: "invalid_grant",
     * "ACCESSTOKEN_SCOPE_MUSTCONTAINSEXPECTEDSCOPE").
     */
    public readonly providerCode?: string
  ) {
    super(message);
    this.name = 'GovBRAuthError';
    Error.captureStackTrace(this, this.constructor);
  }
}
