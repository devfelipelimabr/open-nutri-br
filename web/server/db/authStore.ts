import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { SqliteFileDb } from './sqlite';

const scrypt = promisify(crypto.scrypt) as (password: crypto.BinaryLike, salt: crypto.BinaryLike, keylen: number, options: crypto.ScryptOptions) => Promise<Buffer>;

export interface User {
  id: string;
  name: string;
  email: string;
  created_at: string;
}

interface UserRow extends User {
  password_hash: string;
}

export interface SessionInfo {
  id: string;
  created_at: string;
  last_seen_at: string;
  user_agent: string | null;
  current: boolean;
}

const MIGRATIONS = [
  `
  CREATE TABLE users (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE sessions (
    id TEXT PRIMARY KEY NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user_agent TEXT,
    created_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );
  CREATE INDEX sessions_user ON sessions (user_id);
  `,
];

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };
export const MIN_PASSWORD = 8;

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password.normalize('NFC'), salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), hash.toString('base64')].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [kind, n, r, p, salt, hash] = stored.split('$');
  if (kind !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64');
  const actual = await scrypt(password.normalize('NFC'), Buffer.from(salt, 'base64'), expected.length, { N: Number(n), r: Number(r), p: Number(p) });
  return crypto.timingSafeEqual(expected, actual);
}

const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex');

/** Contas e sessões (um banco à parte; os dados clínicos ficam no arquivo de cada profissional). */
export class AuthStore {
  readonly db: SqliteFileDb;

  constructor(dataDir: string, private readonly sessionDays: number) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.db = new SqliteFileDb(path.join(dataDir, 'contas.sqlite'));
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    const version = this.db.pragma('user_version', { simple: true }) as number;
    for (let v = version; v < MIGRATIONS.length; v++) {
      this.db.transaction(() => {
        this.db.exec(MIGRATIONS[v]);
        this.db.pragma(`user_version = ${v + 1}`);
      })();
    }
  }

  async createUser(name: string, email: string, password: string): Promise<User> {
    const now = new Date().toISOString();
    const user: User = { id: crypto.randomBytes(16).toString('hex'), name: name.trim(), email: email.trim().toLowerCase(), created_at: now };
    const passwordHash = await hashPassword(password);
    this.db
      .prepare('INSERT INTO users (id, name, email, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(user.id, user.name, user.email, passwordHash, now, now);
    return user;
  }

  findByEmail(email: string): UserRow | undefined {
    return this.db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase()) as UserRow | undefined;
  }

  getUser(id: string): User | undefined {
    return this.db.prepare('SELECT id, name, email, created_at FROM users WHERE id = ?').get(id) as User | undefined;
  }

  async checkPassword(userId: string, password: string): Promise<boolean> {
    const row = this.db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId) as { password_hash: string } | undefined;
    return row ? verifyPassword(password, row.password_hash) : false;
  }

  async setPassword(userId: string, password: string): Promise<void> {
    this.db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(await hashPassword(password), new Date().toISOString(), userId);
  }

  updateName(userId: string, name: string) {
    this.db.prepare('UPDATE users SET name = ?, updated_at = ? WHERE id = ?').run(name.trim(), new Date().toISOString(), userId);
  }

  deleteUser(userId: string) {
    this.db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  }

  /** Cria a sessão e devolve o token (só o hash fica no banco). */
  createSession(userId: string, userAgent: string | undefined): { token: string; expires: Date } {
    const token = crypto.randomBytes(32).toString('base64url');
    const now = new Date();
    const expires = new Date(now.getTime() + this.sessionDays * 86_400_000);
    this.db
      .prepare('INSERT INTO sessions (id, token_hash, user_id, user_agent, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(crypto.randomBytes(12).toString('hex'), sha256(token), userId, userAgent?.slice(0, 300) ?? null, now.toISOString(), now.toISOString(), expires.toISOString());
    return { token, expires };
  }

  /** Usuário da sessão, se o token for válido e não tiver expirado. */
  resolveSession(token: string): { user: User; sessionId: string } | null {
    const row = this.db
      .prepare(
        `SELECT s.id AS session_id, s.expires_at, s.last_seen_at, u.id, u.name, u.email, u.created_at
         FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`,
      )
      .get(sha256(token)) as (User & { session_id: string; expires_at: string; last_seen_at: string }) | undefined;
    if (!row) return null;
    if (new Date(row.expires_at).getTime() < Date.now()) {
      this.db.prepare('DELETE FROM sessions WHERE id = ?').run(row.session_id);
      return null;
    }
    // Atualiza o "visto por último" no máximo a cada 5 minutos.
    if (Date.now() - new Date(row.last_seen_at).getTime() > 5 * 60_000) {
      this.db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?').run(new Date().toISOString(), row.session_id);
    }
    return { user: { id: row.id, name: row.name, email: row.email, created_at: row.created_at }, sessionId: row.session_id };
  }

  listSessions(userId: string, currentId: string): SessionInfo[] {
    const rows = this.db
      .prepare('SELECT id, created_at, last_seen_at, user_agent FROM sessions WHERE user_id = ? ORDER BY last_seen_at DESC')
      .all(userId) as Omit<SessionInfo, 'current'>[];
    return rows.map((row) => ({ ...row, current: row.id === currentId }));
  }

  deleteSession(sessionId: string) {
    this.db.prepare('DELETE FROM sessions WHERE id = ?').run(sessionId);
  }

  deleteOtherSessions(userId: string, keepId: string) {
    this.db.prepare('DELETE FROM sessions WHERE user_id = ? AND id <> ?').run(userId, keepId);
  }

  purgeExpired() {
    this.db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(new Date().toISOString());
  }

  close() {
    this.db.close();
  }
}
