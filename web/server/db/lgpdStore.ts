import crypto from 'node:crypto';
import type { SqlDatabase } from '../shared';
import {
  CURRENT_PATIENT_TERM_VERSION,
  isMinorBirthDate,
  isValidConsentStatus,
  isValidLegalBasis,
  type ConsentStatus,
  type LegalBasis,
} from '../lib/lgpdRules';

export interface PatientConsentRecord {
  id: string;
  patient_id: string;
  legal_basis: LegalBasis;
  status: ConsentStatus;
  is_minor: boolean;
  guardian_name: string | null;
  guardian_cpf: string | null;
  purpose: string | null;
  term_version: string;
  granted_at: string | null;
  revoked_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface ClinicalAuditLogRecord {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  summary: string;
  created_at: string;
}

const LGPD_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS patient_consents (
  id TEXT PRIMARY KEY NOT NULL,
  patient_id TEXT NOT NULL UNIQUE REFERENCES patients(id) ON DELETE CASCADE,
  legal_basis TEXT NOT NULL DEFAULT 'tutela_saude',
  status TEXT NOT NULL DEFAULT 'pendente',
  is_minor INTEGER NOT NULL DEFAULT 0,
  guardian_name TEXT,
  guardian_cpf TEXT,
  purpose TEXT,
  term_version TEXT NOT NULL DEFAULT '${CURRENT_PATIENT_TERM_VERSION}',
  granted_at TEXT,
  revoked_at TEXT,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_patient_consents_patient ON patient_consents (patient_id);

CREATE TABLE IF NOT EXISTS lgpd_access_logs (
  id TEXT PRIMARY KEY NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  summary TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_lgpd_access_logs_created ON lgpd_access_logs (created_at DESC);
`;

/** Garante tabelas de governança LGPD dentro do SQLite isolado do consultório sem alterar SCHEMA_VERSION mobile. */
export async function ensureTenantLgpdTables(db: SqlDatabase): Promise<void> {
  await db.execAsync(LGPD_SCHEMA_SQL);
}

interface RawConsentRow {
  id: string;
  patient_id: string;
  legal_basis: string;
  status: string;
  is_minor: number;
  guardian_name: string | null;
  guardian_cpf: string | null;
  purpose: string | null;
  term_version: string;
  granted_at: string | null;
  revoked_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

function mapConsent(row: RawConsentRow): PatientConsentRecord {
  return {
    id: row.id,
    patient_id: row.patient_id,
    legal_basis: isValidLegalBasis(row.legal_basis) ? row.legal_basis : 'tutela_saude',
    status: isValidConsentStatus(row.status) ? row.status : 'pendente',
    is_minor: Boolean(row.is_minor),
    guardian_name: row.guardian_name,
    guardian_cpf: row.guardian_cpf,
    purpose: row.purpose,
    term_version: row.term_version || CURRENT_PATIENT_TERM_VERSION,
    granted_at: row.granted_at,
    revoked_at: row.revoked_at,
    notes: row.notes,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/** Repositório LGPD por consultório (consentimentos de pacientes, ROPA, anonimização e trilha de auditoria). */
export function tenantLgpdRepository(db: SqlDatabase) {
  return {
    async getPatientConsent(patientId: string): Promise<PatientConsentRecord | null> {
      const row = await db.getFirstAsync<RawConsentRow>(
        'SELECT * FROM patient_consents WHERE patient_id = ?',
        [patientId],
      );
      return row ? mapConsent(row) : null;
    },

    async upsertPatientConsent(input: {
      patientId: string;
      legalBasis: LegalBasis;
      status: ConsentStatus;
      isMinor: boolean;
      guardianName?: string | null;
      guardianCpf?: string | null;
      purpose?: string | null;
      termVersion?: string;
      notes?: string | null;
    }): Promise<PatientConsentRecord> {
      const existing = await this.getPatientConsent(input.patientId);
      const now = new Date().toISOString();
      const termVersion = input.termVersion?.trim() || CURRENT_PATIENT_TERM_VERSION;
      const guardianName = input.guardianName?.trim() ? input.guardianName.trim().slice(0, 120) : null;
      const guardianCpf = input.guardianCpf?.trim() ? input.guardianCpf.trim().slice(0, 20) : null;
      const purpose = input.purpose?.trim()
        ? input.purpose.trim().slice(0, 400)
        : 'Avaliação nutricional, elaboração de plano alimentar e acompanhamento clínico.';
      const notes = input.notes?.trim() ? input.notes.trim().slice(0, 500) : null;

      let grantedAt = existing?.granted_at ?? null;
      let revokedAt = existing?.revoked_at ?? null;
      if (input.status === 'ativo') {
        grantedAt = existing?.status === 'ativo' && existing.granted_at ? existing.granted_at : now;
        revokedAt = null;
      } else if (input.status === 'revogado') {
        revokedAt = now;
      }

      if (existing) {
        await db.runAsync(
          `UPDATE patient_consents
           SET legal_basis = ?, status = ?, is_minor = ?, guardian_name = ?, guardian_cpf = ?,
               purpose = ?, term_version = ?, granted_at = ?, revoked_at = ?, notes = ?, updated_at = ?
           WHERE patient_id = ?`,
          [
            input.legalBasis,
            input.status,
            input.isMinor ? 1 : 0,
            guardianName,
            guardianCpf,
            purpose,
            termVersion,
            grantedAt,
            revokedAt,
            notes,
            now,
            input.patientId,
          ],
        );
      } else {
        const id = crypto.randomBytes(12).toString('hex');
        await db.runAsync(
          `INSERT INTO patient_consents
           (id, patient_id, legal_basis, status, is_minor, guardian_name, guardian_cpf, purpose, term_version, granted_at, revoked_at, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            input.patientId,
            input.legalBasis,
            input.status,
            input.isMinor ? 1 : 0,
            guardianName,
            guardianCpf,
            purpose,
            termVersion,
            grantedAt,
            revokedAt,
            notes,
            now,
            now,
          ],
        );
      }

      return (await this.getPatientConsent(input.patientId))!;
    },

    async recordAccessLog(entry: {
      action: string;
      entityType: string;
      entityId?: string | null;
      summary: string;
    }): Promise<void> {
      const id = crypto.randomBytes(12).toString('hex');
      const now = new Date().toISOString();
      await db.runAsync(
        `INSERT INTO lgpd_access_logs (id, action, entity_type, entity_id, summary, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          id,
          entry.action.trim().slice(0, 60),
          entry.entityType.trim().slice(0, 40),
          entry.entityId ?? null,
          entry.summary.trim().slice(0, 260),
          now,
        ],
      );
      // Política de retenção de logs de auditoria clínica: mantém os 500 eventos mais recentes.
      await db.runAsync(
        `DELETE FROM lgpd_access_logs
         WHERE id NOT IN (SELECT id FROM lgpd_access_logs ORDER BY created_at DESC LIMIT 500)`,
      );
    },

    async listAccessLogs(options?: { entityId?: string; limit?: number }): Promise<ClinicalAuditLogRecord[]> {
      const limit = Math.max(1, Math.min(options?.limit ?? 50, 200));
      if (options?.entityId) {
        return db.getAllAsync<ClinicalAuditLogRecord>(
          'SELECT * FROM lgpd_access_logs WHERE entity_id = ? ORDER BY created_at DESC LIMIT ?',
          [options.entityId, limit],
        );
      }
      return db.getAllAsync<ClinicalAuditLogRecord>(
        'SELECT * FROM lgpd_access_logs ORDER BY created_at DESC LIMIT ?',
        [limit],
      );
    },

    /**
     * Anonimiza de forma irreversível os dados pessoais identificáveis de um paciente (Art. 12 e Art. 18, IV),
     * preservando dados antropométricos desidentificados para histórico/estatística clínica.
     */
    async anonymizePatient(patientId: string): Promise<{ anonymizedName: string; deletedAttachments: number }> {
      const shortCode = crypto.randomBytes(3).toString('hex').toUpperCase();
      const anonymizedName = `Paciente Anonimizado #${shortCode}`;
      const now = new Date().toISOString();

      const attRow = await db.getFirstAsync<{ n: number }>(
        'SELECT COUNT(*) AS n FROM attachments WHERE patient_id = ?',
        [patientId],
      );
      const deletedAttachments = Number(attRow?.n ?? 0);

      await db.execAsync('BEGIN;');
      try {
        await db.runAsync(
          `UPDATE patients
           SET name = ?, phone = NULL, email = NULL, cpf = NULL,
               notes = ?, updated_at = ?
           WHERE id = ?`,
          [anonymizedName, `Registro anonimizado conforme Art. 12 e Art. 18, IV da LGPD em ${now.slice(0, 10)}.`, now, patientId],
        );
        // Remove anexos que frequentemente carregam nome/CPF em laudos e fotos.
        await db.runAsync('DELETE FROM attachments WHERE patient_id = ?', [patientId]);
        // Remove dados identificáveis de responsável legal se houver consentimento registrado.
        await db.runAsync(
          `UPDATE patient_consents
           SET status = 'revogado', guardian_name = NULL, guardian_cpf = NULL,
               notes = 'Titular anonimizado irreversivelmente.', revoked_at = ?, updated_at = ?
           WHERE patient_id = ?`,
          [now, now, patientId],
        );
        await db.execAsync('COMMIT;');
      } catch (err) {
        await db.execAsync('ROLLBACK;').catch(() => undefined);
        throw err;
      }

      await this.recordAccessLog({
        action: 'patient_anonymized',
        entityType: 'patient',
        entityId: patientId,
        summary: `Dados pessoais anonimizados irreversivelmente (${anonymizedName}; ${deletedAttachments} anexo(s) removido(s)).`,
      });

      return { anonymizedName, deletedAttachments };
    },

    /** Exporta dossiê estruturado de portabilidade para um titular específico (Art. 18, II e V). */
    async exportPatientPortability(patientId: string) {
      const patient = await db.getFirstAsync<Record<string, unknown>>(
        'SELECT * FROM patients WHERE id = ?',
        [patientId],
      );
      if (!patient) return null;

      const [consultations, calculations, mealPlans, attachments, appointments, tasks, consent] =
        await Promise.all([
          db.getAllAsync<Record<string, unknown>>(
            'SELECT * FROM consultations WHERE patient_id = ? ORDER BY occurred_at DESC',
            [patientId],
          ),
          db.getAllAsync<Record<string, unknown>>(
            'SELECT * FROM calculations WHERE patient_id = ? ORDER BY created_at DESC',
            [patientId],
          ),
          db.getAllAsync<Record<string, unknown>>(
            'SELECT * FROM meal_plans WHERE patient_id = ? ORDER BY updated_at DESC',
            [patientId],
          ),
          db.getAllAsync<Record<string, unknown>>(
            'SELECT id, name, mime_type, size_bytes, created_at FROM attachments WHERE patient_id = ? ORDER BY created_at DESC',
            [patientId],
          ),
          db.getAllAsync<Record<string, unknown>>(
            'SELECT id, title, starts_at, duration_minutes, location, status, notes, created_at FROM appointments WHERE patient_id = ? ORDER BY starts_at DESC',
            [patientId],
          ),
          db.getAllAsync<Record<string, unknown>>(
            'SELECT id, title, notes, due_at, done, done_at, created_at FROM tasks WHERE patient_id = ? ORDER BY created_at DESC',
            [patientId],
          ),
          this.getPatientConsent(patientId),
        ]);

      const planIds = mealPlans.map((p) => String(p.id));
      const mealPlanItems =
        planIds.length > 0
          ? await db.getAllAsync<Record<string, unknown>>(
              `SELECT * FROM meal_plan_items WHERE plan_id IN (${planIds.map(() => '?').join(', ')}) ORDER BY meal, position`,
              planIds,
            )
          : [];

      await this.recordAccessLog({
        action: 'patient_exported',
        entityType: 'patient',
        entityId: patientId,
        summary: 'Exportou pacote de portabilidade de dados do titular (Art. 18, II e V da LGPD).',
      });

      return {
        format: 'nutrivinculo-lgpd-portability-v1',
        legal_reference: 'Lei nº 13.709/2018 (LGPD) — Art. 18, II (Acesso) e V (Portabilidade)',
        exported_at: new Date().toISOString(),
        patient,
        consent,
        consultations,
        calculations,
        meal_plans: mealPlans,
        meal_plan_items: mealPlanItems,
        appointments,
        tasks,
        attachments_metadata: attachments,
      };
    },

    /** Gera resumo simplificado do ROPA (Registro de Operações de Tratamento — Art. 37). */
    async getRopaSummary() {
      const patients = await db.getAllAsync<{ id: string; birth_date: string }>(
        'SELECT id, birth_date FROM patients WHERE archived = 0',
      );
      const consents = await db.getAllAsync<RawConsentRow>('SELECT * FROM patient_consents');
      const consentMap = new Map(consents.map((c) => [c.patient_id, mapConsent(c)]));

      let consentsActive = 0;
      let consentsPending = 0;
      let consentsRevoked = 0;
      let minorsTotal = 0;
      let minorsWithGuardian = 0;
      const byLegalBasis: Record<LegalBasis, number> = {
        tutela_saude: 0,
        consentimento: 0,
        execucao_contrato: 0,
        obrigacao_legal: 0,
      };

      for (const p of patients) {
        const isMinor = isMinorBirthDate(p.birth_date);
        const c = consentMap.get(p.id);
        if (isMinor) {
          minorsTotal += 1;
          if (c && c.status === 'ativo' && c.guardian_name) {
            minorsWithGuardian += 1;
          }
        }
        if (!c) {
          consentsPending += 1;
        } else {
          byLegalBasis[c.legal_basis] = (byLegalBasis[c.legal_basis] ?? 0) + 1;
          if (c.status === 'ativo') consentsActive += 1;
          else if (c.status === 'revogado') consentsRevoked += 1;
          else consentsPending += 1;
        }
      }

      const [consultationsRow, attachmentsRow, mealPlansRow, logsRow] = await Promise.all([
        db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM consultations'),
        db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM attachments'),
        db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM meal_plans'),
        db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM lgpd_access_logs'),
      ]);

      return {
        totalPatients: patients.length,
        activeConsents: consentsActive,
        pendingConsents: consentsPending,
        revokedConsents: consentsRevoked,
        minorsCount: minorsTotal,
        minorsWithGuardian,
        minorsPendingGuardian: Math.max(0, minorsTotal - minorsWithGuardian),
        byLegalBasis,
        totalConsultations: Number(consultationsRow?.n ?? 0),
        totalAttachments: Number(attachmentsRow?.n ?? 0),
        totalMealPlans: Number(mealPlansRow?.n ?? 0),
        totalAuditEvents: Number(logsRow?.n ?? 0),
      };
    },
  };
}
