import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  canAccessAdmin,
  DEFAULT_SAAS_OWNER_EMAIL,
  isValidAccountStatus,
  isValidInquiryStatus,
  isValidPlanTier,
  resolveEffectiveRole,
  type AccountStatus,
  type InquiryStatus,
  type PlanTier,
  type UserRole,
} from '../lib/adminRules';
import {
  computeDsarDueDate,
  CURRENT_PRIVACY_VERSION,
  CURRENT_TERMS_VERSION,
  DEFAULT_RETENTION_YEARS,
  generateProtocolCode,
  isValidDsarRole,
  isValidDsarStatus,
  isValidDsarType,
  type DsarRequesterRole,
  type DsarRequestType,
  type DsarStatus,
} from '../lib/lgpdRules';
import { normalizeSubdomain, validateSubdomain } from '../lib/tenant';
import { SqliteFileDb } from './sqlite';

const scrypt = promisify(crypto.scrypt) as (
  password: crypto.BinaryLike,
  salt: crypto.BinaryLike,
  keylen: number,
  options: crypto.ScryptOptions,
) => Promise<Buffer>;

export type AuthProvider = 'local' | 'google';

export interface User {
  id: string;
  name: string;
  email: string;
  subdomain: string;
  clinic_name: string | null;
  avatar_url: string | null;
  auth_provider: AuthProvider;
  has_password: boolean;
  role: UserRole;
  status: AccountStatus;
  plan_tier: PlanTier;
  is_admin: boolean;
  privacy_policy_version: string | null;
  privacy_accepted_at: string | null;
  terms_version: string | null;
  terms_accepted_at: string | null;
  created_at: string;
}

export interface LgpdPlatformSettings {
  dpoName: string;
  dpoEmail: string;
  privacyPolicyVersion: string;
  termsVersion: string;
  retentionYears: number;
}

export interface PrivacyRequestRecord {
  id: string;
  protocol_code: string;
  requester_name: string;
  requester_email: string;
  requester_role: DsarRequesterRole;
  request_type: DsarRequestType;
  details: string;
  status: DsarStatus;
  response_note: string | null;
  due_at: string;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
}

export interface UserConsentLogRecord {
  id: string;
  user_id: string;
  document_type: string;
  document_version: string;
  action: string;
  ip_hash: string | null;
  user_agent: string | null;
  created_at: string;
}

export interface AdminTenantSummary extends User {
  admin_notes: string | null;
  active_sessions: number;
  last_seen_at: string | null;
}

export interface AdminSessionRecord {
  id: string;
  user_id: string;
  user_name: string;
  user_email: string;
  subdomain: string;
  user_agent: string | null;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
}

export interface ClinicInquiryRecord {
  id: string;
  contact_name: string;
  contact_email: string;
  clinic_name: string;
  team_size: string;
  status: InquiryStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminAuditRecord {
  id: string;
  actor_user_id: string;
  actor_email: string;
  action: string;
  target_user_id: string | null;
  target_email: string | null;
  summary: string;
  created_at: string;
}

export interface PlatformSettings {
  allowRegistration: boolean;
  defaultPlan: PlanTier;
  maintenanceNotice: string;
}

export interface PublicTenantInfo {
  subdomain: string;
  clinic_name: string | null;
  owner_name: string;
}

interface RawUserRow {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  subdomain: string | null;
  clinic_name: string | null;
  google_sub: string | null;
  avatar_url: string | null;
  auth_provider: string | null;
  role?: string | null;
  status?: string | null;
  plan_tier?: string | null;
  admin_notes?: string | null;
  privacy_policy_version?: string | null;
  privacy_accepted_at?: string | null;
  terms_version?: string | null;
  terms_accepted_at?: string | null;
  created_at: string;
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
  `
  ALTER TABLE users ADD COLUMN subdomain TEXT;
  ALTER TABLE users ADD COLUMN clinic_name TEXT;
  ALTER TABLE users ADD COLUMN google_sub TEXT;
  ALTER TABLE users ADD COLUMN avatar_url TEXT;
  ALTER TABLE users ADD COLUMN auth_provider TEXT NOT NULL DEFAULT 'local';
  CREATE UNIQUE INDEX users_subdomain_unique ON users (lower(subdomain)) WHERE subdomain IS NOT NULL;
  CREATE UNIQUE INDEX users_google_sub_unique ON users (google_sub) WHERE google_sub IS NOT NULL;
  `,
  `
  ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'member';
  ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'active';
  ALTER TABLE users ADD COLUMN plan_tier TEXT NOT NULL DEFAULT 'autonomo';
  ALTER TABLE users ADD COLUMN admin_notes TEXT;

  CREATE TABLE platform_settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE clinic_inquiries (
    id TEXT PRIMARY KEY NOT NULL,
    contact_name TEXT NOT NULL,
    contact_email TEXT NOT NULL,
    clinic_name TEXT NOT NULL,
    team_size TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'novo',
    notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX clinic_inquiries_created ON clinic_inquiries (created_at DESC);

  CREATE TABLE admin_audit_logs (
    id TEXT PRIMARY KEY NOT NULL,
    actor_user_id TEXT NOT NULL,
    actor_email TEXT NOT NULL,
    action TEXT NOT NULL,
    target_user_id TEXT,
    target_email TEXT,
    summary TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX admin_audit_created ON admin_audit_logs (created_at DESC);
  `,
  `
  ALTER TABLE users ADD COLUMN privacy_policy_version TEXT;
  ALTER TABLE users ADD COLUMN privacy_accepted_at TEXT;
  ALTER TABLE users ADD COLUMN terms_version TEXT;
  ALTER TABLE users ADD COLUMN terms_accepted_at TEXT;

  CREATE TABLE privacy_requests (
    id TEXT PRIMARY KEY NOT NULL,
    protocol_code TEXT NOT NULL UNIQUE,
    requester_name TEXT NOT NULL,
    requester_email TEXT NOT NULL,
    requester_role TEXT NOT NULL DEFAULT 'visitante',
    request_type TEXT NOT NULL,
    details TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'aberto',
    response_note TEXT,
    due_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    resolved_at TEXT
  );
  CREATE INDEX privacy_requests_created ON privacy_requests (created_at DESC);

  CREATE TABLE user_consent_logs (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    document_type TEXT NOT NULL,
    document_version TEXT NOT NULL,
    action TEXT NOT NULL,
    ip_hash TEXT,
    user_agent TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX user_consent_logs_user ON user_consent_logs (user_id, created_at DESC);
  `,
];

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };
export const MIN_PASSWORD = 8;

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password.normalize('NFC'), salt, SCRYPT.keylen, {
    N: SCRYPT.N,
    r: SCRYPT.r,
    p: SCRYPT.p,
  });
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), hash.toString('base64')].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (!stored) return false;
  const [kind, n, r, p, salt, hash] = stored.split('$');
  if (kind !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64');
  const actual = await scrypt(password.normalize('NFC'), Buffer.from(salt, 'base64'), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
  });
  return crypto.timingSafeEqual(expected, actual);
}

const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex');

/** Contas, subdomínios de clientes, sessões e administração global do SaaS. */
export class AuthStore {
  readonly db: SqliteFileDb;
  readonly ownerEmail: string;

  constructor(
    dataDir: string,
    private readonly sessionDays: number,
    ownerEmail: string = DEFAULT_SAAS_OWNER_EMAIL,
  ) {
    this.ownerEmail = ownerEmail.trim().toLowerCase() || DEFAULT_SAAS_OWNER_EMAIL;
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
    this.backfillMissingSubdomains();
    this.syncOwnerRole();
  }

  private mapUser(row: RawUserRow): User {
    const role = resolveEffectiveRole(row.email, row.role, this.ownerEmail);
    const status: AccountStatus =
      role === 'owner'
        ? 'active'
        : isValidAccountStatus(row.status)
          ? row.status
          : 'active';
    const plan_tier: PlanTier = isValidPlanTier(row.plan_tier) ? row.plan_tier : 'autonomo';
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      subdomain: row.subdomain ?? '',
      clinic_name: row.clinic_name ?? null,
      avatar_url: row.avatar_url ?? null,
      auth_provider: row.auth_provider === 'google' ? 'google' : 'local',
      has_password: Boolean(row.password_hash && row.password_hash.startsWith('scrypt$')),
      role,
      status,
      plan_tier,
      is_admin: canAccessAdmin(role, status),
      privacy_policy_version: row.privacy_policy_version ?? null,
      privacy_accepted_at: row.privacy_accepted_at ?? null,
      terms_version: row.terms_version ?? null,
      terms_accepted_at: row.terms_accepted_at ?? null,
      created_at: row.created_at,
    };
  }

  private syncOwnerRole() {
    const now = new Date().toISOString();
    this.db
      .prepare("UPDATE users SET role = 'owner', status = 'active', updated_at = ? WHERE lower(email) = ? AND (role <> 'owner' OR status <> 'active')")
      .run(now, this.ownerEmail);
  }

  private backfillMissingSubdomains() {
    const missing = this.db
      .prepare("SELECT id, name, email FROM users WHERE subdomain IS NULL OR subdomain = ''")
      .all() as { id: string; name: string; email: string }[];
    if (missing.length === 0) return;

    const now = new Date().toISOString();
    for (const row of missing) {
      const slug = this.generateUniqueSubdomain(row.name || row.email.split('@')[0] || 'clinica');
      this.db
        .prepare('UPDATE users SET subdomain = ?, updated_at = ? WHERE id = ?')
        .run(slug, now, row.id);
    }
  }

  isSubdomainAvailable(slug: string, excludeUserId?: string): boolean {
    const clean = slug.trim().toLowerCase();
    const check = validateSubdomain(clean);
    if (!check.ok) return false;
    const row = excludeUserId
      ? (this.db
          .prepare('SELECT id FROM users WHERE lower(subdomain) = ? AND id <> ?')
          .get(check.slug, excludeUserId) as { id: string } | undefined)
      : (this.db.prepare('SELECT id FROM users WHERE lower(subdomain) = ?').get(check.slug) as
          | { id: string }
          | undefined);
    return !row;
  }

  generateUniqueSubdomain(seed: string): string {
    const normalized = normalizeSubdomain(seed);
    let base = normalized.length >= 3 ? normalized : `nutri-${normalized || 'clinica'}`;
    if (!validateSubdomain(base).ok) {
      base = `clinica-${base}`.slice(0, 32).replace(/-+$/g, '');
    }
    if (this.isSubdomainAvailable(base)) return base;

    for (let i = 2; i <= 999; i++) {
      const suffix = `-${i}`;
      const candidate = `${base.slice(0, 40 - suffix.length).replace(/-+$/g, '')}${suffix}`;
      if (this.isSubdomainAvailable(candidate)) return candidate;
    }

    return `nutri-${crypto.randomBytes(4).toString('hex')}`;
  }

  async createUser(
    name: string,
    email: string,
    password: string,
    options?: { subdomain?: string; clinicName?: string | null; planTier?: PlanTier; role?: UserRole },
  ): Promise<User> {
    const now = new Date().toISOString();
    const id = crypto.randomBytes(16).toString('hex');
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    const clinicName = options?.clinicName?.trim() ? options.clinicName.trim().slice(0, 80) : null;
    const subdomain = options?.subdomain
      ? options.subdomain.trim().toLowerCase()
      : this.generateUniqueSubdomain(clinicName || cleanName || cleanEmail.split('@')[0] || 'clinica');
    const planTier: PlanTier = options?.planTier && isValidPlanTier(options.planTier) ? options.planTier : this.getPlatformSettings(true).defaultPlan;
    const role = resolveEffectiveRole(cleanEmail, options?.role ?? 'member', this.ownerEmail);

    const passwordHash = await hashPassword(password);
    this.db
      .prepare(
        `INSERT INTO users (id, name, email, password_hash, subdomain, clinic_name, auth_provider, role, status, plan_tier, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'local', ?, 'active', ?, ?, ?)`,
      )
      .run(id, cleanName, cleanEmail, passwordHash, subdomain, clinicName, role, planTier, now, now);

    return {
      id,
      name: cleanName,
      email: cleanEmail,
      subdomain,
      clinic_name: clinicName,
      avatar_url: null,
      auth_provider: 'local',
      has_password: true,
      role,
      status: 'active',
      plan_tier: planTier,
      is_admin: canAccessAdmin(role, 'active'),
      privacy_policy_version: null,
      privacy_accepted_at: null,
      terms_version: null,
      terms_accepted_at: null,
      created_at: now,
    };
  }

  createGoogleUser(params: {
    googleSub: string;
    name: string;
    email: string;
    avatarUrl?: string | null;
    preferredSubdomain?: string | null;
    clinicName?: string | null;
  }): User {
    const now = new Date().toISOString();
    const id = crypto.randomBytes(16).toString('hex');
    const cleanName = params.name.trim() || params.email.split('@')[0] || 'Profissional';
    const cleanEmail = params.email.trim().toLowerCase();
    const clinicName = params.clinicName?.trim() ? params.clinicName.trim().slice(0, 80) : null;
    const avatarUrl = params.avatarUrl?.trim() ? params.avatarUrl.trim().slice(0, 500) : null;
    const planTier = this.getPlatformSettings(true).defaultPlan;
    const role = resolveEffectiveRole(cleanEmail, 'member', this.ownerEmail);

    let subdomain: string;
    if (params.preferredSubdomain && this.isSubdomainAvailable(params.preferredSubdomain)) {
      subdomain = params.preferredSubdomain.trim().toLowerCase();
    } else {
      subdomain = this.generateUniqueSubdomain(clinicName || cleanName || cleanEmail.split('@')[0] || 'clinica');
    }

    this.db
      .prepare(
        `INSERT INTO users (id, name, email, password_hash, subdomain, clinic_name, google_sub, avatar_url, auth_provider, role, status, plan_tier, created_at, updated_at)
         VALUES (?, ?, ?, '', ?, ?, ?, ?, 'google', ?, 'active', ?, ?, ?)`,
      )
      .run(id, cleanName, cleanEmail, subdomain, clinicName, params.googleSub, avatarUrl, role, planTier, now, now);

    return {
      id,
      name: cleanName,
      email: cleanEmail,
      subdomain,
      clinic_name: clinicName,
      avatar_url: avatarUrl,
      auth_provider: 'google',
      has_password: false,
      role,
      status: 'active',
      plan_tier: planTier,
      is_admin: canAccessAdmin(role, 'active'),
      privacy_policy_version: null,
      privacy_accepted_at: null,
      terms_version: null,
      terms_accepted_at: null,
      created_at: now,
    };
  }

  linkGoogleAccount(userId: string, googleSub: string, avatarUrl?: string | null): User | undefined {
    const now = new Date().toISOString();
    const cleanAvatar = avatarUrl?.trim() ? avatarUrl.trim().slice(0, 500) : null;
    this.db
      .prepare(
        'UPDATE users SET google_sub = ?, avatar_url = COALESCE(?, avatar_url), updated_at = ? WHERE id = ?',
      )
      .run(googleSub, cleanAvatar, now, userId);
    return this.getUser(userId);
  }

  findByEmail(email: string): (User & { password_hash: string; google_sub: string | null }) | undefined {
    const row = this.db
      .prepare('SELECT * FROM users WHERE email = ?')
      .get(email.trim().toLowerCase()) as RawUserRow | undefined;
    if (!row) return undefined;
    return { ...this.mapUser(row), password_hash: row.password_hash, google_sub: row.google_sub };
  }

  findByGoogleSub(googleSub: string): User | undefined {
    const row = this.db
      .prepare('SELECT * FROM users WHERE google_sub = ?')
      .get(googleSub) as RawUserRow | undefined;
    return row ? this.mapUser(row) : undefined;
  }

  findBySubdomain(subdomain: string): PublicTenantInfo | undefined {
    const row = this.db
      .prepare('SELECT subdomain, clinic_name, name FROM users WHERE lower(subdomain) = ?')
      .get(subdomain.trim().toLowerCase()) as
      | { subdomain: string; clinic_name: string | null; name: string }
      | undefined;
    if (!row) return undefined;
    return {
      subdomain: row.subdomain,
      clinic_name: row.clinic_name,
      owner_name: row.name,
    };
  }

  getUser(id: string): User | undefined {
    const row = this.db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(id) as RawUserRow | undefined;
    return row ? this.mapUser(row) : undefined;
  }

  updateTenant(userId: string, subdomain: string, clinicName: string | null): User | undefined {
    const now = new Date().toISOString();
    const cleanSlug = subdomain.trim().toLowerCase();
    const cleanClinic = clinicName?.trim() ? clinicName.trim().slice(0, 80) : null;
    this.db
      .prepare('UPDATE users SET subdomain = ?, clinic_name = ?, updated_at = ? WHERE id = ?')
      .run(cleanSlug, cleanClinic, now, userId);
    return this.getUser(userId);
  }

  hasPassword(userId: string): boolean {
    const row = this.db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId) as
      | { password_hash: string }
      | undefined;
    return Boolean(row?.password_hash && row.password_hash.startsWith('scrypt$'));
  }

  async checkPassword(userId: string, password: string): Promise<boolean> {
    const row = this.db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId) as
      | { password_hash: string }
      | undefined;
    return row ? verifyPassword(password, row.password_hash) : false;
  }

  async setPassword(userId: string, password: string): Promise<void> {
    this.db
      .prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
      .run(await hashPassword(password), new Date().toISOString(), userId);
  }

  updateName(userId: string, name: string) {
    this.db
      .prepare('UPDATE users SET name = ?, updated_at = ? WHERE id = ?')
      .run(name.trim(), new Date().toISOString(), userId);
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
      .prepare(
        'INSERT INTO sessions (id, token_hash, user_id, user_agent, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        crypto.randomBytes(12).toString('hex'),
        sha256(token),
        userId,
        userAgent?.slice(0, 300) ?? null,
        now.toISOString(),
        now.toISOString(),
        expires.toISOString(),
      );
    return { token, expires };
  }

  /** Usuário da sessão, se o token for válido, não tiver expirado e a conta estiver ativa. */
  resolveSession(token: string): { user: User; sessionId: string } | null {
    const row = this.db
      .prepare(
        `SELECT s.id AS session_id, s.expires_at, s.last_seen_at,
                u.id, u.name, u.email, u.password_hash, u.subdomain, u.clinic_name,
                u.google_sub, u.avatar_url, u.auth_provider, u.role, u.status, u.plan_tier,
                u.privacy_policy_version, u.privacy_accepted_at, u.terms_version, u.terms_accepted_at,
                u.created_at
         FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`,
      )
      .get(sha256(token)) as (RawUserRow & { session_id: string; expires_at: string; last_seen_at: string }) | undefined;
    if (!row) return null;
    if (new Date(row.expires_at).getTime() < Date.now()) {
      this.db.prepare('DELETE FROM sessions WHERE id = ?').run(row.session_id);
      return null;
    }
    const mapped = this.mapUser(row);
    if (mapped.status === 'suspended') {
      this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(mapped.id);
      return null;
    }
    // Atualiza o "visto por último" no máximo a cada 5 minutos.
    if (Date.now() - new Date(row.last_seen_at).getTime() > 5 * 60_000) {
      this.db
        .prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?')
        .run(new Date().toISOString(), row.session_id);
    }
    return { user: mapped, sessionId: row.session_id };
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

  revokeAllUserSessions(userId: string): number {
    const result = this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
    return result.changes;
  }

  purgeExpired() {
    this.db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(new Date().toISOString());
  }

  // ── Administração Global do SaaS ──────────────────────────────────────────

  getPlatformSettings(defaultAllowRegistration: boolean): PlatformSettings {
    const rows = this.db.prepare('SELECT key, value FROM platform_settings').all() as { key: string; value: string }[];
    const map = new Map(rows.map((r) => [r.key, r.value]));
    const rawAllow = map.get('allow_registration');
    const rawPlan = map.get('default_plan');
    const rawNotice = map.get('maintenance_notice');

    return {
      allowRegistration:
        rawAllow === undefined ? defaultAllowRegistration : rawAllow === 'true',
      defaultPlan: isValidPlanTier(rawPlan) ? rawPlan : 'autonomo',
      maintenanceNotice: rawNotice ?? '',
    };
  }

  updatePlatformSettings(patch: Partial<PlatformSettings>, defaultAllowRegistration: boolean): PlatformSettings {
    const now = new Date().toISOString();
    const upsert = this.db.prepare(
      `INSERT INTO platform_settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    );

    this.db.transaction(() => {
      if (typeof patch.allowRegistration === 'boolean') {
        upsert.run('allow_registration', patch.allowRegistration ? 'true' : 'false', now);
      }
      if (patch.defaultPlan && isValidPlanTier(patch.defaultPlan)) {
        upsert.run('default_plan', patch.defaultPlan, now);
      }
      if (typeof patch.maintenanceNotice === 'string') {
        upsert.run('maintenance_notice', patch.maintenanceNotice.trim().slice(0, 240), now);
      }
    })();

    return this.getPlatformSettings(defaultAllowRegistration);
  }

  listUsersForAdmin(): AdminTenantSummary[] {
    const nowIso = new Date().toISOString();
    const rows = this.db
      .prepare(
        `SELECT u.*,
                (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.expires_at >= ?) AS active_sessions,
                (SELECT MAX(s.last_seen_at) FROM sessions s WHERE s.user_id = u.id) AS last_seen_at
         FROM users u
         ORDER BY u.created_at DESC`,
      )
      .all(nowIso) as (RawUserRow & { active_sessions: number; last_seen_at: string | null })[];

    return rows.map((row) => ({
      ...this.mapUser(row),
      admin_notes: row.admin_notes ?? null,
      active_sessions: Number(row.active_sessions ?? 0),
      last_seen_at: row.last_seen_at ?? null,
    }));
  }

  updateUserAdmin(
    userId: string,
    patch: {
      role?: UserRole;
      status?: AccountStatus;
      plan_tier?: PlanTier;
      clinic_name?: string | null;
      admin_notes?: string | null;
    },
  ): AdminTenantSummary | undefined {
    const existing = this.db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as RawUserRow | undefined;
    if (!existing) return undefined;

    const currentMapped = this.mapUser(existing);
    const nextRole = patch.role ?? currentMapped.role;
    const nextStatus = patch.status ?? currentMapped.status;
    const nextPlan = patch.plan_tier ?? currentMapped.plan_tier;
    const nextClinic =
      patch.clinic_name !== undefined
        ? patch.clinic_name?.trim()
          ? patch.clinic_name.trim().slice(0, 80)
          : null
        : existing.clinic_name;
    const nextNotes =
      patch.admin_notes !== undefined
        ? patch.admin_notes?.trim()
          ? patch.admin_notes.trim().slice(0, 500)
          : null
        : existing.admin_notes ?? null;

    const now = new Date().toISOString();
    this.db
      .prepare(
        'UPDATE users SET role = ?, status = ?, plan_tier = ?, clinic_name = ?, admin_notes = ?, updated_at = ? WHERE id = ?',
      )
      .run(nextRole, nextStatus, nextPlan, nextClinic, nextNotes, now, userId);

    if (nextStatus === 'suspended') {
      this.revokeAllUserSessions(userId);
    }

    return this.listUsersForAdmin().find((u) => u.id === userId);
  }

  listAllActiveSessions(limit = 100): AdminSessionRecord[] {
    const nowIso = new Date().toISOString();
    const rows = this.db
      .prepare(
        `SELECT s.id, s.user_id, s.user_agent, s.created_at, s.last_seen_at, s.expires_at,
                u.name AS user_name, u.email AS user_email, COALESCE(u.subdomain, '') AS subdomain
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.expires_at >= ?
         ORDER BY s.last_seen_at DESC
         LIMIT ?`,
      )
      .all(nowIso, limit) as AdminSessionRecord[];
    return rows;
  }

  getSessionById(sessionId: string): { id: string; user_id: string } | undefined {
    return this.db.prepare('SELECT id, user_id FROM sessions WHERE id = ?').get(sessionId) as
      | { id: string; user_id: string }
      | undefined;
  }

  createClinicInquiry(params: {
    contactName: string;
    contactEmail: string;
    clinicName: string;
    teamSize: string;
  }): ClinicInquiryRecord {
    const id = crypto.randomBytes(12).toString('hex');
    const now = new Date().toISOString();
    const contactName = params.contactName.trim().slice(0, 120);
    const contactEmail = params.contactEmail.trim().toLowerCase().slice(0, 160);
    const clinicName = params.clinicName.trim().slice(0, 120);
    const teamSize = params.teamSize.trim().slice(0, 32);

    this.db
      .prepare(
        `INSERT INTO clinic_inquiries (id, contact_name, contact_email, clinic_name, team_size, status, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'novo', NULL, ?, ?)`,
      )
      .run(id, contactName, contactEmail, clinicName, teamSize, now, now);

    return {
      id,
      contact_name: contactName,
      contact_email: contactEmail,
      clinic_name: clinicName,
      team_size: teamSize,
      status: 'novo',
      notes: null,
      created_at: now,
      updated_at: now,
    };
  }

  listClinicInquiries(): ClinicInquiryRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM clinic_inquiries ORDER BY created_at DESC LIMIT 200')
      .all() as ClinicInquiryRecord[];
    return rows.map((r) => ({
      ...r,
      status: isValidInquiryStatus(r.status) ? r.status : 'novo',
    }));
  }

  updateClinicInquiry(
    id: string,
    patch: { status?: InquiryStatus; notes?: string | null },
  ): ClinicInquiryRecord | undefined {
    const existing = this.db
      .prepare('SELECT * FROM clinic_inquiries WHERE id = ?')
      .get(id) as ClinicInquiryRecord | undefined;
    if (!existing) return undefined;

    const nextStatus: InquiryStatus =
      patch.status && isValidInquiryStatus(patch.status)
        ? patch.status
        : isValidInquiryStatus(existing.status)
          ? existing.status
          : 'novo';
    const nextNotes =
      patch.notes !== undefined
        ? patch.notes?.trim()
          ? patch.notes.trim().slice(0, 500)
          : null
        : existing.notes;
    const now = new Date().toISOString();

    this.db
      .prepare('UPDATE clinic_inquiries SET status = ?, notes = ?, updated_at = ? WHERE id = ?')
      .run(nextStatus, nextNotes, now, id);

    return {
      ...existing,
      status: nextStatus,
      notes: nextNotes,
      updated_at: now,
    };
  }

  recordAuditLog(entry: {
    actorUserId: string;
    actorEmail: string;
    action: string;
    targetUserId?: string | null;
    targetEmail?: string | null;
    summary: string;
  }) {
    const id = crypto.randomBytes(12).toString('hex');
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO admin_audit_logs (id, actor_user_id, actor_email, action, target_user_id, target_email, summary, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        entry.actorUserId,
        entry.actorEmail.trim().toLowerCase(),
        entry.action.trim().slice(0, 60),
        entry.targetUserId ?? null,
        entry.targetEmail ? entry.targetEmail.trim().toLowerCase() : null,
        entry.summary.trim().slice(0, 320),
        now,
      );
  }

  listAuditLogs(limit = 100): AdminAuditRecord[] {
    return this.db
      .prepare('SELECT * FROM admin_audit_logs ORDER BY created_at DESC LIMIT ?')
      .all(limit) as AdminAuditRecord[];
  }

  // ── LGPD: DPO, Aceite de Termos e Solicitações de Titulares (DSAR) ────────

  getLgpdSettings(): LgpdPlatformSettings {
    const rows = this.db.prepare('SELECT key, value FROM platform_settings').all() as { key: string; value: string }[];
    const map = new Map(rows.map((r) => [r.key, r.value]));
    const parsedYears = Number(map.get('lgpd_retention_years') ?? DEFAULT_RETENTION_YEARS);
    return {
      dpoName: map.get('lgpd_dpo_name') || 'Encarregado de Dados (DPO) — NutriVínculo',
      dpoEmail: map.get('lgpd_dpo_email') || this.ownerEmail,
      privacyPolicyVersion: map.get('lgpd_privacy_version') || CURRENT_PRIVACY_VERSION,
      termsVersion: map.get('lgpd_terms_version') || CURRENT_TERMS_VERSION,
      retentionYears: Number.isFinite(parsedYears) && parsedYears >= 1 && parsedYears <= 50 ? parsedYears : DEFAULT_RETENTION_YEARS,
    };
  }

  updateLgpdSettings(patch: Partial<LgpdPlatformSettings>): LgpdPlatformSettings {
    const now = new Date().toISOString();
    const upsert = this.db.prepare(
      `INSERT INTO platform_settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    );

    this.db.transaction(() => {
      if (typeof patch.dpoName === 'string' && patch.dpoName.trim().length >= 2) {
        upsert.run('lgpd_dpo_name', patch.dpoName.trim().slice(0, 120), now);
      }
      if (typeof patch.dpoEmail === 'string' && patch.dpoEmail.trim().includes('@')) {
        upsert.run('lgpd_dpo_email', patch.dpoEmail.trim().toLowerCase().slice(0, 160), now);
      }
      if (typeof patch.privacyPolicyVersion === 'string' && patch.privacyPolicyVersion.trim().length >= 2) {
        upsert.run('lgpd_privacy_version', patch.privacyPolicyVersion.trim().slice(0, 40), now);
      }
      if (typeof patch.termsVersion === 'string' && patch.termsVersion.trim().length >= 2) {
        upsert.run('lgpd_terms_version', patch.termsVersion.trim().slice(0, 40), now);
      }
      if (typeof patch.retentionYears === 'number' && Number.isFinite(patch.retentionYears)) {
        const clamped = Math.max(1, Math.min(50, Math.round(patch.retentionYears)));
        upsert.run('lgpd_retention_years', String(clamped), now);
      }
    })();

    return this.getLgpdSettings();
  }

  recordUserLegalAcceptance(params: {
    userId: string;
    privacyVersion?: string;
    termsVersion?: string;
    ipHash?: string | null;
    userAgent?: string | null;
  }): User | undefined {
    const lgpd = this.getLgpdSettings();
    const privacyVersion = params.privacyVersion || lgpd.privacyPolicyVersion;
    const termsVersion = params.termsVersion || lgpd.termsVersion;
    const now = new Date().toISOString();
    const ua = params.userAgent ? params.userAgent.slice(0, 240) : null;

    this.db.transaction(() => {
      this.db
        .prepare(
          `UPDATE users
           SET privacy_policy_version = ?, privacy_accepted_at = ?, terms_version = ?, terms_accepted_at = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(privacyVersion, now, termsVersion, now, now, params.userId);

      const insertLog = this.db.prepare(
        `INSERT INTO user_consent_logs (id, user_id, document_type, document_version, action, ip_hash, user_agent, created_at)
         VALUES (?, ?, ?, ?, 'accepted', ?, ?, ?)`,
      );
      insertLog.run(crypto.randomBytes(12).toString('hex'), params.userId, 'privacy_policy', privacyVersion, params.ipHash ?? null, ua, now);
      insertLog.run(crypto.randomBytes(12).toString('hex'), params.userId, 'terms_dpa', termsVersion, params.ipHash ?? null, ua, now);
    })();

    return this.getUser(params.userId);
  }

  listUserConsentLogs(userId: string, limit = 50): UserConsentLogRecord[] {
    return this.db
      .prepare('SELECT * FROM user_consent_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT ?')
      .all(userId, limit) as UserConsentLogRecord[];
  }

  createPrivacyRequest(params: {
    requesterName: string;
    requesterEmail: string;
    requesterRole: DsarRequesterRole;
    requestType: DsarRequestType;
    details: string;
  }): PrivacyRequestRecord {
    const id = crypto.randomBytes(12).toString('hex');
    const nowDate = new Date();
    const now = nowDate.toISOString();
    const dueAt = computeDsarDueDate(nowDate);
    const protocolCode = generateProtocolCode(nowDate);
    const requesterName = params.requesterName.trim().slice(0, 120);
    const requesterEmail = params.requesterEmail.trim().toLowerCase().slice(0, 160);
    const details = params.details.trim().slice(0, 1500);

    this.db
      .prepare(
        `INSERT INTO privacy_requests
         (id, protocol_code, requester_name, requester_email, requester_role, request_type, details, status, response_note, due_at, created_at, updated_at, resolved_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'aberto', NULL, ?, ?, ?, NULL)`,
      )
      .run(id, protocolCode, requesterName, requesterEmail, params.requesterRole, params.requestType, details, dueAt, now, now);

    return {
      id,
      protocol_code: protocolCode,
      requester_name: requesterName,
      requester_email: requesterEmail,
      requester_role: params.requesterRole,
      request_type: params.requestType,
      details,
      status: 'aberto',
      response_note: null,
      due_at: dueAt,
      created_at: now,
      updated_at: now,
      resolved_at: null,
    };
  }

  listPrivacyRequests(limit = 200): PrivacyRequestRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM privacy_requests ORDER BY created_at DESC LIMIT ?')
      .all(limit) as PrivacyRequestRecord[];
    return rows.map((r) => ({
      ...r,
      requester_role: isValidDsarRole(r.requester_role) ? r.requester_role : 'visitante',
      request_type: isValidDsarType(r.request_type) ? r.request_type : 'confirmacao_acesso',
      status: isValidDsarStatus(r.status) ? r.status : 'aberto',
    }));
  }

  updatePrivacyRequest(
    id: string,
    patch: { status?: DsarStatus; responseNote?: string | null },
  ): PrivacyRequestRecord | undefined {
    const existing = this.db
      .prepare('SELECT * FROM privacy_requests WHERE id = ?')
      .get(id) as PrivacyRequestRecord | undefined;
    if (!existing) return undefined;

    const nextStatus: DsarStatus =
      patch.status && isValidDsarStatus(patch.status)
        ? patch.status
        : isValidDsarStatus(existing.status)
          ? existing.status
          : 'aberto';
    const nextNote =
      patch.responseNote !== undefined
        ? patch.responseNote?.trim()
          ? patch.responseNote.trim().slice(0, 1000)
          : null
        : existing.response_note;
    const now = new Date().toISOString();
    const resolvedAt =
      nextStatus === 'concluido' || nextStatus === 'indeferido'
        ? existing.resolved_at ?? now
        : null;

    this.db
      .prepare('UPDATE privacy_requests SET status = ?, response_note = ?, updated_at = ?, resolved_at = ? WHERE id = ?')
      .run(nextStatus, nextNote, now, resolvedAt, id);

    return {
      ...existing,
      requester_role: isValidDsarRole(existing.requester_role) ? existing.requester_role : 'visitante',
      request_type: isValidDsarType(existing.request_type) ? existing.request_type : 'confirmacao_acesso',
      status: nextStatus,
      response_note: nextNote,
      updated_at: now,
      resolved_at: resolvedAt,
    };
  }

  close() {
    this.db.close();
  }
}
