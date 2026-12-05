# GOV.BR Authentication Library

[![npm version](https://badge.fury.io/js/govbr-auth.svg)](https://badge.fury.io/js/govbr-auth)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

[English](./README-en.md) | Português

Uma biblioteca em TypeScript/JavaScript para integração com os serviços de autenticação do GOV.BR.

## 🚀 Recursos

- ✨ Suporte completo a TypeScript
- 🔒 Implementação PKCE para segurança aprimorada
- 🌐 Suporte a ambientes de homologação e produção
- 🔄 Gerenciamento completo do fluxo OAuth 2.0 e OpenID Connect
- 🛡️ Validação do id_token (assinatura RS256, emissor, audiência, expiração e nonce)
- 🌟 Níveis de confiabilidade, selos e catálogo de selos
- 🏢 Empresas vinculadas ao CPF (`govbr_empresa`) e certificado digital usado no login
- 📜 Procuração Eletrônica (consulta e registro de acessos)
- 📡 Gerenciamento de requisições com Axios

## 📦 Instalação

```bash
npm install govbr-auth
```

## 🎯 Casos de Uso

### 1. Autenticação Básica

```typescript
import { GovBRAuth } from 'govbr-auth';

// Inicializar o cliente
const auth = new GovBRAuth({
  clientId: 'seu-client-id',
  clientSecret: 'seu-client-secret',
  redirectUri: 'https://sua-aplicacao.com/callback',
  environment: 'staging' // ou 'production'
});

// 1. Gerar URL de autorização
const { url, state, nonce, codeVerifier } = auth.generateAuthorizationUrl();
// Persistir state, nonce e codeVerifier (ex: na sessão) e redirecionar o usuário para url

// 2. No callback, validar o state recebido (proteção CSRF) e trocar o código por tokens
const tokens = await auth.getTokens(code, codeVerifier);

// 3. Validar o id_token (assinatura, emissor, audiência, expiração e nonce)
const claims = await auth.verifyIdToken(tokens.id_token, { nonce });
// claims.sub é o CPF do usuário

// 4. Obter informações do usuário
const userInfo = await auth.getUserInfo(tokens.access_token);
```

### 2. Verificação de Confiabilidade

Com o escopo `govbr_confiabilidades_idtoken` (padrão), o nível e os selos vêm no próprio id_token:

```typescript
const claims = await auth.verifyIdToken(tokens.id_token, { nonce });

claims.reliability_info?.level; // 'bronze' | 'silver' | 'gold'
claims.reliability_info?.reliabilities; // [{ id: '801', updatedAt: '...' }]

// Ou consultar os selos pela API
const selos = await auth.getConfiabilidadeSelos(tokens.access_token, claims.sub);
```

### 3. Logout

```typescript
const logoutUrl = auth.generateLogoutUrl('https://sua-aplicacao.com');
// Redirecionar para logoutUrl
```

## 📚 API Completa

### `GovBRAuth`

#### Construtor

```typescript
const auth = new GovBRAuth({
  clientId: 'seu-client-id',
  clientSecret: 'seu-client-secret',
  redirectUri: 'https://sua-aplicacao.com/callback',
  environment: 'production', // opcional, padrão: 'production'
  scopes: ['openid', 'email', 'profile'] // opcional
});
```

#### Métodos

##### `generateAuthorizationUrl()`

Gera a URL de autorização e os valores que devem ser persistidos (ex: na sessão) para completar o fluxo: `state` (validação obrigatória no callback, conforme documentação do GOV.BR), `nonce` e `codeVerifier` (PKCE, exigido pelo `getTokens`).

```typescript
// Uso básico
const { url, state, nonce, codeVerifier, codeChallenge } = auth.generateAuthorizationUrl();

// Com parâmetros personalizados
const request = auth.generateAuthorizationUrl({
  state: 'estado-personalizado',
  nonce: 'nonce-personalizado'
});

// Exemplo de uso com Express
app.get('/login', (req, res) => {
  const { url, state, codeVerifier } = auth.generateAuthorizationUrl();

  // Persistir para validar/completar o fluxo no callback
  req.session.state = state;
  req.session.codeVerifier = codeVerifier;

  res.redirect(url);
});
```

##### `getTokens()`

Troca o código de autorização por tokens de acesso.

```typescript
// No callback do OAuth
app.get('/callback', async (req, res) => {
  const { code, state } = req.query;
  const { codeVerifier, state: savedState } = req.session;

  // Validação do state é obrigatória (proteção CSRF)
  if (!state || state !== savedState) {
    return res.status(400).json({ error: 'state inválido' });
  }

  try {
    const tokens = await auth.getTokens(code, codeVerifier);
    // tokens.access_token - Token para acessar recursos
    // tokens.id_token - Token com informações do usuário
    // tokens.expires_in - Tempo de expiração em segundos
    const claims = await auth.verifyIdToken(tokens.id_token, { nonce: req.session.nonce });
  } catch (error) {
    // error.code: 'API_ERROR' | 'INVALID_ID_TOKEN' | ...
    // error.providerCode: código do GOV.BR, ex: 'invalid_grant'
    console.error('Erro ao obter tokens:', error);
  }
});
```

##### `verifyIdToken()`

Valida o id_token conforme o roteiro técnico do GOV.BR: assinatura RS256 com as chaves de `/jwk`, `iss`, `aud`, `exp`, `iat` e `nonce`. Retorna as claims tipadas (`IdTokenClaims`) ou lança `GovBRAuthError` com código `INVALID_ID_TOKEN` (token inválido) ou `API_ERROR` (falha ao buscar as chaves do GOV.BR). As chaves ficam em cache por 1 hora e são buscadas de novo quando aparece um `kid` desconhecido.

```typescript
const claims = await auth.verifyIdToken(tokens.id_token, {
  nonce: req.session.nonce, // obrigatório
  audience: 'outro-client-id', // opcional, padrão: clientId
  clockTolerance: 60 // opcional, em segundos
});
```

> O id_token serve para identificar o usuário no seu backend. Não o envie para APIs: para chamadas autorizadas, use o access_token.

##### `getUserInfo()`

Obtém informações do usuário autenticado.

```typescript
// Exemplo de uso com validação de email
const userInfo = await auth.getUserInfo(accessToken);

if (!userInfo.email_verified) {
  throw new Error('Email não verificado');
}

// Exemplo de uso com nome social
const displayName = userInfo.social_name || userInfo.name;

// Exemplo de perfil completo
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

> ⚠️ **Obsoleto.** O GOV.BR informa que novas integrações não devem usar esta API. Use `reliability_info` do id_token (`verifyIdToken`) ou `getConfiabilidadeSelos()`.

A API retorna ids no formato `"2 (Prata)"`. Use `parseConfiabilidadeId()` para obter o número.

```typescript
const niveis = await auth.getConfiabilidadeNiveis(accessToken, cpf);
const temPrata = niveis.some((n) => parseConfiabilidadeId(n.id) === NIVEIS.PRATA);
```

##### `getConfiabilidadeSelos()`

Obtém os selos de confiabilidade do usuário. A API retorna ids no formato `"801 (certificado_digital)"`; o id_token traz só `"801"`. `getSeloInfo()` aceita os dois.

```typescript
import { getSeloInfo, hasMinimumLevel } from 'govbr-auth';

const selos = await auth.getConfiabilidadeSelos(accessToken, cpf);
const temCertificadoDigital = selos.some((s) => getSeloInfo(s.id)?.nome === 'certificado_digital');

// Middleware de nível mínimo usando o id_token verificado
function requireLevel(minimo) {
  return (req, res, next) => {
    if (!hasMinimumLevel(req.session.claims.reliability_info?.level, minimo)) {
      // Mandar o usuário ao catálogo para elevar o nível
      return res.redirect(auth.generateCatalogoConfiabilidadesUrl({ niveis: [NIVEIS.PRATA] }));
    }
    next();
  };
}

app.get('/area-segura', requireLevel('silver'), handler);
```

O catálogo completo está em `SELOS` (id, nome, nível e se foi descontinuado).

##### `generateCatalogoConfiabilidadesUrl()`

Monta a URL do catálogo de selos, onde o usuário eleva o nível da conta. `match: 'all'` (padrão) exige todos os níveis (`niveis=2,3`); `match: 'any'` exige um deles (`niveis=(2/3)`).

```typescript
const url = auth.generateCatalogoConfiabilidadesUrl({
  niveis: [NIVEIS.PRATA, NIVEIS.OURO],
  match: 'any'
});
```

##### `getUserPicture()`

Obtém a foto do usuário em Base64 (a URL em `picture` é protegida e exige o access token).

```typescript
const base64 = await auth.getUserPicture(accessToken);
```

##### `getEmpresas()` / `getParticipanteEmpresa()`

Requerem o escopo `govbr_empresa`.

```typescript
const auth = new GovBRAuth({ ...config, scopes: [...DEFAULT_SCOPES, SCOPES.EMPRESA] });

const empresas = await auth.getEmpresas(accessToken, cpf);
// [{ cnpj, razaoSocial, dataCriacao }]

const participante = await auth.getParticipanteEmpresa(accessToken, empresas[0].cnpj, cpf);
// participante.atuacao: 'SOCIO' | 'CONTADOR' | 'REPRESENTANTE_LEGAL' | 'COLABORADOR' | 'NAO_ATUANTE'
```

##### `getCertificadoInfo()`

Requer o escopo `govbr_recupera_certificadox509`. Retorna `{ provider?, amr, certificate, type }`, com `type` `'device'` (A1/A3) ou `'cloud'`.

##### `getProcuracoes()`

Consulta as procurações eletrônicas nas quais o usuário autenticado é o procurador (outorgado). Requer o escopo `poav2_retrievePoasByAgentAccountIdAndGrantorAccountIdAndClientIdAndIsActive_agent` no token de acesso.

```typescript
const { poas } = await auth.getProcuracoes(accessToken, {
  outorgante: '99999999999', // CPF de quem delegou poderes
  procurador: '11111111111', // CPF do procurador autenticado
  clientId: 'seu-client-id', // deve coincidir com o claim aud do token
  situacao: 'ativo'
});

// As procurações são emitidas para serviços específicos —
// verifique se existe uma para o serviço solicitado
const procuracao = poas.find((poa) => poa.services.some((s) => s.serviceId === 10));
```

##### `registrarAcessoProcuracao()`

Registra o histórico de acesso ao utilizar uma procuração. **O registro de uso é obrigatório** conforme a documentação do GOV.BR. Requer o escopo `poav2_createPoaAccessHistory_agent` no token de acesso.

```typescript
await auth.registrarAcessoProcuracao(accessToken, procuracao.id, {
  clientId: 'seu-client-id',
  serviceId: 10,
  instanteEvento: '2023-10-05T10:11:47.000'
});
```

##### `generateLogoutUrl()`

Gera a URL para realizar o logout do usuário.

```typescript
// Logout básico
app.get('/logout', (req, res) => {
  const logoutUrl = auth.generateLogoutUrl('https://sua-aplicacao.com');

  req.session.destroy(() => {
    res.redirect(logoutUrl);
  });
});

// Logout com callback personalizado
app.get('/logout', (req, res) => {
  const logoutUrl = auth.generateLogoutUrl('https://sua-aplicacao.com/pos-logout');

  // Limpa dados da sessão
  req.session.destroy(() => {
    res.redirect(logoutUrl);
  });
});

// Tratamento pós-logout
app.get('/pos-logout', (req, res) => {
  res.render('logout-success', {
    message: 'Logout realizado com sucesso'
  });
});
```

## 🔒 Considerações de Segurança

1. **Armazenamento de Tokens**

   - Nunca armazene tokens no localStorage
   - Use cookies httpOnly para tokens
   - Implemente refresh tokens adequadamente

2. **HTTPS**

   - Use HTTPS em produção
   - Configure HSTS
   - Mantenha certificados atualizados

3. **Validação**

   - Valide o `state` no callback
   - Valide o id_token com `verifyIdToken()` (assinatura, emissor, audiência, expiração e nonce)
   - Não envie o id_token para APIs; use o access_token
   - Mantenha o relógio do servidor sincronizado (NTP): relógio errado causa `invalid_id_token`

4. **Segurança**

   - Nunca exponha client_secret no frontend
   - Use variáveis de ambiente
   - Rotacione segredos periodicamente

5. **Requisitos do GOV.BR**

   - Em apps mobile, não use WebView: abra o login no navegador do sistema
   - Credenciais de produção exigem domínio oficial de governo (Portaria SGD/MGI nº 7.076/2024)

6. **Sessões**
   - Implemente timeouts adequados
   - Permita apenas uma sessão por usuário
   - Monitore tentativas de login suspeitas

## 🤝 Contribuindo

1. Fork o projeto
2. Crie sua branch (`git checkout -b feature/AmazingFeature`)
3. Commit suas mudanças (`git commit -m 'Add: nova funcionalidade'`)
4. Push para a branch (`git push origin feature/AmazingFeature`)
5. Abra um Pull Request

## 📄 Licença

MIT © [@mdiniz97](github.com/mdiniz97)
