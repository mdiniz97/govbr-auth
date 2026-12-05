# govbr-auth

## 0.3.0

### Minor Changes

- 6bd1aba: Novas APIs do roteiro técnico do GOV.BR.

  - `getUserPicture()`: foto do usuário em Base64 (`/userinfo/picture`).
  - `getEmpresas()` e `getParticipanteEmpresa()`: empresas vinculadas ao CPF e atuação da pessoa no CNPJ (escopo `govbr_empresa`). O CNPJ é validado (14 dígitos) antes de entrar na URL; valores inválidos lançam `GovBRAuthError` com código `INVALID_CNPJ`.
  - `getCertificadoInfo()`: certificado digital usado no login (escopo `govbr_recupera_certificadox509`).
  - `generateCatalogoConfiabilidadesUrl()`: URL do catálogo de selos, para o usuário elevar o nível da conta.
  - Constantes `SCOPES`, `NIVEIS`, `SELOS` (catálogo completo, com o selo 301 marcado como descontinuado) e `DEFAULT_SCOPES`.
  - Helpers `hasMinimumLevel()`, `parseConfiabilidadeId()` e `getSeloInfo()`. Os dois últimos aceitam o formato da API (`"801 (certificado_digital)"`) e o do id_token (`"801"`).

  A documentação foi corrigida: os exemplos antigos comparavam ids como `'prata'` e `'certificado_digital'`, que não são os valores retornados pelo GOV.BR.

- b3cbb8d: Tipos alinhados ao roteiro técnico do GOV.BR.

  - `UserInfo.amr` agora é opcional: o GOV.BR não documenta `amr` na resposta do userinfo. Leia-o das claims do id_token (`verifyIdToken`). Código TypeScript que acessa `userInfo.amr` sem checar `undefined` passa a dar erro de compilação.
  - `UserInfo` ganhou `profile`.
  - `TokenResponse` ganhou `scope`.
  - Novo tipo `AuthenticationMethod` com os métodos conhecidos (`passwd`, `x509_*`, `bankNNN`, `app_qrcode`, `mfa`, `otp`, `otp_offline`). Continua aceitando qualquer string, porque o GOV.BR pode adicionar métodos novos.
  - Novo tipo `AccessTokenClaims`, para uso com `decodeJwtPayload()`.

- f1fc517: Validação do id_token e endurecimento de segurança, conforme o roteiro técnico do GOV.BR.

  **Novidades:**

  - `verifyIdToken(idToken, { nonce })`: valida a assinatura RS256 com as chaves do endpoint `/jwk`, além de `iss`, `aud`, `exp`, `iat`, `nbf` e `nonce`. Retorna as claims tipadas (`IdTokenClaims`, incluindo `reliability_info`). As chaves ficam em cache por 1 hora e são buscadas novamente quando aparece um `kid` desconhecido. Buscas forçadas têm intervalo mínimo de 60 s e chamadas concorrentes compartilham uma requisição. Falha ao buscar as chaves lança `API_ERROR`, não `INVALID_ID_TOKEN`. Também exige `sub` e confere `azp` quando há várias audiências (OIDC Core 3.1.3.7). Sem dependências novas (usa `node:crypto`).
  - `decodeJwtPayload()`: decodifica um JWT sem verificar (para o access token).
  - `GovBRAuthError.providerCode`: código de erro devolvido pelo GOV.BR (`invalid_grant`, `ACCESSTOKEN_SCOPE_MUSTCONTAINSEXPECTEDSCOPE`, etc.).
  - Mensagens de erro no formato `erro_description` (usado em parte da documentação do GOV.BR) agora são lidas.

  **Correções:**

  - O CPF passado a `getConfiabilidadeNiveis()` e `getConfiabilidadeSelos()` agora é validado (11 dígitos, aceita `.` e `-`) antes de entrar no path da URL. Valores inválidos lançam `GovBRAuthError` com código `INVALID_CPF`.
  - O `poaId` de `registrarAcessoProcuracao()` agora é codificado na URL.
  - O construtor lança `GovBRAuthError` com código `CONFIG_ERROR` (antes, `Error` genérico; a mensagem não mudou).

  **Obsoleto:**

  - `getConfiabilidadeNiveis()` está marcado como `@deprecated`: o GOV.BR informa que novas integrações não devem usar a API de níveis. Use `reliability_info` do id_token ou `getConfiabilidadeSelos()`.

### Patch Changes

- c362e18: Atualiza `axios` para `^1.22.0`, que traz `form-data` 4.0.6 e corrige a vulnerabilidade crítica de `form-data` < 4.0.4 (boundary previsível em multipart).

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
