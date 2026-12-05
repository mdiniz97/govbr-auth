---
'govbr-auth': minor
---

Novas APIs do roteiro técnico do GOV.BR.

- `getUserPicture()`: foto do usuário em Base64 (`/userinfo/picture`).
- `getEmpresas()` e `getParticipanteEmpresa()`: empresas vinculadas ao CPF e atuação da pessoa no CNPJ (escopo `govbr_empresa`). O CNPJ é validado (14 dígitos) antes de entrar na URL; valores inválidos lançam `GovBRAuthError` com código `INVALID_CNPJ`.
- `getCertificadoInfo()`: certificado digital usado no login (escopo `govbr_recupera_certificadox509`).
- `generateCatalogoConfiabilidadesUrl()`: URL do catálogo de selos, para o usuário elevar o nível da conta.
- Constantes `SCOPES`, `NIVEIS`, `SELOS` (catálogo completo, com o selo 301 marcado como descontinuado) e `DEFAULT_SCOPES`.
- Helpers `hasMinimumLevel()`, `parseConfiabilidadeId()` e `getSeloInfo()`. Os dois últimos aceitam o formato da API (`"801 (certificado_digital)"`) e o do id_token (`"801"`).

A documentação foi corrigida: os exemplos antigos comparavam ids como `'prata'` e `'certificado_digital'`, que não são os valores retornados pelo GOV.BR.
