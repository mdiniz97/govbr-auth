# GOV.BR Authentication Library

[![npm version](https://badge.fury.io/js/govbr-auth.svg)](https://badge.fury.io/js/govbr-auth)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

English | [Português](./README.md)

A TypeScript/JavaScript library for integrating with GOV.BR authentication services.

## 🚀 Features

- ✨ Full TypeScript support
- 🔒 PKCE implementation for enhanced security
- 🌐 Support for staging and production environments
- 🔄 Complete OAuth 2.0 and OpenID Connect flow management
- 🛡️ id_token verification (RS256 signature, issuer, audience, expiration and nonce)
- 🌟 Trust levels, seals and the seals catalog
- 🏢 Companies linked to the CPF (`govbr_empresa`) and the digital certificate used to log in
- 📜 Electronic Power of Attorney (query and access registration)
- 📡 Request management with Axios

## 📦 Installation

```bash
npm install govbr-auth
```

## 🎯 Use Cases

### 1. Basic Authentication

```typescript
import { GovBRAuth } from 'govbr-auth';

// Initialize the client
const auth = new GovBRAuth({
  clientId: 'your-client-id',
  clientSecret: 'your-client-secret',
  redirectUri: 'https://your-app.com/callback',
  environment: 'staging' // or 'production'
});

// 1. Generate authorization URL
const { url, state, nonce, codeVerifier } = auth.generateAuthorizationUrl();
// Persist state, nonce and codeVerifier (e.g. in session) and redirect the user to url

// 2. In callback, validate the received state (CSRF protection) and exchange code for tokens
const tokens = await auth.getTokens(code, codeVerifier);

// 3. Verify the id_token (signature, issuer, audience, expiration and nonce)
const claims = await auth.verifyIdToken(tokens.id_token, { nonce });
// claims.sub is the user's CPF

// 4. Get user information
const userInfo = await auth.getUserInfo(tokens.access_token);
```

### 2. Trust Level Verification

With the `govbr_confiabilidades_idtoken` scope (default), the level and seals come in the id_token itself:

```typescript
const claims = await auth.verifyIdToken(tokens.id_token, { nonce });

claims.reliability_info?.level; // 'bronze' | 'silver' | 'gold'
claims.reliability_info?.reliabilities; // [{ id: '801', updatedAt: '...' }]

// Or query the seals through the API
const seals = await auth.getConfiabilidadeSelos(tokens.access_token, claims.sub);
```

### 3. Logout

```typescript
const logoutUrl = auth.generateLogoutUrl('https://your-app.com');
// Redirect to logoutUrl
```

## 📚 Complete API

### `GovBRAuth`

#### Constructor

```typescript
const auth = new GovBRAuth({
  clientId: 'your-client-id',
  clientSecret: 'your-client-secret',
  redirectUri: 'https://your-app.com/callback',
  environment: 'production', // optional, default: 'production'
  scopes: ['openid', 'email', 'profile'] // optional
});
```

#### Methods

##### `generateAuthorizationUrl()`

Generates the authorization URL along with the values that must be persisted (e.g. in session) to complete the flow: `state` (validation on callback is mandatory, per GOV.BR documentation), `nonce` and `codeVerifier` (PKCE, required by `getTokens`).

```typescript
// Basic usage
const { url, state, nonce, codeVerifier, codeChallenge } = auth.generateAuthorizationUrl();

// With custom parameters
const request = auth.generateAuthorizationUrl({
  state: 'custom-state',
  nonce: 'custom-nonce'
});

// Example with Express
app.get('/login', (req, res) => {
  const { url, state, codeVerifier } = auth.generateAuthorizationUrl();

  // Persist to validate/complete the flow in the callback
  req.session.state = state;
  req.session.codeVerifier = codeVerifier;

  res.redirect(url);
});
```

##### `getTokens()`

Exchanges the authorization code for access tokens.

```typescript
// In OAuth callback
app.get('/callback', async (req, res) => {
  const { code, state } = req.query;
  const { codeVerifier, state: savedState } = req.session;

  // State validation is mandatory (CSRF protection)
  if (!state || state !== savedState) {
    return res.status(400).json({ error: 'invalid state' });
  }

  try {
    const tokens = await auth.getTokens(code, codeVerifier);
    // tokens.access_token - Token to access resources
    // tokens.id_token - Token with user information
    // tokens.expires_in - Expiration time in seconds
    const claims = await auth.verifyIdToken(tokens.id_token, { nonce: req.session.nonce });
  } catch (error) {
    // error.code: 'API_ERROR' | 'INVALID_ID_TOKEN' | ...
    // error.providerCode: GOV.BR code, e.g. 'invalid_grant'
    console.error('Error getting tokens:', error);
  }
});
```

##### `verifyIdToken()`

Verifies the id_token as the GOV.BR technical guide requires: RS256 signature against the `/jwk` keys, `iss`, `aud`, `exp`, `iat` and `nonce`. Returns typed claims (`IdTokenClaims`) or throws `GovBRAuthError` with code `INVALID_ID_TOKEN` (invalid token) or `API_ERROR` (GOV.BR keys could not be fetched). Keys are cached for 1 hour and refetched when an unknown `kid` shows up.

```typescript
const claims = await auth.verifyIdToken(tokens.id_token, {
  nonce: req.session.nonce, // required
  audience: 'other-client-id', // optional, default: clientId
  clockTolerance: 60 // optional, in seconds
});
```

> The id_token identifies the user in your backend. Do not send it to APIs: use the access_token for authorized calls.

##### `getUserInfo()`

Gets information about the authenticated user.

```typescript
// Example with email validation
const userInfo = await auth.getUserInfo(accessToken);

if (!userInfo.email_verified) {
  throw new Error('Email not verified');
}

// Example with social name
const displayName = userInfo.social_name || userInfo.name;

// Example of complete profile
const profile = {
  id: userInfo.sub,
  name: userInfo.name,
  email: userInfo.email,
  picture: userInfo.picture,
  socialName: userInfo.social_name,
  phoneNumber: userInfo.phone_number,
  phoneVerified: userInfo.phone_number_verified
};
```

##### `getConfiabilidadeNiveis()`

> ⚠️ **Deprecated.** GOV.BR states that new integrations must not use this API. Use `reliability_info` from the id_token (`verifyIdToken`) or `getConfiabilidadeSelos()`.

The API returns ids like `"2 (Prata)"`. Use `parseConfiabilidadeId()` to get the number.

```typescript
const levels = await auth.getConfiabilidadeNiveis(accessToken, cpf);
const hasSilver = levels.some((l) => parseConfiabilidadeId(l.id) === NIVEIS.PRATA);
```

##### `getConfiabilidadeSelos()`

Gets the user's trust seals. The API returns ids like `"801 (certificado_digital)"`; the id_token carries only `"801"`. `getSeloInfo()` accepts both.

```typescript
import { getSeloInfo, hasMinimumLevel } from 'govbr-auth';

const seals = await auth.getConfiabilidadeSelos(accessToken, cpf);
const hasDigitalCertificate = seals.some((s) => getSeloInfo(s.id)?.nome === 'certificado_digital');

// Minimum level middleware using the verified id_token
function requireLevel(minimum) {
  return (req, res, next) => {
    if (!hasMinimumLevel(req.session.claims.reliability_info?.level, minimum)) {
      // Send the user to the catalog to raise their level
      return res.redirect(auth.generateCatalogoConfiabilidadesUrl({ niveis: [NIVEIS.PRATA] }));
    }
    next();
  };
}

app.get('/secure-area', requireLevel('silver'), handler);
```

The full catalog is in `SELOS` (id, name, level and whether it was discontinued).

##### `generateCatalogoConfiabilidadesUrl()`

Builds the seals catalog URL, where the user raises their account level. `match: 'all'` (default) requires every level (`niveis=2,3`); `match: 'any'` requires one of them (`niveis=(2/3)`).

```typescript
const url = auth.generateCatalogoConfiabilidadesUrl({
  niveis: [NIVEIS.PRATA, NIVEIS.OURO],
  match: 'any'
});
```

##### `getUserPicture()`

Gets the user's photo as Base64 (the `picture` URL is protected and needs the access token).

```typescript
const base64 = await auth.getUserPicture(accessToken);
```

##### `getEmpresas()` / `getParticipanteEmpresa()`

Require the `govbr_empresa` scope.

```typescript
const auth = new GovBRAuth({ ...config, scopes: [...DEFAULT_SCOPES, SCOPES.EMPRESA] });

const companies = await auth.getEmpresas(accessToken, cpf);
// [{ cnpj, razaoSocial, dataCriacao }]

const participant = await auth.getParticipanteEmpresa(accessToken, companies[0].cnpj, cpf);
// participant.atuacao: 'SOCIO' | 'CONTADOR' | 'REPRESENTANTE_LEGAL' | 'COLABORADOR' | 'NAO_ATUANTE'
```

##### `getCertificadoInfo()`

Requires the `govbr_recupera_certificadox509` scope. Returns `{ provider?, amr, certificate, type }`, where `type` is `'device'` (A1/A3) or `'cloud'`.

##### `getProcuracoes()`

Queries the electronic powers of attorney (Procuração Eletrônica) in which the authenticated user is the agent. Requires the `poav2_retrievePoasByAgentAccountIdAndGrantorAccountIdAndClientIdAndIsActive_agent` scope in the access token.

```typescript
const { poas } = await auth.getProcuracoes(accessToken, {
  outorgante: '99999999999', // grantor's CPF
  procurador: '11111111111', // authenticated agent's CPF
  clientId: 'your-client-id', // must match the token's aud claim
  situacao: 'ativo'
});

// Powers of attorney are issued for specific services —
// check that one exists for the requested service
const poa = poas.find((p) => p.services.some((s) => s.serviceId === 10));
```

##### `registrarAcessoProcuracao()`

Registers the access history when using a power of attorney. **Registering usage is mandatory** per GOV.BR documentation. Requires the `poav2_createPoaAccessHistory_agent` scope in the access token.

```typescript
await auth.registrarAcessoProcuracao(accessToken, poa.id, {
  clientId: 'your-client-id',
  serviceId: 10,
  instanteEvento: '2023-10-05T10:11:47.000'
});
```

##### `generateLogoutUrl()`

Generates the URL to perform user logout.

```typescript
// Basic logout
app.get('/logout', (req, res) => {
  const logoutUrl = auth.generateLogoutUrl('https://your-app.com');

  req.session.destroy(() => {
    res.redirect(logoutUrl);
  });
});

// Logout with custom callback
app.get('/logout', (req, res) => {
  const logoutUrl = auth.generateLogoutUrl('https://your-app.com/post-logout');

  // Clear session data
  req.session.destroy(() => {
    res.redirect(logoutUrl);
  });
});

// Post-logout handling
app.get('/post-logout', (req, res) => {
  res.render('logout-success', {
    message: 'Logout successful'
  });
});
```

## 🔒 Security Considerations

1. **Token Storage**

   - Never store tokens in localStorage
   - Use httpOnly cookies for tokens
   - Implement refresh tokens properly

2. **HTTPS**

   - Use HTTPS in production
   - Configure HSTS
   - Keep certificates up to date

3. **Validation**

   - Validate `state` on callback
   - Verify the id_token with `verifyIdToken()` (signature, issuer, audience, expiration and nonce)
   - Do not send the id_token to APIs; use the access_token
   - Keep the server clock in sync (NTP): a wrong clock causes `invalid_id_token`

4. **Security**

   - Never expose client_secret in frontend
   - Use environment variables
   - Rotate secrets periodically

5. **GOV.BR requirements**

   - In mobile apps, do not use a WebView: open the login in the system browser
   - Production credentials require an official government domain (Portaria SGD/MGI nº 7.076/2024)

6. **Sessions**
   - Implement proper timeouts
   - Allow only one session per user
   - Monitor suspicious login attempts

## 🤝 Contributing

1. Fork the project
2. Create your feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit your changes (`git commit -m 'Add: new feature'`)
4. Push to the branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

## 📄 License

MIT © [@mdiniz97](github.com/mdiniz97)
