import { Router } from 'express';
import type { ServerConfig } from '../config';
import { AuthStore, MIN_PASSWORD } from '../db/authStore';
import type { UserDatabases } from '../db/userDb';
import {
  isValidAccountStatus,
  isValidInquiryStatus,
  isValidPlanTier,
  isValidUserRole,
  validateAdminUserMutation,
  type AccountStatus,
  type PlanTier,
  type UserRole,
} from '../lib/adminRules';
import { isValidDsarStatus } from '../lib/lgpdRules';
import { buildTenantUrl, validateSubdomain } from '../lib/tenant';
import { asyncRoute, HttpError, requireAdmin } from '../middleware/auth';
import { settingsRepository } from '../shared';
import { isGoogleAuthConfigured } from './googleAuth';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function createAdminRouter(auth: AuthStore, userDbs: UserDatabases, config: ServerConfig): Router {
  const router = Router();

  // Todas as rotas administrativas exigem autenticação + papel Owner/Admin validado no servidor.
  router.use(requireAdmin);

  router.get(
    '/overview',
    asyncRoute(async (_req, res) => {
      auth.purgeExpired();
      const users = auth.listUsersForAdmin();
      const sessions = auth.listAllActiveSessions(200);
      const inquiries = auth.listClinicInquiries();
      const settings = auth.getPlatformSettings(config.allowRegistration);

      const perTenantMetrics = await Promise.all(
        users.map(async (u) => ({
          userId: u.id,
          metrics: await userDbs.getTenantMetrics(u.id),
        })),
      );

      let totalStorageBytes = 0;
      let totalPatients = 0;
      let totalConsultations = 0;
      let totalMealPlans = 0;
      let totalAppointments = 0;
      let totalCalculations = 0;

      for (const item of perTenantMetrics) {
        totalStorageBytes += item.metrics.dbSizeBytes;
        totalPatients += item.metrics.patients;
        totalConsultations += item.metrics.consultations;
        totalMealPlans += item.metrics.mealPlans;
        totalAppointments += item.metrics.appointments;
        totalCalculations += item.metrics.calculations;
      }

      const sevenDaysAgo = Date.now() - 7 * 86_400_000;
      const newLast7Days = users.filter((u) => new Date(u.created_at).getTime() >= sevenDaysAgo).length;

      const byPlan: Record<PlanTier, number> = { autonomo: 0, clinica: 0, enterprise: 0 };
      let activeTenants = 0;
      let suspendedTenants = 0;
      let googleUsers = 0;
      let localUsers = 0;

      for (const u of users) {
        byPlan[u.plan_tier] = (byPlan[u.plan_tier] ?? 0) + 1;
        if (u.status === 'suspended') suspendedTenants += 1;
        else activeTenants += 1;
        if (u.auth_provider === 'google') googleUsers += 1;
        else localUsers += 1;
      }

      const openInquiries = inquiries.filter((i) => i.status === 'novo' || i.status === 'em_contato').length;

      res.json({
        ownerEmail: config.ownerEmail,
        kpis: {
          totalTenants: users.length,
          activeTenants,
          suspendedTenants,
          newLast7Days,
          activeSessions: sessions.length,
          openInquiries,
          totalInquiries: inquiries.length,
          totalStorageBytes,
          totalPatients,
          totalConsultations,
          totalMealPlans,
          totalAppointments,
          totalCalculations,
        },
        breakdown: {
          byPlan,
          byProvider: { google: googleUsers, local: localUsers },
        },
        system: {
          appUrl: config.appUrl,
          baseDomain: config.baseDomain ?? null,
          googleAuthEnabled: isGoogleAuthConfigured(config),
          allowRegistration: settings.allowRegistration,
          defaultPlan: settings.defaultPlan,
          maintenanceNotice: settings.maintenanceNotice,
          nodeVersion: process.version,
          uptimeSeconds: Math.round(process.uptime()),
        },
        recentTenants: users.slice(0, 6).map((u) => {
          const m = perTenantMetrics.find((x) => x.userId === u.id)?.metrics;
          return {
            ...u,
            tenantUrl: buildTenantUrl(u.subdomain, config.baseDomain, config.appUrl),
            metrics: m ?? {
              dbSizeBytes: 0,
              patients: 0,
              consultations: 0,
              mealPlans: 0,
              appointments: 0,
              calculations: 0,
            },
          };
        }),
      });
    }),
  );

  router.get(
    '/tenants',
    asyncRoute(async (req, res) => {
      const search = typeof req.query['search'] === 'string' ? req.query['search'].trim().toLowerCase() : '';
      const statusFilter = typeof req.query['status'] === 'string' ? req.query['status'].trim().toLowerCase() : '';
      const planFilter = typeof req.query['plan'] === 'string' ? req.query['plan'].trim().toLowerCase() : '';

      const all = auth.listUsersForAdmin();
      const filtered = all.filter((u) => {
        if (statusFilter && statusFilter !== 'all' && u.status !== statusFilter) return false;
        if (planFilter && planFilter !== 'all' && u.plan_tier !== planFilter) return false;
        if (search) {
          const hay = `${u.name} ${u.email} ${u.subdomain} ${u.clinic_name ?? ''}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      });

      const tenants = await Promise.all(
        filtered.map(async (u) => ({
          ...u,
          tenantUrl: buildTenantUrl(u.subdomain, config.baseDomain, config.appUrl),
          metrics: await userDbs.getTenantMetrics(u.id),
        })),
      );

      res.json({ tenants, total: all.length });
    }),
  );

  router.post(
    '/tenants',
    asyncRoute(async (req, res) => {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const clinicName = typeof req.body?.clinicName === 'string' ? req.body.clinicName.trim() : '';
      const rawSubdomain = typeof req.body?.subdomain === 'string' ? req.body.subdomain.trim().toLowerCase() : '';
      const rawPlan = req.body?.planTier;

      if (name.length < 2) throw new HttpError(400, 'Informe o nome do profissional (mínimo 2 caracteres).');
      if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Informe um e-mail válido.');
      if (password.length < MIN_PASSWORD) {
        throw new HttpError(400, `A senha inicial precisa ter pelo menos ${MIN_PASSWORD} caracteres.`);
      }
      if (auth.findByEmail(email)) {
        throw new HttpError(409, 'Já existe um consultório cadastrado com este e-mail.');
      }

      let subdomain: string | undefined;
      if (rawSubdomain) {
        const check = validateSubdomain(rawSubdomain);
        if (!check.ok) throw new HttpError(400, check.error);
        if (!auth.isSubdomainAvailable(check.slug)) {
          throw new HttpError(409, 'Este subdomínio já está em uso.');
        }
        subdomain = check.slug;
      }

      const planTier: PlanTier = isValidPlanTier(rawPlan) ? rawPlan : 'autonomo';
      const user = await auth.createUser(name, email, password, {
        subdomain,
        clinicName: clinicName || null,
        planTier,
      });

      await userDbs.run(user.id, async (db) => {
        const settings = settingsRepository(db);
        const current = await settings.all();
        await settings.set('profile', { ...current.profile, name: user.name });
        await settings.set('onboarding_done', true);
      });

      auth.recordAuditLog({
        actorUserId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'tenant_created',
        targetUserId: user.id,
        targetEmail: user.email,
        summary: `Provisionou consultório ${user.subdomain} (${planTier}) para ${user.email}`,
      });

      res.status(201).json({
        tenant: {
          ...user,
          admin_notes: null,
          active_sessions: 0,
          last_seen_at: null,
          tenantUrl: buildTenantUrl(user.subdomain, config.baseDomain, config.appUrl),
          metrics: await userDbs.getTenantMetrics(user.id),
        },
      });
    }),
  );

  router.patch(
    '/tenants/:id',
    asyncRoute(async (req, res) => {
      const targetId = String(req.params.id);
      const target = auth.getUser(targetId);
      if (!target) throw new HttpError(404, 'Consultório não encontrado.');

      let nextRole: UserRole | undefined;
      if (req.body?.role !== undefined) {
        if (!isValidUserRole(req.body.role)) throw new HttpError(400, 'Papel administrativo inválido.');
        nextRole = req.body.role;
      }

      let nextStatus: AccountStatus | undefined;
      if (req.body?.status !== undefined) {
        if (!isValidAccountStatus(req.body.status)) throw new HttpError(400, 'Status de conta inválido.');
        nextStatus = req.body.status;
      }

      let nextPlan: PlanTier | undefined;
      if (req.body?.plan_tier !== undefined) {
        if (!isValidPlanTier(req.body.plan_tier)) throw new HttpError(400, 'Plano inválido.');
        nextPlan = req.body.plan_tier;
      }

      const clinicName =
        req.body?.clinic_name !== undefined
          ? typeof req.body.clinic_name === 'string'
            ? req.body.clinic_name
            : null
          : undefined;
      const adminNotes =
        req.body?.admin_notes !== undefined
          ? typeof req.body.admin_notes === 'string'
            ? req.body.admin_notes
            : null
          : undefined;

      const guard = validateAdminUserMutation({
        actor: req.user!,
        target,
        ownerEmail: config.ownerEmail,
        nextRole,
        nextStatus,
      });
      if (!guard.ok) throw new HttpError(403, guard.error);

      const updated = auth.updateUserAdmin(targetId, {
        role: nextRole,
        status: nextStatus,
        plan_tier: nextPlan,
        clinic_name: clinicName,
        admin_notes: adminNotes,
      });
      if (!updated) throw new HttpError(404, 'Consultório não encontrado.');

      const changes: string[] = [];
      if (nextPlan && nextPlan !== target.plan_tier) changes.push(`plano ${target.plan_tier} → ${nextPlan}`);
      if (nextStatus && nextStatus !== target.status) changes.push(`status ${target.status} → ${nextStatus}`);
      if (nextRole && nextRole !== target.role) changes.push(`papel ${target.role} → ${nextRole}`);
      if (clinicName !== undefined && clinicName !== target.clinic_name) changes.push('nome da clínica atualizado');
      if (adminNotes !== undefined) changes.push('observações internas atualizadas');

      auth.recordAuditLog({
        actorUserId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'tenant_updated',
        targetUserId: target.id,
        targetEmail: target.email,
        summary: changes.length > 0 ? `Atualizou ${target.email}: ${changes.join(', ')}` : `Salvou dados de ${target.email}`,
      });

      res.json({
        tenant: {
          ...updated,
          tenantUrl: buildTenantUrl(updated.subdomain, config.baseDomain, config.appUrl),
          metrics: await userDbs.getTenantMetrics(updated.id),
        },
      });
    }),
  );

  router.post(
    '/tenants/:id/revoke-sessions',
    asyncRoute(async (req, res) => {
      const targetId = String(req.params.id);
      const target = auth.getUser(targetId);
      if (!target) throw new HttpError(404, 'Consultório não encontrado.');

      const revoked = auth.revokeAllUserSessions(targetId);
      auth.recordAuditLog({
        actorUserId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'sessions_revoked',
        targetUserId: target.id,
        targetEmail: target.email,
        summary: `Encerrou ${revoked} sessão(ões) ativa(s) de ${target.email}`,
      });

      res.json({ ok: true, revoked });
    }),
  );

  router.delete(
    '/tenants/:id',
    asyncRoute(async (req, res) => {
      const targetId = String(req.params.id);
      const target = auth.getUser(targetId);
      if (!target) throw new HttpError(404, 'Consultório não encontrado.');

      const guard = validateAdminUserMutation({
        actor: req.user!,
        target,
        ownerEmail: config.ownerEmail,
        deleteAccount: true,
      });
      if (!guard.ok) throw new HttpError(403, guard.error);

      auth.deleteUser(targetId);
      await userDbs.destroy(targetId);

      auth.recordAuditLog({
        actorUserId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'tenant_deleted',
        targetUserId: target.id,
        targetEmail: target.email,
        summary: `Excluiu permanentemente o consultório ${target.subdomain} (${target.email}) e seu SQLite`,
      });

      res.json({ ok: true });
    }),
  );

  router.get('/sessions', (_req, res) => {
    auth.purgeExpired();
    res.json({ sessions: auth.listAllActiveSessions(150) });
  });

  router.delete('/sessions/:id', (req, res) => {
    const sessionId = String(req.params.id);
    const existing = auth.getSessionById(sessionId);
    if (!existing) {
      res.status(404).json({ error: 'Sessão não encontrada.' });
      return;
    }
    const targetUser = auth.getUser(existing.user_id);
    auth.deleteSession(sessionId);
    auth.recordAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'session_revoked',
      targetUserId: existing.user_id,
      targetEmail: targetUser?.email ?? null,
      summary: `Revogou sessão ${sessionId.slice(0, 8)} de ${targetUser?.email ?? existing.user_id}`,
    });
    res.json({ ok: true });
  });

  router.get('/inquiries', (_req, res) => {
    res.json({ inquiries: auth.listClinicInquiries() });
  });

  router.patch('/inquiries/:id', (req, res) => {
    const id = String(req.params.id);
    const rawStatus = req.body?.status;
    if (rawStatus !== undefined && !isValidInquiryStatus(rawStatus)) {
      res.status(400).json({ error: 'Status de lead inválido.' });
      return;
    }
    const notes =
      req.body?.notes !== undefined
        ? typeof req.body.notes === 'string'
          ? req.body.notes
          : null
        : undefined;

    const updated = auth.updateClinicInquiry(id, {
      status: rawStatus,
      notes,
    });
    if (!updated) {
      res.status(404).json({ error: 'Solicitação comercial não encontrada.' });
      return;
    }

    auth.recordAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'inquiry_updated',
      targetEmail: updated.contact_email,
      summary: `Atualizou lead "${updated.clinic_name}" para ${updated.status}`,
    });
    res.json({ inquiry: updated });
  });

  router.get('/settings', (_req, res) => {
    res.json({
      settings: auth.getPlatformSettings(config.allowRegistration),
      ownerEmail: config.ownerEmail,
    });
  });

  router.patch('/settings', (req, res) => {
    const patch: { allowRegistration?: boolean; defaultPlan?: PlanTier; maintenanceNotice?: string } = {};

    if (req.body?.allowRegistration !== undefined) {
      if (typeof req.body.allowRegistration !== 'boolean') {
        res.status(400).json({ error: 'Valor inválido para permissão de cadastros.' });
        return;
      }
      patch.allowRegistration = req.body.allowRegistration;
    }

    if (req.body?.defaultPlan !== undefined) {
      if (!isValidPlanTier(req.body.defaultPlan)) {
        res.status(400).json({ error: 'Plano padrão inválido.' });
        return;
      }
      patch.defaultPlan = req.body.defaultPlan;
    }

    if (req.body?.maintenanceNotice !== undefined) {
      if (typeof req.body.maintenanceNotice !== 'string') {
        res.status(400).json({ error: 'Aviso de manutenção inválido.' });
        return;
      }
      patch.maintenanceNotice = req.body.maintenanceNotice;
    }

    const updated = auth.updatePlatformSettings(patch, config.allowRegistration);
    auth.recordAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'platform_settings_updated',
      summary: `Configurações globais atualizadas (cadastros: ${updated.allowRegistration ? 'abertos' : 'fechados'}, plano padrão: ${updated.defaultPlan})`,
    });

    res.json({ settings: updated });
  });

  router.get('/audit', (_req, res) => {
    res.json({ logs: auth.listAuditLogs(120) });
  });

  // ── LGPD Governança SaaS (DPO, DSAR e Conformidade Agregada) ─────────────

  router.get('/lgpd/overview', (_req, res) => {
    const settings = auth.getLgpdSettings();
    const requests = auth.listPrivacyRequests(200);
    const users = auth.listUsersForAdmin();

    const acceptedCurrent = users.filter(
      (u) => u.privacy_policy_version === settings.privacyPolicyVersion && u.terms_version === settings.termsVersion,
    ).length;
    const openRequests = requests.filter((r) => r.status === 'aberto' || r.status === 'em_analise').length;
    const now = Date.now();
    const overdueRequests = requests.filter(
      (r) => (r.status === 'aberto' || r.status === 'em_analise') && new Date(r.due_at).getTime() < now,
    ).length;

    res.json({
      settings,
      metrics: {
        totalTenants: users.length,
        acceptedCurrent,
        pendingAcceptance: Math.max(0, users.length - acceptedCurrent),
        totalRequests: requests.length,
        openRequests,
        overdueRequests,
      },
      requests,
    });
  });

  router.patch('/lgpd/settings', (req, res) => {
    const dpoName = typeof req.body?.dpoName === 'string' ? req.body.dpoName.trim() : undefined;
    const dpoEmail = typeof req.body?.dpoEmail === 'string' ? req.body.dpoEmail.trim().toLowerCase() : undefined;
    const privacyPolicyVersion =
      typeof req.body?.privacyPolicyVersion === 'string' ? req.body.privacyPolicyVersion.trim() : undefined;
    const termsVersion = typeof req.body?.termsVersion === 'string' ? req.body.termsVersion.trim() : undefined;
    const retentionYears = req.body?.retentionYears !== undefined ? Number(req.body.retentionYears) : undefined;

    if (dpoEmail !== undefined && !EMAIL_RE.test(dpoEmail)) {
      res.status(400).json({ error: 'Informe um e-mail válido para o Encarregado (DPO).' });
      return;
    }
    if (retentionYears !== undefined && (!Number.isFinite(retentionYears) || retentionYears < 1 || retentionYears > 50)) {
      res.status(400).json({ error: 'O prazo de retenção deve estar entre 1 e 50 anos.' });
      return;
    }

    const updated = auth.updateLgpdSettings({
      dpoName,
      dpoEmail,
      privacyPolicyVersion,
      termsVersion,
      retentionYears,
    });

    auth.recordAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'lgpd_settings_updated',
      summary: `Atualizou parâmetros LGPD (DPO: ${updated.dpoEmail}, Política: ${updated.privacyPolicyVersion}, Retenção: ${updated.retentionYears} anos)`,
    });

    res.json({ settings: updated });
  });

  router.patch('/lgpd/requests/:id', (req, res) => {
    const id = String(req.params.id);
    const rawStatus = req.body?.status;
    if (rawStatus !== undefined && !isValidDsarStatus(rawStatus)) {
      res.status(400).json({ error: 'Status de solicitação LGPD inválido.' });
      return;
    }
    const responseNote =
      req.body?.responseNote !== undefined
        ? typeof req.body.responseNote === 'string'
          ? req.body.responseNote
          : null
        : undefined;

    const updated = auth.updatePrivacyRequest(id, {
      status: rawStatus,
      responseNote,
    });
    if (!updated) {
      res.status(404).json({ error: 'Solicitação LGPD não encontrada.' });
      return;
    }

    auth.recordAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'lgpd_dsar_updated',
      targetEmail: updated.requester_email,
      summary: `Atualizou protocolo ${updated.protocol_code} (${updated.request_type}) para "${updated.status}"`,
    });

    res.json({ request: updated });
  });

  return router;
}
