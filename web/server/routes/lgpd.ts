import { Router } from 'express';
import type { ServerConfig } from '../config';
import type { AuthStore } from '../db/authStore';
import { tenantLgpdRepository } from '../db/lgpdStore';
import type { UserDatabases } from '../db/userDb';
import {
  CURRENT_PATIENT_TERM_VERSION,
  hashIpForAudit,
  isMinorBirthDate,
  isValidDsarRole,
  isValidDsarType,
  validatePatientConsentInput,
} from '../lib/lgpdRules';
import { asyncRoute, HttpError, rateLimit, requireAuth } from '../middleware/auth';
import { patientsRepository, settingsRepository } from '../shared';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function createLgpdRouter(auth: AuthStore, userDbs: UserDatabases, config: ServerConfig): Router {
  const router = Router();
  const dsarLimiter = rateLimit(15, 15 * 60_000);
  const ipSalt = `${config.ownerEmail}:${config.appUrl}`;

  // ── Rotas Públicas (Transparência, DPO e Canal DSAR — Art. 9º, 18 e 41) ──

  router.get('/lgpd/policy-info', (_req, res) => {
    const lgpd = auth.getLgpdSettings();
    res.json({
      ...lgpd,
      cookiePolicy: {
        usesTrackingCookies: false,
        usesAdvertisingCookies: false,
        items: [
          {
            name: 'opennutri_session',
            kind: 'Cookie HttpOnly (estritamente necessário)',
            purpose: 'Mantém a sessão autenticada do nutricionista com proteção contra acesso por scripts.',
            duration: `${config.sessionDays} dias ou até sair da conta`,
          },
          {
            name: 'oauth_state_nonce',
            kind: 'Cookie HttpOnly temporário (segurança)',
            purpose: 'Protege o login com Google OAuth 2.0 contra ataques CSRF durante o redirecionamento.',
            duration: '10 minutos',
          },
          {
            name: 'nutrivinculo_theme / nutrivinculo_cookie_notice_v1',
            kind: 'Armazenamento local (preferência visual)',
            purpose: 'Lembra o tema claro/escuro e o registro de leitura deste aviso de cookies.',
            duration: 'Persistente até limpeza pelo navegador',
          },
        ],
      },
    });
  });

  router.post(
    '/lgpd/requests',
    dsarLimiter,
    asyncRoute(async (req, res) => {
      const requesterName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const requesterEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const rawRole = req.body?.role ?? 'visitante';
      const rawType = req.body?.requestType;
      const details = typeof req.body?.details === 'string' ? req.body.details.trim() : '';

      if (requesterName.length < 2) {
        throw new HttpError(400, 'Informe seu nome completo para registrar a solicitação.');
      }
      if (!EMAIL_RE.test(requesterEmail)) {
        throw new HttpError(400, 'Informe um e-mail válido para retorno do Encarregado (DPO).');
      }
      if (!isValidDsarRole(rawRole)) {
        throw new HttpError(400, 'Perfil de titular inválido.');
      }
      if (!isValidDsarType(rawType)) {
        throw new HttpError(400, 'Selecione um tipo de direito LGPD válido (Art. 18).');
      }
      if (details.length < 10) {
        throw new HttpError(400, 'Descreva sua solicitação com pelo menos 10 caracteres.');
      }

      const created = auth.createPrivacyRequest({
        requesterName,
        requesterEmail,
        requesterRole: rawRole,
        requestType: rawType,
        details,
      });

      res.status(201).json({
        ok: true,
        protocolCode: created.protocol_code,
        dueAt: created.due_at,
        request: created,
      });
    }),
  );

  // ── Rotas Autenticadas do Consultório (Controlador) ──────────────────────

  router.post(
    '/lgpd/accept-terms',
    requireAuth,
    asyncRoute(async (req, res) => {
      const lgpd = auth.getLgpdSettings();
      const updated = auth.recordUserLegalAcceptance({
        userId: req.user!.id,
        privacyVersion: lgpd.privacyPolicyVersion,
        termsVersion: lgpd.termsVersion,
        ipHash: hashIpForAudit(req.ip, ipSalt),
        userAgent: req.get('user-agent') ?? null,
      });

      await userDbs.run(req.user!.id, async (db) => {
        await settingsRepository(db).set('privacy_accepted_version', lgpd.privacyPolicyVersion);
        await tenantLgpdRepository(db).recordAccessLog({
          action: 'legal_terms_accepted',
          entityType: 'account',
          entityId: req.user!.id,
          summary: `Aceite registrado da Política de Privacidade (${lgpd.privacyPolicyVersion}) e DPA (${lgpd.termsVersion}).`,
        });
      });

      res.json({ ok: true, user: updated });
    }),
  );

  router.get(
    '/lgpd/overview',
    requireAuth,
    asyncRoute(async (req, res) => {
      const lgpdSettings = auth.getLgpdSettings();
      const consentLogs = auth.listUserConsentLogs(req.user!.id, 30);

      const tenantData = await userDbs.run(req.user!.id, async (db) => {
        const lgpdRepo = tenantLgpdRepository(db);
        const settings = await settingsRepository(db).all();
        const [ropa, recentLogs] = await Promise.all([
          lgpdRepo.getRopaSummary(),
          lgpdRepo.listAccessLogs({ limit: 40 }),
        ]);
        return {
          ropa,
          recentLogs,
          lastBackupAt: settings.last_backup_at,
          privacyAcceptedVersion: settings.privacy_accepted_version,
        };
      });

      const acceptedLatest =
        req.user!.privacy_policy_version === lgpdSettings.privacyPolicyVersion &&
        req.user!.terms_version === lgpdSettings.termsVersion;

      res.json({
        policy: lgpdSettings,
        account: {
          privacy_policy_version: req.user!.privacy_policy_version,
          privacy_accepted_at: req.user!.privacy_accepted_at,
          terms_version: req.user!.terms_version,
          terms_accepted_at: req.user!.terms_accepted_at,
          acceptedLatest,
        },
        consentLogs,
        ...tenantData,
      });
    }),
  );

  router.get(
    '/lgpd/my-data',
    requireAuth,
    asyncRoute(async (req, res) => {
      const lgpdSettings = auth.getLgpdSettings();
      const consentLogs = auth.listUserConsentLogs(req.user!.id, 100);
      const sessions = auth.listSessions(req.user!.id, req.sessionId!);

      const clinicSummary = await userDbs.run(req.user!.id, async (db) => {
        const lgpdRepo = tenantLgpdRepository(db);
        const settings = await settingsRepository(db).all();
        const ropa = await lgpdRepo.getRopaSummary();
        await lgpdRepo.recordAccessLog({
          action: 'account_data_exported',
          entityType: 'account',
          entityId: req.user!.id,
          summary: 'Exportou relatório de dados cadastrais e ROPA da conta profissional (Art. 18, II e V).',
        });
        return {
          profile: settings.profile,
          theme: settings.theme,
          last_backup_at: settings.last_backup_at,
          ropa,
        };
      });

      res.json({
        format: 'nutrivinculo-lgpd-account-report-v1',
        legal_reference: 'Lei nº 13.709/2018 (LGPD) — Art. 18 (Direitos do Titular) e Art. 37 (ROPA)',
        exported_at: new Date().toISOString(),
        dpo: {
          name: lgpdSettings.dpoName,
          email: lgpdSettings.dpoEmail,
        },
        account: {
          id: req.user!.id,
          name: req.user!.name,
          email: req.user!.email,
          subdomain: req.user!.subdomain,
          clinic_name: req.user!.clinic_name,
          auth_provider: req.user!.auth_provider,
          plan_tier: req.user!.plan_tier,
          privacy_policy_version: req.user!.privacy_policy_version,
          privacy_accepted_at: req.user!.privacy_accepted_at,
          terms_version: req.user!.terms_version,
          terms_accepted_at: req.user!.terms_accepted_at,
          created_at: req.user!.created_at,
        },
        consent_logs: consentLogs,
        active_sessions: sessions,
        clinic_ropa: clinicSummary,
      });
    }),
  );

  router.get(
    '/lgpd/audit-logs',
    requireAuth,
    asyncRoute(async (req, res) => {
      const patientId = typeof req.query['patientId'] === 'string' ? req.query['patientId'].trim() : '';
      const limit = Math.min(Number(req.query['limit'] ?? 50) || 50, 200);
      const logs = await userDbs.run(req.user!.id, (db) =>
        tenantLgpdRepository(db).listAccessLogs({ entityId: patientId || undefined, limit }),
      );
      res.json({ logs });
    }),
  );

  // ── Direitos LGPD por Paciente (Consentimento, Art. 14, Portabilidade e Anonimização) ──

  router.get(
    '/patients/:id/lgpd/consent',
    requireAuth,
    asyncRoute(async (req, res) => {
      const patientId = String(req.params.id);
      const payload = await userDbs.run(req.user!.id, async (db) => {
        const patient = await patientsRepository(db).get(patientId);
        if (!patient) return null;
        const lgpdRepo = tenantLgpdRepository(db);
        const [consent, logs] = await Promise.all([
          lgpdRepo.getPatientConsent(patientId),
          lgpdRepo.listAccessLogs({ entityId: patientId, limit: 25 }),
        ]);
        return {
          consent,
          isMinor: isMinorBirthDate(patient.birth_date),
          termVersion: CURRENT_PATIENT_TERM_VERSION,
          logs,
        };
      });
      if (!payload) throw new HttpError(404, 'Paciente não encontrado.');
      res.json(payload);
    }),
  );

  router.put(
    '/patients/:id/lgpd/consent',
    requireAuth,
    asyncRoute(async (req, res) => {
      const patientId = String(req.params.id);
      const result = await userDbs.run(req.user!.id, async (db) => {
        const patient = await patientsRepository(db).get(patientId);
        if (!patient) return null;

        const isMinor = isMinorBirthDate(patient.birth_date);
        const guardianName = typeof req.body?.guardian_name === 'string' ? req.body.guardian_name.trim() : null;
        const guardianCpf = typeof req.body?.guardian_cpf === 'string' ? req.body.guardian_cpf.trim() : null;
        const purpose = typeof req.body?.purpose === 'string' ? req.body.purpose.trim() : null;
        const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : null;

        const validation = validatePatientConsentInput({
          legalBasis: req.body?.legal_basis,
          status: req.body?.status,
          isMinor,
          guardianName,
        });
        if (!validation.ok) {
          throw new HttpError(400, validation.error);
        }

        const lgpdRepo = tenantLgpdRepository(db);
        const consent = await lgpdRepo.upsertPatientConsent({
          patientId,
          legalBasis: validation.legalBasis,
          status: validation.status,
          isMinor,
          guardianName,
          guardianCpf,
          purpose,
          notes,
        });

        await lgpdRepo.recordAccessLog({
          action: validation.status === 'revogado' ? 'consent_revoked' : 'consent_recorded',
          entityType: 'consent',
          entityId: patientId,
          summary: `Base legal atualizada (${validation.legalBasis}) com status "${validation.status}"${isMinor ? ' (menor — Art. 14)' : ''}.`,
        });

        return { consent, isMinor };
      });

      if (!result) throw new HttpError(404, 'Paciente não encontrado.');
      res.json(result);
    }),
  );

  router.post(
    '/patients/:id/lgpd/reveal-cpf',
    requireAuth,
    asyncRoute(async (req, res) => {
      const patientId = String(req.params.id);
      const found = await userDbs.run(req.user!.id, async (db) => {
        const patient = await patientsRepository(db).get(patientId);
        if (!patient) return false;
        await tenantLgpdRepository(db).recordAccessLog({
          action: 'cpf_revealed',
          entityType: 'patient',
          entityId: patientId,
          summary: 'Visualizou CPF completo na ficha cadastral (acesso auditado).',
        });
        return true;
      });
      if (!found) throw new HttpError(404, 'Paciente não encontrado.');
      res.json({ ok: true });
    }),
  );

  router.get(
    '/patients/:id/lgpd/export',
    requireAuth,
    asyncRoute(async (req, res) => {
      const patientId = String(req.params.id);
      const dossier = await userDbs.run(req.user!.id, (db) =>
        tenantLgpdRepository(db).exportPatientPortability(patientId),
      );
      if (!dossier) throw new HttpError(404, 'Paciente não encontrado.');
      res.json({ dossier });
    }),
  );

  router.post(
    '/patients/:id/lgpd/anonymize',
    requireAuth,
    asyncRoute(async (req, res) => {
      const patientId = String(req.params.id);
      const confirm = req.body?.confirm === true;
      if (!confirm) {
        throw new HttpError(400, 'Confirme explicitamente que deseja anonimizar os dados pessoais deste paciente.');
      }

      const outcome = await userDbs.run(req.user!.id, async (db) => {
        const patient = await patientsRepository(db).get(patientId);
        if (!patient) return null;
        return tenantLgpdRepository(db).anonymizePatient(patientId);
      });
      if (!outcome) throw new HttpError(404, 'Paciente não encontrado.');
      res.json({ ok: true, ...outcome });
    }),
  );

  return router;
}
