import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_SAAS_OWNER_EMAIL } from './lib/adminRules';

/** Raiz do pacote web/ (onde ficam data/ e dist/), funciona tanto em tsx quanto no bundle CJS. */
export const WEB_ROOT =
  fs.existsSync(path.resolve(process.cwd(), 'server', 'app.ts')) || fs.existsSync(path.resolve(process.cwd(), 'dist-server'))
    ? process.cwd()
    : path.resolve(__dirname, '..');

function bool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'sim'].includes(value.toLowerCase());
}

function cleanOpt(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function parseOrigin(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
}

function parseAllowedOrigins(rawList: string | undefined, appUrl: string): string[] {
  const origins = new Set<string>();
  const appOrigin = parseOrigin(appUrl);
  if (appOrigin) origins.add(appOrigin);
  if (rawList) {
    for (const part of rawList.split(',')) {
      const origin = parseOrigin(part);
      if (origin) origins.add(origin);
    }
  }
  return Array.from(origins);
}

export interface ServerConfig {
  port: number;
  /** Pasta com o banco de contas e um arquivo SQLite por profissional. */
  dataDir: string;
  production: boolean;
  /** Se novas contas podem ser criadas pela tela de cadastro. */
  allowRegistration: boolean;
  /** Cookie de sessão só por HTTPS (ligado por padrão em produção). */
  cookieSecure: boolean;
  sessionDays: number;
  /** Pasta do build do cliente (vite build), servida em produção. */
  clientDist: string;
  /** Atrás de proxy reverso (Nginx, Discloud, Render...): confia no X-Forwarded-For. */
  trustProxy: boolean;
  /** URL pública da aplicação (injetada via APP_URL no AI Studio ou configurada em produção). */
  appUrl: string;
  /** Origens JavaScript autorizadas para requisições autenticadas (CORS estrito). */
  allowedOrigins?: string[];
  /** Domínio base para subdomínio por cliente (ex.: nutrivinculo.com.br). */
  baseDomain?: string;
  /** Domínio do cookie de sessão para compartilhar sessão entre subdomínios (ex.: .nutrivinculo.com.br). */
  cookieDomain?: string;
  /** Credenciais OAuth 2.0 do Google (estritamente no servidor). */
  googleClientId?: string;
  googleClientSecret?: string;
  /** E-mail do proprietário (Owner) do SaaS com acesso administrativo irrestrito. */
  ownerEmail: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const production = env['NODE_ENV'] === 'production';
  const defaultDist = fs.existsSync(path.join(WEB_ROOT, 'dist', 'index.html'))
    ? path.join(WEB_ROOT, 'dist')
    : fs.existsSync(path.join(WEB_ROOT, 'public', 'index.html'))
      ? path.join(WEB_ROOT, 'public')
      : path.join(WEB_ROOT, 'dist');
  const port = Number(env['PORT'] ?? 8080);
  const baseDomain = cleanOpt(env['BASE_DOMAIN'])?.toLowerCase().replace(/^\.+|\.+$/g, '');
  const defaultAppUrl = baseDomain
    ? `https://${baseDomain}`
    : process.cwd().startsWith('/home/node')
      ? 'https://nutri-vinculo.discloud.dev'
      : `http://localhost:${port}`;
  const appUrl = (cleanOpt(env['APP_URL']) ?? defaultAppUrl).replace(/\/+$/, '');
  const allowedOrigins = parseAllowedOrigins(env['ALLOWED_ORIGINS'], appUrl);
  const cookieDomain = cleanOpt(env['COOKIE_DOMAIN'])?.toLowerCase();

  return {
    port,
    dataDir: path.resolve(env['DATA_DIR'] ?? path.join(WEB_ROOT, 'data')),
    production,
    allowRegistration: bool(env['ALLOW_REGISTRATION'], true),
    cookieSecure: bool(env['COOKIE_SECURE'], production),
    sessionDays: Number(env['SESSION_DAYS'] ?? 30),
    clientDist: path.resolve(env['CLIENT_DIST'] ?? defaultDist),
    trustProxy: bool(env['TRUST_PROXY'], true),
    appUrl,
    allowedOrigins,
    baseDomain,
    cookieDomain,
    googleClientId: cleanOpt(env['GOOGLE_CLIENT_ID']),
    googleClientSecret: cleanOpt(env['GOOGLE_CLIENT_SECRET']),
    ownerEmail: (cleanOpt(env['SAAS_OWNER_EMAIL']) ?? DEFAULT_SAAS_OWNER_EMAIL).toLowerCase(),
  };
}
