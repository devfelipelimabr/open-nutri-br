import fs from 'node:fs';
import path from 'node:path';

/** Raiz do pacote web/ (onde ficam data/ e dist/), funciona tanto em tsx quanto no bundle CJS. */
export const WEB_ROOT =
  fs.existsSync(path.resolve(process.cwd(), 'server', 'app.ts')) || fs.existsSync(path.resolve(process.cwd(), 'dist-server'))
    ? process.cwd()
    : path.resolve(__dirname, '..');

function bool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'sim'].includes(value.toLowerCase());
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
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const production = env.NODE_ENV === 'production';
  const defaultDist = fs.existsSync(path.join(WEB_ROOT, 'dist', 'index.html'))
    ? path.join(WEB_ROOT, 'dist')
    : fs.existsSync(path.join(WEB_ROOT, 'public', 'index.html'))
      ? path.join(WEB_ROOT, 'public')
      : path.join(WEB_ROOT, 'dist');
  return {
    port: Number(env.PORT ?? 8080),
    dataDir: path.resolve(env.DATA_DIR ?? path.join(WEB_ROOT, 'data')),
    production,
    allowRegistration: bool(env.ALLOW_REGISTRATION, true),
    cookieSecure: bool(env.COOKIE_SECURE, production),
    sessionDays: Number(env.SESSION_DAYS ?? 30),
    clientDist: path.resolve(env.CLIENT_DIST ?? defaultDist),
    trustProxy: bool(env.TRUST_PROXY, true),
  };
}
