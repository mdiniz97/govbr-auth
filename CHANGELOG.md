# govbr-auth

## 0.2.0

### Minor Changes

- 6b5d71d: Correções de segurança no fluxo OAuth, suporte à API de Procuração Eletrônica e melhorias no tratamento de erros.

  **BREAKING CHANGES:**

  - `generateAuthorizationUrl()` agora retorna um objeto `AuthorizationRequest` (`{ url, state, nonce, codeVerifier, codeChallenge }`) em vez de uma string. Antes, o `codeVerifier`, `state` e `nonce` gerados internamente eram descartados, tornando impossível completar o PKCE via `getTokens()` e validar o `state` no callback (proteção CSRF exigida pela documentação do GOV.BR). Persista `state` e `codeVerifier` na sessão e redirecione para `url`.
  - O header Basic auth do `getTokens()` agora usa base64 padrão com padding (RFC 7617) em vez de base64url. Secrets que geravam `+`, `/` ou `=` na codificação causavam falha de autenticação.
  - Escopos padrão agora incluem `govbr_confiabilidades_idtoken`, conforme roteiro técnico do GOV.BR. Sobrescreva via `config.scopes` se necessário.

  **Novidades:**

  - Suporte à API de Procuração Eletrônica: `getProcuracoes()` e `registrarAcessoProcuracao()`.
  - `GovBRAuthError` agora extrai a mensagem de erro do corpo da resposta do GOV.BR (`error_description` ou `errors[].title`) e expõe `responseData` para depuração.
  - Novo utilitário `base64Encode` (base64 padrão com padding).

## 0.1.3

### Patch Changes

- 055be6f: Adjust auth methods
