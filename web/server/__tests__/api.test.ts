import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp, type AppInstance } from '../app';
import type { ServerConfig } from '../config';
import { initSqlite } from '../db/sqlite';
import type { FetchLike } from '../routes/googleAuth';

const CSRF = { 'X-Requested-With': 'OpenNutriWeb' };

describe('NutriVínculo Web API', () => {
  let tmpDir: string;
  let instance: AppInstance;
  let baseConfig: ServerConfig;

  beforeAll(async () => {
    await initSqlite();
  });

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nutrivinculo-web-test-'));
    baseConfig = {
      port: 0,
      dataDir: tmpDir,
      production: false,
      allowRegistration: true,
      cookieSecure: false,
      sessionDays: 7,
      clientDist: path.join(tmpDir, 'no-dist'),
      trustProxy: false,
      appUrl: 'http://localhost:3000',
      baseDomain: 'nutrivinculo.com.br',
      googleClientId: 'google-test-client-id',
      googleClientSecret: 'google-test-client-secret',
      ownerEmail: 'felipelima85@gmail.com',
    };
    instance = createApp(baseConfig);
  });

  afterEach(() => {
    instance.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('isola dados entre nutricionistas diferentes (um SQLite por profissional)', async () => {
    const ana = request.agent(instance.app);
    const bruno = request.agent(instance.app);

    await ana
      .post('/api/auth/register')
      .set(CSRF)
      .send({
        name: 'Ana Silva',
        email: 'ana@clinica.br',
        password: 'senha-segura-1',
        subdomain: 'clinica-ana',
        clinicName: 'Clínica Ana',
      })
      .expect(201);

    await bruno
      .post('/api/auth/register')
      .set(CSRF)
      .send({
        name: 'Bruno Costa',
        email: 'bruno@clinica.br',
        password: 'senha-segura-2',
        subdomain: 'clinica-bruno',
      })
      .expect(201);

    const created = await ana
      .post('/api/patients')
      .set(CSRF)
      .send({ name: 'Maria Oliveira', birth_date: '1990-05-10', sex: 'female' })
      .expect(201);

    const anaList = await ana.get('/api/patients').expect(200);
    expect(anaList.body.patients).toHaveLength(1);
    expect(anaList.body.patients[0].id).toBe(created.body.id);

    const brunoList = await bruno.get('/api/patients').expect(200);
    expect(brunoList.body.patients).toHaveLength(0);

    await bruno.get(`/api/patients/${created.body.id}`).expect(404);
  });

  it('resolve subdomínio por cliente via Host e bloqueia acesso cruzado entre tenants', async () => {
    const ana = request.agent(instance.app);
    const bruno = request.agent(instance.app);

    const regAna = await ana
      .post('/api/auth/register')
      .set(CSRF)
      .send({
        name: 'Ana Silva',
        email: 'ana@clinica.br',
        password: 'senha-segura-1',
        subdomain: 'clinica-ana',
        clinicName: 'Clínica Ana Nutri',
      })
      .expect(201);
    expect(regAna.body.user.subdomain).toBe('clinica-ana');
    expect(regAna.body.tenantUrl).toBe('https://clinica-ana.nutrivinculo.com.br');

    // Subdomínio duplicado e reservado são bloqueados.
    await bruno
      .post('/api/auth/register')
      .set(CSRF)
      .send({
        name: 'Bruno',
        email: 'bruno@clinica.br',
        password: 'senha-segura-2',
        subdomain: 'clinica-ana',
      })
      .expect(409);

    await bruno
      .post('/api/auth/register')
      .set(CSRF)
      .send({
        name: 'Bruno',
        email: 'bruno@clinica.br',
        password: 'senha-segura-2',
        subdomain: 'admin',
      })
      .expect(400);

    await bruno
      .post('/api/auth/register')
      .set(CSRF)
      .send({
        name: 'Bruno',
        email: 'bruno@clinica.br',
        password: 'senha-segura-2',
        subdomain: 'clinica-bruno',
      })
      .expect(201);

    // Consulta pública de subdomínio via Host retorna branding do cliente.
    const publicMe = await request(instance.app)
      .get('/api/auth/me')
      .set('Host', 'clinica-ana.nutrivinculo.com.br')
      .expect(200);
    expect(publicMe.body.tenant).toMatchObject({
      slug: 'clinica-ana',
      source: 'host',
      found: true,
      clinic_name: 'Clínica Ana Nutri',
    });

    // Ana acessando o próprio subdomínio funciona.
    await ana.get('/api/patients').set('Host', 'clinica-ana.nutrivinculo.com.br').expect(200);

    // Ana tentando acessar o subdomínio de Bruno é bloqueada com 403.
    const cross = await ana.get('/api/patients').set('Host', 'clinica-bruno.nutrivinculo.com.br').expect(403);
    expect(cross.body.expectedSubdomain).toBe('clinica-ana');

    // Atualização de subdomínio e disponibilidade.
    const checkTaken = await ana.get('/api/auth/subdomain-check?slug=clinica-bruno').expect(200);
    expect(checkTaken.body.available).toBe(false);

    const checkFree = await ana.get('/api/auth/subdomain-check?slug=espaco-ana').expect(200);
    expect(checkFree.body.available).toBe(true);

    const updated = await ana
      .patch('/api/auth/tenant')
      .set(CSRF)
      .send({ subdomain: 'espaco-ana', clinicName: 'Espaço Ana' })
      .expect(200);
    expect(updated.body.user.subdomain).toBe('espaco-ana');
    expect(updated.body.user.clinic_name).toBe('Espaço Ana');
  });

  it('autentica e cria conta multi-tenant via Google OAuth 2.0 + PKCE', async () => {
    instance.close();
    const mockFetch: FetchLike = async (url) => {
      const href = String(url);
      if (href.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'mock-google-access-token' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (href.includes('openidconnect.googleapis.com/v1/userinfo')) {
        return new Response(
          JSON.stringify({
            sub: 'google-sub-12345',
            email: 'dra.julia@gmail.com',
            email_verified: true,
            name: 'Dra. Júlia Mendes',
            picture: 'https://lh3.googleusercontent.com/avatar.png',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      throw new Error(`Unexpected fetch URL: ${href}`);
    };
    instance = createApp(baseConfig, { fetchImpl: mockFetch });

    const agent = request.agent(instance.app);
    const urlRes = await agent.get('/api/auth/google/url').expect(200);
    const authUrl = new URL(urlRes.body.url);
    const state = authUrl.searchParams.get('state');
    expect(state).toBeTruthy();

    // Callback com state + cookie oauth_state_nonce válidos cria conta e sessão.
    const cbRes = await agent.get(`/auth/callback?code=fake-code&state=${state}`).expect(200);
    expect(cbRes.text).toContain('OAUTH_AUTH_SUCCESS');

    // Troca do exchangeCode (usado por iframes) funciona uma vez e emite token Bearer válido.
    const exchangeMatch = /"exchangeCode":"([a-f0-9]+)"/.exec(cbRes.text);
    expect(exchangeMatch).not.toBeNull();
    const exchanged = await request(instance.app)
      .post('/api/auth/google/exchange')
      .set(CSRF)
      .send({ exchangeCode: exchangeMatch![1] })
      .expect(200);
    expect(exchanged.body.user.email).toBe('dra.julia@gmail.com');
    expect(exchanged.body.sessionToken).toBeTruthy();

    // Replay do exchangeCode falha.
    await request(instance.app)
      .post('/api/auth/google/exchange')
      .set(CSRF)
      .send({ exchangeCode: exchangeMatch![1] })
      .expect(400);

    // Token Bearer funciona sem cookie (fallback em memória para iframes com 3P bloqueado).
    const bearerMe = await request(instance.app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${exchanged.body.sessionToken}`)
      .expect(200);
    expect(bearerMe.body.user.email).toBe('dra.julia@gmail.com');
    await request(instance.app)
      .get('/api/patients')
      .set('Authorization', `Bearer ${exchanged.body.sessionToken}`)
      .expect(200);

    const meRes = await agent.get('/api/auth/me').expect(200);
    expect(meRes.body.user).toMatchObject({
      email: 'dra.julia@gmail.com',
      name: 'Dra. Júlia Mendes',
      subdomain: 'dra-julia-mendes',
      auth_provider: 'google',
      has_password: false,
    });

    // Sessão Google acessa APIs clínicas normalmente.
    await agent.get('/api/patients').expect(200);

    // Logout revoga a sessão tanto no cookie quanto no Bearer.
    await request(instance.app)
      .post('/api/auth/logout')
      .set(CSRF)
      .set('Authorization', `Bearer ${exchanged.body.sessionToken}`)
      .expect(200);
    await request(instance.app)
      .get('/api/patients')
      .set('Authorization', `Bearer ${exchanged.body.sessionToken}`)
      .expect(401);

    // Reutilizar o mesmo state falha (uso único).
    const replay = await agent.get(`/auth/callback?code=fake-code&state=${state}`).expect(400);
    expect(replay.text).toContain('OAUTH_AUTH_ERROR');
  });

  it('conclui Google OAuth via handoff seguro quando cookies de terceiros são bloqueados no iframe', async () => {
    instance.close();
    const mockFetch: FetchLike = async (url) => {
      const href = String(url);
      if (href.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'mock-handoff-token' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (href.includes('openidconnect.googleapis.com/v1/userinfo')) {
        return new Response(
          JSON.stringify({
            sub: 'google-sub-iframe-99',
            email: 'dr.marcos@gmail.com',
            email_verified: true,
            name: 'Dr. Marcos Lima',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      throw new Error(`Unexpected fetch URL: ${href}`);
    };
    instance = createApp(baseConfig, { fetchImpl: mockFetch });

    // 1. Iframe pede URL e guarda handshakeNonce em memória, mas descartamos cookies simulando bloqueio 3P.
    const urlRes1 = await request(instance.app).get('/api/auth/google/url').expect(200);
    const state1 = new URL(urlRes1.body.url).searchParams.get('state')!;
    expect(urlRes1.body.handshakeNonce).toBeTruthy();

    // Callback sem cookie oauth_state_nonce retorna OAUTH_AUTH_HANDOFF (não cria sessão sozinho).
    const handoffRes1 = await request(instance.app)
      .get(`/auth/callback?code=code-1&state=${state1}`)
      .expect(200);
    expect(handoffRes1.text).toContain('OAUTH_AUTH_HANDOFF');
    const handoffCookies = handoffRes1.headers['set-cookie'] as unknown as string[] | undefined;
    expect(handoffCookies?.some((c) => c.startsWith('opennutri_session='))).toBeFalsy();

    // Tentativa com handshakeNonce inválido é rejeitada e invalida o state.
    await request(instance.app)
      .post('/api/auth/google/complete')
      .set(CSRF)
      .send({ code: 'code-1', state: state1, handshakeNonce: 'nonce-invalido' })
      .expect(400);

    // 2. Fluxo válido: handshakeNonce correto completa a autenticação e autentica a API.
    const urlRes2 = await request(instance.app)
      .get('/api/auth/google/url')
      .set('X-Forwarded-Proto', 'https')
      .expect(200);
    const stateCookie = (urlRes2.headers['set-cookie'] as unknown as string[] | undefined)?.find((c) =>
      c.startsWith('oauth_state_nonce='),
    );
    expect(stateCookie).toContain('SameSite=None');
    expect(stateCookie).toContain('Secure');

    const state2 = new URL(urlRes2.body.url).searchParams.get('state')!;
    await request(instance.app).get(`/auth/callback?code=code-2&state=${state2}`).expect(200);

    const completed = await request(instance.app)
      .post('/api/auth/google/complete')
      .set(CSRF)
      .set('X-Forwarded-Proto', 'https')
      .send({ code: 'code-2', state: state2, handshakeNonce: urlRes2.body.handshakeNonce })
      .expect(200);

    expect(completed.body.user.email).toBe('dr.marcos@gmail.com');
    expect(completed.body.sessionToken).toBeTruthy();
    const setCookies = (completed.headers['set-cookie'] as unknown as string[] | undefined) ?? [];
    const activeSessionCookie = setCookies.find((c) => c.startsWith('opennutri_session=') && !c.startsWith('opennutri_session=;'));
    expect(activeSessionCookie).toContain('SameSite=None');
    expect(activeSessionCookie).toContain('Secure');
    expect(activeSessionCookie).not.toContain('Partitioned');
    const clearPartitionedCookie = setCookies.find((c) => c.startsWith('opennutri_session=;') && c.includes('Partitioned'));
    expect(clearPartitionedCookie).toBeTruthy();

    await request(instance.app)
      .get('/api/patients')
      .set('Authorization', `Bearer ${completed.body.sessionToken}`)
      .expect(200);
  });

  it('recalcula fórmulas auditadas no servidor e salva na ficha do paciente', async () => {
    const agent = request.agent(instance.app);
    await agent
      .post('/api/auth/register')
      .set(CSRF)
      .send({ name: 'Nutri Teste', email: 'nutri@clinica.br', password: 'senha-segura-1' })
      .expect(201);

    const patient = await agent
      .post('/api/patients')
      .set(CSRF)
      .send({ name: 'João Santos', birth_date: '1988-03-12', sex: 'male' })
      .expect(201);

    const calc = await agent
      .post('/api/calculations')
      .set(CSRF)
      .send({
        patient_id: patient.body.id,
        calculator_slug: 'imc',
        inputs: { weight_kg: 77.5, height_m: 1.64 },
      })
      .expect(201);

    expect(calc.body.outcome.values.value).toBe(28.81);
    expect(calc.body.outcome.classification).toBe('sobrepeso');

    const saved = await agent.get(`/api/calculations?patientId=${patient.body.id}`).expect(200);
    expect(saved.body.calculations).toHaveLength(1);
    expect(saved.body.calculations[0].values.value).toBe(28.81);
  });

  it('exporta e restaura backup compatível com o app', async () => {
    const agent = request.agent(instance.app);
    await agent
      .post('/api/auth/register')
      .set(CSRF)
      .send({ name: 'Clara Dias', email: 'clara@clinica.br', password: 'senha-segura-1' })
      .expect(201);

    const p = await agent
      .post('/api/patients')
      .set(CSRF)
      .send({ name: 'Lucas Lima', birth_date: '2018-07-20', sex: 'male' })
      .expect(201);

    await agent
      .post('/api/meal-plans')
      .set(CSRF)
      .send({ patient_id: p.body.id, kind: 'plano', title: 'Plano inicial', target_kcal: 1800 })
      .expect(201);

    const exported = await agent.post('/api/backup/export').set(CSRF).expect(200);
    expect(exported.body.backup.format).toBe('opennutri-br-backup');
    expect(exported.body.backup.data.patients).toHaveLength(1);
    expect(exported.body.backup.data.meal_plans).toHaveLength(1);

    await agent.delete(`/api/patients/${p.body.id}`).set(CSRF).expect(200);
    expect((await agent.get('/api/patients').expect(200)).body.patients).toHaveLength(0);

    await agent
      .post('/api/backup/restore')
      .set(CSRF)
      .send({ backup: exported.body.backup })
      .expect(200);

    expect((await agent.get('/api/patients').expect(200)).body.patients).toHaveLength(1);
    expect((await agent.get('/api/meal-plans').expect(200)).body.mealPlans).toHaveLength(1);
  });

  it('bloqueia mutações sem cabeçalho CSRF e acesso sem autenticação', async () => {
    await request(instance.app).get('/api/patients').expect(401);
    await request(instance.app)
      .post('/api/auth/login')
      .send({ email: 'a@b.com', password: '123' })
      .expect(403);
  });

  it('autoriza apenas origens JavaScript explícitas (CORS estrito sem wildcard)', async () => {
    instance.close();
    instance = createApp({
      ...baseConfig,
      appUrl: 'https://nutri-vinculo.discloud.dev',
      allowedOrigins: ['https://nutri-vinculo.discloud.dev'],
    });

    const okPreflight = await request(instance.app)
      .options('/api/auth/me')
      .set('Origin', 'https://nutri-vinculo.discloud.dev')
      .expect(204);
    expect(okPreflight.headers['access-control-allow-origin']).toBe('https://nutri-vinculo.discloud.dev');
    expect(okPreflight.headers['access-control-allow-credentials']).toBe('true');

    const okGet = await request(instance.app)
      .get('/api/auth/me')
      .set('Origin', 'https://nutri-vinculo.discloud.dev')
      .expect(200);
    expect(okGet.headers['access-control-allow-origin']).toBe('https://nutri-vinculo.discloud.dev');

    const badPreflight = await request(instance.app)
      .options('/api/auth/me')
      .set('Origin', 'https://evil.example.com')
      .expect(403);
    expect(badPreflight.headers['access-control-allow-origin']).toBeUndefined();

    await request(instance.app)
      .post('/api/auth/logout')
      .set(CSRF)
      .set('Origin', 'https://evil.example.com')
      .expect(403);
  });

  it('conclui fluxo nativo top-level GET /auth/google com SameSite=Lax, #oauth_exchange e resiliência a cookies duplicados', async () => {
    instance.close();
    const mockFetch: FetchLike = async (url) => {
      const href = String(url);
      if (href.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'mock-redirect-token' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (href.includes('openidconnect.googleapis.com/v1/userinfo')) {
        return new Response(
          JSON.stringify({
            sub: 'google-sub-redirect-1',
            email: 'dra.renata@gmail.com',
            email_verified: true,
            name: 'Dra. Renata Souza',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      throw new Error(`Unexpected fetch URL: ${href}`);
    };
    instance = createApp({ ...baseConfig, appUrl: 'https://nutri-vinculo.discloud.dev' }, { fetchImpl: mockFetch });

    // Verifica cabeçalhos HTTPS (Secure + SameSite=Lax) no início e redirect com #oauth_exchange para https://nutri-vinculo.discloud.dev.
    const httpsStart = await request(instance.app).get('/auth/google').set('X-Forwarded-Proto', 'https').expect(302);
    const httpsLoc = new URL(httpsStart.headers['location'] as string);
    expect(httpsLoc.origin).toBe('https://accounts.google.com');
    const httpsState = httpsLoc.searchParams.get('state')!;
    const httpsStartCookies = httpsStart.headers['set-cookie'] as unknown as string[] | undefined;
    const nonceCookie = httpsStartCookies?.find((c) => c.startsWith('oauth_state_nonce='));
    expect(nonceCookie).toContain('SameSite=Lax');
    expect(nonceCookie).toContain('Secure');

    const nonceValue = /^oauth_state_nonce=([^;]+)/.exec(nonceCookie!)![1];
    // Simula cookie oauth_state_nonce antigo duplicado vindo ANTES do novo no cabeçalho Cookie.
    const httpsCb = await request(instance.app)
      .get(`/auth/callback?code=redirect-code-https&state=${httpsState}`)
      .set('X-Forwarded-Proto', 'https')
      .set('Cookie', `oauth_state_nonce=stale-old-nonce; oauth_state_nonce=${nonceValue}`)
      .expect(302);

    const redirectLocation = String(httpsCb.headers['location']);
    expect(redirectLocation.startsWith('https://nutri-vinculo.discloud.dev/#oauth_exchange=')).toBe(true);
    const exchangeCode = redirectLocation.split('#oauth_exchange=')[1];
    expect(exchangeCode).toMatch(/^[a-f0-9]{64}$/);

    const httpsCbCookies = (httpsCb.headers['set-cookie'] as unknown as string[] | undefined) ?? [];
    const activeCbCookie = httpsCbCookies.find(
      (c) => c.startsWith('opennutri_session=') && !c.startsWith('opennutri_session=;'),
    );
    expect(activeCbCookie).toContain('SameSite=Lax');
    expect(activeCbCookie).toContain('Secure');
    expect(activeCbCookie).not.toContain('Partitioned');
    const cbSessionToken = /^opennutri_session=([^;]+)/.exec(activeCbCookie!)![1];

    // Mesmo se o navegador enviar um cookie opennutri_session antigo/morto ANTES do válido (ex.: cookie legado Partitioned),
    // o servidor resolve a sessão válida em vez de falhar silenciosamente!
    const meWithDuplicateCookies = await request(instance.app)
      .get('/api/auth/me')
      .set('Cookie', `opennutri_session=old-dead-partitioned-token; opennutri_session=${cbSessionToken}`)
      .expect(200);
    expect(meWithDuplicateCookies.body.user.email).toBe('dra.renata@gmail.com');

    // Troca first-party do #oauth_exchange grava cookie SameSite=Lax (sem Partitioned) e retorna sessionToken.
    const exchanged = await request(instance.app)
      .post('/api/auth/google/exchange')
      .set(CSRF)
      .set('X-Forwarded-Proto', 'https')
      .send({ exchangeCode })
      .expect(200);
    expect(exchanged.body.user.email).toBe('dra.renata@gmail.com');
    expect(exchanged.body.sessionToken).toBeTruthy();
    const exchangeCookies = (exchanged.headers['set-cookie'] as unknown as string[] | undefined) ?? [];
    const activeExchangeCookie = exchangeCookies.find(
      (c) => c.startsWith('opennutri_session=') && !c.startsWith('opennutri_session=;'),
    );
    expect(activeExchangeCookie).toContain('SameSite=Lax');
    expect(activeExchangeCookie).toContain('Secure');
    expect(activeExchangeCookie).not.toContain('Partitioned');

    // Roundtrip completo com cookie jar do navegador: /auth/google -> /auth/callback -> 302 -> /api/auth/me.
    const agent = request.agent(instance.app);
    const startRes = await agent.get('/auth/google').expect(302);
    const state = new URL(startRes.headers['location'] as string).searchParams.get('state')!;
    const cbRes = await agent.get(`/auth/callback?code=redirect-code-1&state=${state}`).expect(302);
    expect(String(cbRes.headers['location']).startsWith('https://nutri-vinculo.discloud.dev/#oauth_exchange=')).toBe(
      true,
    );

    // /api/auth/me devolve usuário autenticado e Cache-Control: no-store.
    const meRes = await agent.get('/api/auth/me').expect(200);
    expect(meRes.headers['cache-control']).toContain('no-store');
    expect(meRes.body.user.email).toBe('dra.renata@gmail.com');
  });

  it('conclui login em iframe via POST /api/auth/google/poll mesmo sem window.opener e com cookie antigo revogado', async () => {
    instance.close();
    const mockFetch: FetchLike = async (url) => {
      const href = String(url);
      if (href.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'mock-poll-token' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (href.includes('openidconnect.googleapis.com/v1/userinfo')) {
        return new Response(
          JSON.stringify({
            sub: 'google-sub-poll-77',
            email: 'dr.paulo@gmail.com',
            email_verified: true,
            name: 'Dr. Paulo Vieira',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      throw new Error(`Unexpected fetch URL: ${href}`);
    };
    instance = createApp(baseConfig, { fetchImpl: mockFetch });

    // 1. Iframe obtém state e handshakeNonce (sem cookies).
    const urlRes = await request(instance.app).get('/api/auth/google/url').expect(200);
    const { state, handshakeNonce } = urlRes.body as { state: string; handshakeNonce: string };

    // Antes do retorno do Google, poll responde pending.
    const pendingRes = await request(instance.app)
      .post('/api/auth/google/poll')
      .set(CSRF)
      .send({ state, handshakeNonce })
      .expect(200);
    expect(pendingRes.body.status).toBe('pending');

    // Popup retorna ao callback sem cookie e sem opener.
    await request(instance.app).get(`/auth/callback?code=poll-code-77&state=${state}`).expect(200);

    // Nonce errado é recusado sem consumir o estado.
    await request(instance.app)
      .post('/api/auth/google/poll')
      .set(CSRF)
      .send({ state, handshakeNonce: 'nonce-errado' })
      .expect(400);

    // Nonce correto autentica via poll e retorna sessionToken.
    const authRes = await request(instance.app)
      .post('/api/auth/google/poll')
      .set(CSRF)
      .send({ state, handshakeNonce })
      .expect(200);
    expect(authRes.body.status).toBe('authenticated');
    expect(authRes.body.user.email).toBe('dr.paulo@gmail.com');
    const bearer = authRes.body.sessionToken as string;

    // Mesmo com um cookie opennutri_session revogado/expirado presente, o Bearer válido autentica normalmente.
    const meWithDeadCookie = await request(instance.app)
      .get('/api/auth/me')
      .set('Cookie', 'opennutri_session=token-antigo-invalido')
      .set('Authorization', `Bearer ${bearer}`)
      .expect(200);
    expect(meWithDeadCookie.body.user.email).toBe('dr.paulo@gmail.com');
  });

  it('restringe /api/admin ao Owner (felipelima85@gmail.com) e executa gestão completa de tenants, leads, suspensão e auditoria', async () => {
    // 1. Cria um nutricionista comum e confirma que /api/admin retorna 403.
    const memberAgent = request.agent(instance.app);
    const memberReg = await memberAgent
      .post('/api/auth/register')
      .set(CSRF)
      .send({
        name: 'Dra. Clara Lima',
        email: 'clara@clinica.com.br',
        password: 'senha-segura-123',
        clinicName: 'Clínica Clara',
        subdomain: 'clinica-clara',
      })
      .expect(201);
    expect(memberReg.body.user.role).toBe('member');
    expect(memberReg.body.user.is_admin).toBe(false);
    const memberId = memberReg.body.user.id as string;

    await memberAgent.get('/api/admin/overview').expect(403);
    await memberAgent.get('/api/admin/tenants').expect(403);
    await memberAgent.patch('/api/admin/settings').set(CSRF).send({ allowRegistration: false }).expect(403);

    // 2. Visitante envia lead comercial da landing page.
    await request(instance.app)
      .post('/api/auth/clinic-inquiry')
      .set(CSRF)
      .send({
        name: 'Dr. Bruno Alves',
        email: 'bruno@institutovita.com.br',
        clinicName: 'Instituto Vita',
        teamSize: '6-15',
      })
      .expect(201);

    // 3. Owner felipelima85@gmail.com entra e recebe papel owner + is_admin=true.
    const ownerAgent = request.agent(instance.app);
    const ownerReg = await ownerAgent
      .post('/api/auth/register')
      .set(CSRF)
      .send({
        name: 'Felipe Lima',
        email: 'FelipeLima85@gmail.com',
        password: 'owner-senha-segura-123',
        clinicName: 'NutriVínculo HQ',
        subdomain: 'nutrivinculo-hq',
      })
      .expect(201);
    expect(ownerReg.body.user.role).toBe('owner');
    expect(ownerReg.body.user.is_admin).toBe(true);
    const ownerId = ownerReg.body.user.id as string;

    // 4. Owner consulta visão geral e listagem de consultórios.
    const overview = await ownerAgent.get('/api/admin/overview').expect(200);
    expect(overview.body.ownerEmail).toBe('felipelima85@gmail.com');
    expect(overview.body.kpis.totalTenants).toBe(2);
    expect(overview.body.kpis.openInquiries).toBe(1);

    // 5. Owner altera plano da Dra. Clara e a suspende — revogando a sessão e bloqueando login imediatamente.
    await ownerAgent
      .patch(`/api/admin/tenants/${memberId}`)
      .set(CSRF)
      .send({ plan_tier: 'clinica', status: 'suspended', admin_notes: 'Pendência financeira' })
      .expect(200);

    await memberAgent.get('/api/patients').expect(401);
    await request(instance.app)
      .post('/api/auth/login')
      .set(CSRF)
      .send({ email: 'clara@clinica.com.br', password: 'senha-segura-123' })
      .expect(403);

    // 6. Owner não pode se suspender nem se excluir.
    await ownerAgent
      .patch(`/api/admin/tenants/${ownerId}`)
      .set(CSRF)
      .send({ status: 'suspended' })
      .expect(403);
    await ownerAgent.delete(`/api/admin/tenants/${ownerId}`).set(CSRF).expect(403);

    // 7. Owner reativa a Dra. Clara e confirma login novamente liberado.
    await ownerAgent.patch(`/api/admin/tenants/${memberId}`).set(CSRF).send({ status: 'active' }).expect(200);
    await memberAgent
      .post('/api/auth/login')
      .set(CSRF)
      .send({ email: 'clara@clinica.com.br', password: 'senha-segura-123' })
      .expect(200);

    // 8. Owner gerencia lead comercial e pausa novos cadastros públicos.
    const leadsRes = await ownerAgent.get('/api/admin/inquiries').expect(200);
    expect(leadsRes.body.inquiries).toHaveLength(1);
    const leadId = leadsRes.body.inquiries[0].id as string;
    await ownerAgent
      .patch(`/api/admin/inquiries/${leadId}`)
      .set(CSRF)
      .send({ status: 'em_contato' })
      .expect(200);

    await ownerAgent
      .patch('/api/admin/settings')
      .set(CSRF)
      .send({ allowRegistration: false, defaultPlan: 'clinica' })
      .expect(200);

    await request(instance.app)
      .post('/api/auth/register')
      .set(CSRF)
      .send({
        name: 'Bloqueado',
        email: 'novo@bloqueado.com.br',
        password: 'senha-segura-123',
      })
      .expect(403);

    // 9. Auditoria registra todas as ações realizadas pelo Owner.
    const auditRes = await ownerAgent.get('/api/admin/audit').expect(200);
    expect(auditRes.body.logs.length).toBeGreaterThanOrEqual(4);
    expect(auditRes.body.logs.every((l: { actor_email: string }) => l.actor_email === 'felipelima85@gmail.com')).toBe(
      true,
    );
  });

  it('atende adequação LGPD: consentimento, Art. 14 menores, CPF auditado, portabilidade, anonimização, ROPA e canal DSAR/DPO', async () => {
    // 1. Transparência pública, cabeçalhos de segurança e canal DSAR (Art. 9, 18 e 41).
    const policyRes = await request(instance.app)
      .get('/api/lgpd/policy-info')
      .set('X-Forwarded-Proto', 'https')
      .expect(200);
    expect(policyRes.body.dpoEmail).toBeTruthy();
    expect(policyRes.body.cookiePolicy.usesTrackingCookies).toBe(false);
    expect(policyRes.headers['permissions-policy']).toContain('camera=()');
    expect(policyRes.headers['strict-transport-security']).toContain('max-age=31536000');

    const dsarRes = await request(instance.app)
      .post('/api/lgpd/requests')
      .set(CSRF)
      .send({
        name: 'Mariana Titular',
        email: 'mariana@titular.br',
        role: 'paciente',
        requestType: 'portabilidade',
        details: 'Solicito cópia estruturada dos meus dados cadastrais e atendimentos.',
      })
      .expect(201);
    expect(dsarRes.body.protocolCode).toMatch(/^LGPD-\d{4}-[A-F0-9]{6}$/);
    expect(dsarRes.body.dueAt).toBeTruthy();
    const dsarId = dsarRes.body.request.id as string;

    // 2. Cadastro bloqueia acceptedPrivacy === false e registra prova de aceite quando acceptedPrivacy === true.
    await request(instance.app)
      .post('/api/auth/register')
      .set(CSRF)
      .send({
        name: 'Dra. Sem Aceite',
        email: 'semaceite@clinica.br',
        password: 'senha-segura-123',
        acceptedPrivacy: false,
      })
      .expect(400);

    const nutriAgent = request.agent(instance.app);
    const nutriReg = await nutriAgent
      .post('/api/auth/register')
      .set(CSRF)
      .send({
        name: 'Dra. Sofia Mendes',
        email: 'sofia@clinica.br',
        password: 'senha-segura-123',
        clinicName: 'Clínica Sofia',
        subdomain: 'clinica-sofia',
        acceptedPrivacy: true,
      })
      .expect(201);
    expect(nutriReg.body.user.privacy_policy_version).toBe('2026-04-v1');
    expect(nutriReg.body.user.terms_version).toBe('2026-04-v1');

    const meRes = await nutriAgent.get('/api/auth/me').expect(200);
    expect(meRes.body.lgpd.needsLegalAcceptance).toBe(false);

    // 3. Paciente menor de 18 anos exige responsável legal (Art. 14).
    const minorYear = new Date().getUTCFullYear() - 10;
    const minorPatient = await nutriAgent
      .post('/api/patients')
      .set(CSRF)
      .send({
        name: 'Pedro Menor',
        birth_date: `${minorYear}-04-15`,
        sex: 'male',
        cpf: '123.456.789-01',
        phone: '(11) 99999-0000',
        email: 'responsavel@familia.br',
        notes: 'Acompanhamento pediátrico',
      })
      .expect(201);
    const pid = minorPatient.body.id as string;

    await nutriAgent
      .put(`/api/patients/${pid}/lgpd/consent`)
      .set(CSRF)
      .send({ legal_basis: 'consentimento', status: 'ativo' })
      .expect(400);

    const savedConsent = await nutriAgent
      .put(`/api/patients/${pid}/lgpd/consent`)
      .set(CSRF)
      .send({
        legal_basis: 'consentimento',
        status: 'ativo',
        guardian_name: 'Carla Mendes (Mãe)',
        purpose: 'Acompanhamento nutricional pediátrico',
      })
      .expect(200);
    expect(savedConsent.body.isMinor).toBe(true);
    expect(savedConsent.body.consent.guardian_name).toBe('Carla Mendes (Mãe)');

    // 4. Consulta, anexo e revelação auditada de CPF.
    await nutriAgent
      .post('/api/consultations')
      .set(CSRF)
      .send({
        patient_id: pid,
        occurred_at: new Date().toISOString(),
        kind: 'consulta',
        weight_kg: 32.5,
        height_cm: 138,
        complaint: 'Avaliação de crescimento',
      })
      .expect(201);

    await nutriAgent
      .post(`/api/patients/${pid}/attachments`)
      .set(CSRF)
      .send({
        name: 'exame-sangue.txt',
        mime_type: 'text/plain',
        content_base64: Buffer.from('hemograma').toString('base64'),
      })
      .expect(201);

    await nutriAgent.post(`/api/patients/${pid}/lgpd/reveal-cpf`).set(CSRF).expect(200);

    // 5. Portabilidade individual (Art. 18, V) e relatório ROPA / conta (Art. 37).
    const exportRes = await nutriAgent.get(`/api/patients/${pid}/lgpd/export`).expect(200);
    expect(exportRes.body.dossier.format).toBe('nutrivinculo-lgpd-portability-v1');
    expect(exportRes.body.dossier.patient.name).toBe('Pedro Menor');
    expect(exportRes.body.dossier.consultations).toHaveLength(1);

    const overviewRes = await nutriAgent.get('/api/lgpd/overview').expect(200);
    expect(overviewRes.body.ropa.totalPatients).toBe(1);
    expect(overviewRes.body.ropa.activeConsents).toBe(1);
    expect(overviewRes.body.ropa.minorsCount).toBe(1);
    expect(overviewRes.body.ropa.minorsPendingGuardian).toBe(0);
    expect(overviewRes.body.recentLogs.some((l: { action: string }) => l.action === 'cpf_revealed')).toBe(true);

    const myDataRes = await nutriAgent.get('/api/lgpd/my-data').expect(200);
    expect(myDataRes.body.format).toBe('nutrivinculo-lgpd-account-report-v1');
    expect(myDataRes.body.consent_logs.length).toBeGreaterThanOrEqual(2);

    // 6. Anonimização irreversível (Art. 12 e Art. 18, IV) preserva antropometria e apaga PII + anexos.
    await nutriAgent.post(`/api/patients/${pid}/lgpd/anonymize`).set(CSRF).send({ confirm: false }).expect(400);
    const anonRes = await nutriAgent
      .post(`/api/patients/${pid}/lgpd/anonymize`)
      .set(CSRF)
      .send({ confirm: true })
      .expect(200);
    expect(anonRes.body.anonymizedName).toMatch(/^Paciente Anonimizado #/);
    expect(anonRes.body.deletedAttachments).toBe(1);

    const afterAnon = await nutriAgent.get(`/api/patients/${pid}`).expect(200);
    expect(afterAnon.body.patient.cpf).toBeNull();
    expect(afterAnon.body.patient.phone).toBeNull();
    expect(afterAnon.body.patient.email).toBeNull();
    expect(afterAnon.body.counts.consultations).toBe(1);
    expect(afterAnon.body.counts.attachments).toBe(0);

    // 7. Governança DPO/DSAR restrita ao Owner (felipelima85@gmail.com).
    await nutriAgent.get('/api/admin/lgpd/overview').expect(403);

    const ownerAgent = request.agent(instance.app);
    await ownerAgent
      .post('/api/auth/register')
      .set(CSRF)
      .send({
        name: 'Felipe Lima',
        email: 'felipelima85@gmail.com',
        password: 'owner-senha-segura-123',
        acceptedPrivacy: true,
      })
      .expect(201);

    const adminLgpd = await ownerAgent.get('/api/admin/lgpd/overview').expect(200);
    expect(adminLgpd.body.metrics.openRequests).toBe(1);
    expect(adminLgpd.body.requests).toHaveLength(1);

    await ownerAgent
      .patch(`/api/admin/lgpd/requests/${dsarId}`)
      .set(CSRF)
      .send({ status: 'concluido', responseNote: 'Orientado a solicitar portabilidade junto à clínica.' })
      .expect(200);

    const updatedDpo = await ownerAgent
      .patch('/api/admin/lgpd/settings')
      .set(CSRF)
      .send({ dpoEmail: 'dpo@nutrivinculo.com.br', retentionYears: 20 })
      .expect(200);
    expect(updatedDpo.body.settings.dpoEmail).toBe('dpo@nutrivinculo.com.br');
  });
});

