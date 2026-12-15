import crypto from 'node:crypto';

export const CURRENT_PRIVACY_VERSION = '2026-04-v1';
export const CURRENT_TERMS_VERSION = '2026-04-v1';
export const CURRENT_PATIENT_TERM_VERSION = '2026-04-tcle-v1';
export const DEFAULT_RETENTION_YEARS = 20; // Lei 13.787/2018 e diretrizes CFN para guarda de prontuário

export type LegalBasis =
  | 'tutela_saude'
  | 'consentimento'
  | 'execucao_contrato'
  | 'obrigacao_legal';

export type ConsentStatus = 'ativo' | 'pendente' | 'revogado';

export type DsarRequestType =
  | 'confirmacao_acesso'
  | 'correcao'
  | 'portabilidade'
  | 'anonimizacao_bloqueio'
  | 'eliminacao'
  | 'revogacao_consentimento'
  | 'informacao_compartilhamento';

export type DsarStatus = 'aberto' | 'em_analise' | 'concluido' | 'indeferido';
export type DsarRequesterRole = 'nutricionista' | 'paciente' | 'visitante';

export const VALID_LEGAL_BASES = new Set<LegalBasis>([
  'tutela_saude',
  'consentimento',
  'execucao_contrato',
  'obrigacao_legal',
]);

export const VALID_CONSENT_STATUSES = new Set<ConsentStatus>(['ativo', 'pendente', 'revogado']);

export const VALID_DSAR_TYPES = new Set<DsarRequestType>([
  'confirmacao_acesso',
  'correcao',
  'portabilidade',
  'anonimizacao_bloqueio',
  'eliminacao',
  'revogacao_consentimento',
  'informacao_compartilhamento',
]);

export const VALID_DSAR_STATUSES = new Set<DsarStatus>([
  'aberto',
  'em_analise',
  'concluido',
  'indeferido',
]);

export const VALID_DSAR_ROLES = new Set<DsarRequesterRole>([
  'nutricionista',
  'paciente',
  'visitante',
]);

export const LEGAL_BASIS_LABELS: Record<LegalBasis, string> = {
  tutela_saude: 'Tutela da saúde (Art. 11, II, "f" — profissional de saúde)',
  consentimento: 'Consentimento específico e destacado (Art. 11, I)',
  execucao_contrato: 'Execução de contrato de atendimento (Art. 7º, V)',
  obrigacao_legal: 'Cumprimento de obrigação legal ou regulatória CFN (Art. 7º, II)',
};

export const DSAR_TYPE_LABELS: Record<DsarRequestType, string> = {
  confirmacao_acesso: 'Confirmação e acesso aos dados (Art. 18, I e II)',
  correcao: 'Correção de dados incompletos ou desatualizados (Art. 18, III)',
  portabilidade: 'Portabilidade de dados a outro fornecedor (Art. 18, V)',
  anonimizacao_bloqueio: 'Anonimização ou bloqueio de dados (Art. 18, IV)',
  eliminacao: 'Eliminação de dados pessoais (Art. 18, VI)',
  revogacao_consentimento: 'Revogação de consentimento (Art. 18, IX)',
  informacao_compartilhamento: 'Informações sobre compartilhamento (Art. 18, VII)',
};

export function isValidLegalBasis(value: unknown): value is LegalBasis {
  return typeof value === 'string' && VALID_LEGAL_BASES.has(value as LegalBasis);
}

export function isValidConsentStatus(value: unknown): value is ConsentStatus {
  return typeof value === 'string' && VALID_CONSENT_STATUSES.has(value as ConsentStatus);
}

export function isValidDsarType(value: unknown): value is DsarRequestType {
  return typeof value === 'string' && VALID_DSAR_TYPES.has(value as DsarRequestType);
}

export function isValidDsarStatus(value: unknown): value is DsarStatus {
  return typeof value === 'string' && VALID_DSAR_STATUSES.has(value as DsarStatus);
}

export function isValidDsarRole(value: unknown): value is DsarRequesterRole {
  return typeof value === 'string' && VALID_DSAR_ROLES.has(value as DsarRequesterRole);
}

/**
 * Mascara CPF exibindo apenas 3 dígitos centrais (ex.: ***.456.789-** -> ***.***.789-**).
 * Princípio da minimização / Privacy by Default (Art. 6º, III e Art. 46).
 */
export function maskCpf(raw: string | null | undefined): string {
  if (!raw) return '—';
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 11) {
    return `***.***.${digits.slice(6, 9)}-**`;
  }
  if (digits.length >= 4) {
    return `${'*'.repeat(Math.max(3, digits.length - 3))}${digits.slice(-3)}`;
  }
  return '***';
}

/** Calcula se a data de nascimento (AAAA-MM-DD) corresponde a menor de 18 anos (Art. 14 LGPD). */
export function isMinorBirthDate(birthDate: string, referenceDate = new Date()): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return false;

  const refYear = referenceDate.getUTCFullYear();
  const refMonth = referenceDate.getUTCMonth() + 1;
  const refDay = referenceDate.getUTCDate();

  let age = refYear - year;
  if (refMonth < month || (refMonth === month && refDay < day)) {
    age -= 1;
  }
  return age >= 0 && age < 18;
}

/** Calcula o prazo legal de 15 dias corridos (Art. 19, II da LGPD). */
export function computeDsarDueDate(createdAt: Date = new Date()): string {
  const due = new Date(createdAt.getTime() + 15 * 86_400_000);
  return due.toISOString();
}

/** Gera código de protocolo legível para solicitações de titulares (DSAR). */
export function generateProtocolCode(now: Date = new Date()): string {
  const year = now.getUTCFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `LGPD-${year}-${suffix}`;
}

/**
 * Gera hash unidirecional truncado de IP para registro de prova de consentimento (Art. 8º, §2º)
 * sem armazenar o endereço IP em texto claro (minimização — Art. 6º, III).
 */
export function hashIpForAudit(ip: string | undefined, salt: string): string | null {
  const clean = ip?.trim();
  if (!clean) return null;
  return crypto.createHash('sha256').update(`${salt}:${clean}`).digest('hex').slice(0, 16);
}

/** Valida regras de consentimento de paciente, incluindo exigência do Art. 14 para menores de 18 anos. */
export function validatePatientConsentInput(input: {
  legalBasis: unknown;
  status: unknown;
  isMinor: boolean;
  guardianName?: string | null;
}): { ok: true; legalBasis: LegalBasis; status: ConsentStatus } | { ok: false; error: string } {
  if (!isValidLegalBasis(input.legalBasis)) {
    return { ok: false, error: 'Selecione uma base legal válida prevista na LGPD.' };
  }
  if (!isValidConsentStatus(input.status)) {
    return { ok: false, error: 'Status de consentimento inválido.' };
  }
  if (input.isMinor && input.status === 'ativo' && (!input.guardianName || input.guardianName.trim().length < 2)) {
    return {
      ok: false,
      error:
        'Para pacientes menores de 18 anos, informe o nome do responsável legal (Art. 14, §1º da LGPD).',
    };
  }
  return { ok: true, legalBasis: input.legalBasis, status: input.status };
}

/** Escapa caracteres especiais HTML para geração segura de documentos imprimíveis (TCLE). */
export function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
