import { describe, expect, it } from 'vitest';
import {
  canAccessAdmin,
  DEFAULT_SAAS_OWNER_EMAIL,
  formatBytes,
  isOwnerEmail,
  resolveEffectiveRole,
  validateAdminUserMutation,
} from './adminRules';

describe('adminRules RBAC and formatting', () => {
  it('reconhece felipelima85@gmail.com ignorando maiúsculas e espaços', () => {
    expect(isOwnerEmail('felipelima85@gmail.com')).toBe(true);
    expect(isOwnerEmail('  FelipeLima85@GMAIL.COM ')).toBe(true);
    expect(isOwnerEmail('outro@clinica.com.br')).toBe(false);
    expect(DEFAULT_SAAS_OWNER_EMAIL).toBe('felipelima85@gmail.com');
  });

  it('sempre eleva o Owner e mantém member como padrão', () => {
    expect(resolveEffectiveRole('Felipelima85@gmail.com', 'member')).toBe('owner');
    expect(resolveEffectiveRole('admin@clinica.com.br', 'admin')).toBe('admin');
    expect(resolveEffectiveRole('nutri@clinica.com.br', 'owner')).toBe('member');
    expect(resolveEffectiveRole('nutri@clinica.com.br', null)).toBe('member');
  });

  it('bloqueia contas suspensas e usuários comuns', () => {
    expect(canAccessAdmin('owner', 'active')).toBe(true);
    expect(canAccessAdmin('admin', 'active')).toBe(true);
    expect(canAccessAdmin('member', 'active')).toBe(false);
    expect(canAccessAdmin('admin', 'suspended')).toBe(false);
  });

  it('protege Owner e impede auto-suspensão ou auto-exclusão', () => {
    const owner = { id: 'u-owner', email: 'felipelima85@gmail.com', role: 'owner' as const };
    const admin = { id: 'u-admin', email: 'gestor@clinica.com.br', role: 'admin' as const };
    const member = { id: 'u-member', email: 'dra@clinica.com.br', role: 'member' as const };

    expect(
      validateAdminUserMutation({ actor: owner, target: owner, nextStatus: 'suspended' }).ok,
    ).toBe(false);
    expect(
      validateAdminUserMutation({ actor: admin, target: owner, deleteAccount: true }).ok,
    ).toBe(false);
    expect(
      validateAdminUserMutation({ actor: admin, target: member, nextRole: 'admin' }).ok,
    ).toBe(false);
    expect(
      validateAdminUserMutation({ actor: owner, target: member, nextRole: 'admin' }).ok,
    ).toBe(true);
    expect(
      validateAdminUserMutation({ actor: owner, target: member, nextRole: 'owner' }).ok,
    ).toBe(false);
    expect(
      validateAdminUserMutation({ actor: owner, target: member, nextStatus: 'suspended' }).ok,
    ).toBe(true);
  });

  it('formata tamanhos em português com precisão estável', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2,0 KB');
    expect(formatBytes(1_572_864)).toBe('1,5 MB');
  });
});
