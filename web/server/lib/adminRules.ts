export const DEFAULT_SAAS_OWNER_EMAIL = 'felipelima85@gmail.com';

export type UserRole = 'owner' | 'admin' | 'member';
export type AccountStatus = 'active' | 'suspended';
export type PlanTier = 'autonomo' | 'clinica' | 'enterprise';
export type InquiryStatus = 'novo' | 'em_contato' | 'convertido' | 'arquivado';

export const PLAN_TIERS: readonly PlanTier[] = ['autonomo', 'clinica', 'enterprise'] as const;
export const ACCOUNT_STATUSES: readonly AccountStatus[] = ['active', 'suspended'] as const;
export const USER_ROLES: readonly UserRole[] = ['owner', 'admin', 'member'] as const;
export const INQUIRY_STATUSES: readonly InquiryStatus[] = ['novo', 'em_contato', 'convertido', 'arquivado'] as const;

export function normalizeEmail(email: string | null | undefined): string {
  return (email ?? '').trim().toLowerCase();
}

export function isOwnerEmail(email: string | null | undefined, ownerEmail = DEFAULT_SAAS_OWNER_EMAIL): boolean {
  const cleanUser = normalizeEmail(email);
  const cleanOwner = normalizeEmail(ownerEmail) || DEFAULT_SAAS_OWNER_EMAIL;
  return cleanUser.length > 0 && cleanUser === cleanOwner;
}

export function isValidUserRole(value: unknown): value is UserRole {
  return typeof value === 'string' && (USER_ROLES as readonly string[]).includes(value);
}

export function isValidAccountStatus(value: unknown): value is AccountStatus {
  return typeof value === 'string' && (ACCOUNT_STATUSES as readonly string[]).includes(value);
}

export function isValidPlanTier(value: unknown): value is PlanTier {
  return typeof value === 'string' && (PLAN_TIERS as readonly string[]).includes(value);
}

export function isValidInquiryStatus(value: unknown): value is InquiryStatus {
  return typeof value === 'string' && (INQUIRY_STATUSES as readonly string[]).includes(value);
}

export function resolveEffectiveRole(
  email: string,
  storedRole: string | null | undefined,
  ownerEmail = DEFAULT_SAAS_OWNER_EMAIL,
): UserRole {
  if (isOwnerEmail(email, ownerEmail)) return 'owner';
  if (storedRole === 'admin') return 'admin';
  return 'member';
}

export function canAccessAdmin(role: UserRole, status: AccountStatus): boolean {
  return status === 'active' && (role === 'owner' || role === 'admin');
}

export interface AdminMutationCheckInput {
  actor: { id: string; email: string; role: UserRole };
  target: { id: string; email: string; role: UserRole };
  ownerEmail?: string;
  nextRole?: UserRole;
  nextStatus?: AccountStatus;
  deleteAccount?: boolean;
}

export function validateAdminUserMutation(input: AdminMutationCheckInput): { ok: true } | { ok: false; error: string } {
  const ownerEmail = input.ownerEmail ?? DEFAULT_SAAS_OWNER_EMAIL;
  const targetIsOwner = isOwnerEmail(input.target.email, ownerEmail) || input.target.role === 'owner';
  const actorIsOwner = isOwnerEmail(input.actor.email, ownerEmail) || input.actor.role === 'owner';
  const isSelf = input.actor.id === input.target.id;

  if (targetIsOwner) {
    if (input.deleteAccount) {
      return { ok: false, error: 'A conta Owner do SaaS não pode ser excluída.' };
    }
    if (input.nextStatus === 'suspended') {
      return { ok: false, error: 'A conta Owner do SaaS não pode ser suspensa.' };
    }
    if (input.nextRole && input.nextRole !== 'owner') {
      return { ok: false, error: 'O papel da conta Owner não pode ser alterado.' };
    }
  }

  if (isSelf) {
    if (input.deleteAccount) {
      return { ok: false, error: 'Use a tela de configurações da sua conta para excluir seu próprio acesso.' };
    }
    if (input.nextStatus === 'suspended') {
      return { ok: false, error: 'Você não pode suspender a própria conta administrativa.' };
    }
    if (input.nextRole && input.nextRole !== input.actor.role) {
      return { ok: false, error: 'Você não pode alterar o próprio papel administrativo.' };
    }
  }

  if (input.nextRole === 'owner' && !targetIsOwner) {
    return { ok: false, error: 'Apenas o e-mail configurado como Owner do SaaS pode ter o papel de Owner.' };
  }

  if (!actorIsOwner) {
    if (input.target.role === 'admin' || input.target.role === 'owner') {
      return { ok: false, error: 'Somente o Owner do SaaS pode gerenciar contas administrativas.' };
    }
    if (input.nextRole && input.nextRole !== input.target.role) {
      return { ok: false, error: 'Somente o Owner do SaaS pode promover ou remover administradores.' };
    }
  }

  return { ok: true };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  const formatted = idx === 0 ? String(Math.round(val)) : val.toFixed(1).replace('.', ',');
  return `${formatted} ${units[idx]}`;
}
