---
'govbr-auth': minor
---

Validação do id_token e endurecimento de segurança, conforme o roteiro técnico do GOV.BR.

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
