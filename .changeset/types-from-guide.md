---
'govbr-auth': minor
---

Tipos alinhados ao roteiro técnico do GOV.BR.

- `UserInfo.amr` agora é opcional: o GOV.BR não documenta `amr` na resposta do userinfo. Leia-o das claims do id_token (`verifyIdToken`). Código TypeScript que acessa `userInfo.amr` sem checar `undefined` passa a dar erro de compilação.
- `UserInfo` ganhou `profile`.
- `TokenResponse` ganhou `scope`.
- Novo tipo `AuthenticationMethod` com os métodos conhecidos (`passwd`, `x509_*`, `bankNNN`, `app_qrcode`, `mfa`, `otp`, `otp_offline`). Continua aceitando qualquer string, porque o GOV.BR pode adicionar métodos novos.
- Novo tipo `AccessTokenClaims`, para uso com `decodeJwtPayload()`.
