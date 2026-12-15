import type { Patient } from '@mobile/data/models';
import type {
  ConsentStatus,
  DsarRequestType,
  DsarRequesterRole,
  DsarStatus,
  LegalBasis,
  PatientConsentRecord,
} from './api';

export const LEGAL_BASIS_OPTIONS: Array<{ value: LegalBasis; label: string; description: string }> = [
  {
    value: 'tutela_saude',
    label: 'Tutela da saúde (Art. 11, II, f)',
    description: 'Tratamento realizado exclusivamente por profissional de saúde para acompanhamento nutricional.',
  },
  {
    value: 'consentimento',
    label: 'Consentimento específico (Art. 11, I)',
    description: 'Autorização destacada do titular ou responsável legal para o tratamento de dados de saúde.',
  },
  {
    value: 'execucao_contrato',
    label: 'Execução de contrato (Art. 7º, V)',
    description: 'Necessário para prestação dos serviços nutricionais contratados e agenda.',
  },
  {
    value: 'obrigacao_legal',
    label: 'Obrigação legal / regulatória (Art. 11, II, a)',
    description: 'Guarda obrigatória de prontuário por 20 anos (Lei nº 13.787/2018 e normas do CFN).',
  },
];

export const CONSENT_STATUS_LABELS: Record<ConsentStatus, string> = {
  ativo: 'Regular / Ativo',
  pendente: 'Pendente',
  revogado: 'Revogado',
};

export const DSAR_TYPE_OPTIONS: Array<{ value: DsarRequestType; label: string }> = [
  { value: 'confirmacao_acesso', label: 'Confirmação e acesso aos dados (Art. 18, I e II)' },
  { value: 'correcao', label: 'Correção de dados incompletos ou desatualizados (Art. 18, III)' },
  { value: 'anonimizacao_eliminacao', label: 'Anonimização, bloqueio ou eliminação (Art. 18, IV e VI)' },
  { value: 'portabilidade', label: 'Portabilidade de dados estruturados (Art. 18, V)' },
  { value: 'revogacao_consentimento', label: 'Revogação de consentimento (Art. 18, IX)' },
  { value: 'oposicao_informacao', label: 'Oposição ou informações sobre compartilhamento (Art. 18, VII e §2º)' },
];

export const DSAR_ROLE_OPTIONS: Array<{ value: DsarRequesterRole; label: string }> = [
  { value: 'nutricionista', label: 'Nutricionista / Titular de conta' },
  { value: 'paciente', label: 'Paciente atendido por clínica' },
  { value: 'visitante', label: 'Visitante ou contato comercial' },
];

export const DSAR_STATUS_LABELS: Record<DsarStatus, string> = {
  aberto: 'Aberto',
  em_analise: 'Em análise',
  concluido: 'Concluído',
  recusado: 'Indeferido (base legal)',
};

export function legalBasisLabel(basis: LegalBasis | string | null | undefined): string {
  const found = LEGAL_BASIS_OPTIONS.find((item) => item.value === basis);
  return found?.label ?? 'Tutela da saúde (Art. 11, II, f)';
}

export function dsarTypeLabel(type: DsarRequestType | string): string {
  const found = DSAR_TYPE_OPTIONS.find((item) => item.value === type);
  return found?.label ?? type;
}

export function maskCpf(cpf: string | null | undefined): string {
  if (!cpf) return '';
  const digits = cpf.replace(/\D/g, '');
  if (digits.length !== 11) {
    return cpf.length <= 4 ? '***' : `${cpf.slice(0, 2)}***${cpf.slice(-2)}`;
  }
  return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
}

export function isMinorBirthDate(birthDateIso: string | null | undefined, now: Date = new Date()): boolean {
  if (!birthDateIso) return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(birthDateIso.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isFinite(year) || month < 1 || month > 12 || day < 1 || day > 31) return false;

  let age = now.getUTCFullYear() - year;
  const currentMonth = now.getUTCMonth() + 1;
  const currentDay = now.getUTCDate();
  if (currentMonth < month || (currentMonth === month && currentDay < day)) {
    age -= 1;
  }
  return age >= 0 && age < 18;
}

export function escapeHtmlText(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatDsarDeadline(dueAtIso: string): { text: string; overdue: boolean } {
  const target = new Date(dueAtIso);
  if (Number.isNaN(target.getTime())) {
    return { text: '—', overdue: false };
  }
  const diffDays = Math.ceil((target.getTime() - Date.now()) / 86_400_000);
  const formatted = target.toLocaleDateString('pt-BR');
  if (diffDays < 0) {
    return { text: `${formatted} (${Math.abs(diffDays)}d em atraso)`, overdue: true };
  }
  if (diffDays === 0) {
    return { text: `${formatted} (vence hoje)`, overdue: false };
  }
  return { text: `${formatted} (${diffDays}d restantes)`, overdue: false };
}

export function formatDateTimeBr(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function buildPatientTcleHtml(params: {
  patient: Patient;
  consent: PatientConsentRecord | null;
  professionalName: string;
  professionalCrn?: string | null;
  clinicName?: string | null;
  dpoEmail?: string | null;
  retentionYears?: number;
}): string {
  const { patient, consent, professionalName, professionalCrn, clinicName, dpoEmail, retentionYears = 20 } = params;
  const isMinor = isMinorBirthDate(patient.birth_date);
  const basis = legalBasisLabel(consent?.legal_basis ?? 'tutela_saude');
  const today = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
  const maskedCpf = patient.cpf ? maskCpf(patient.cpf) : 'Não informado';
  const guardianName = consent?.guardian_name || '__________________________________________';
  const guardianCpf = consent?.guardian_cpf ? maskCpf(consent.guardian_cpf) : '___.___.___-__';
  const purpose =
    consent?.purpose ||
    'Avaliação antropométrica, anamnese nutricional, elaboração de planos alimentares, acompanhamento evolutivo e guarda legal do prontuário clínico.';

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>TCLE LGPD — ${escapeHtmlText(patient.name)}</title>
  <style>
    body { font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; color: #111827; max-width: 760px; margin: 28px auto; padding: 0 20px; line-height: 1.55; font-size: 13px; }
    h1 { font-size: 18px; margin: 0 0 4px; color: #064E3B; }
    h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .04em; color: #065F46; margin: 18px 0 6px; border-bottom: 1px solid #D1FAE5; padding-bottom: 4px; }
    .meta { color: #4B5563; font-size: 12px; margin-bottom: 16px; }
    .box { background: #F8FAFC; border: 1px solid #CBD5E1; border-radius: 6px; padding: 12px 14px; margin: 10px 0; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 16px; }
    .sig-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 32px; margin-top: 42px; }
    .sig-line { border-top: 1px solid #1F2937; padding-top: 6px; font-size: 12px; text-align: center; }
    ul { margin: 6px 0 0 18px; padding: 0; }
    li { margin-bottom: 4px; }
    @media print { body { margin: 12px; } }
  </style>
</head>
<body>
  <h1>Termo de Ciência e Consentimento para Tratamento de Dados de Saúde (LGPD)</h1>
  <div class="meta">
    ${escapeHtmlText(clinicName || 'Consultório de Nutrição')} · Controlador(a): <strong>${escapeHtmlText(professionalName)}</strong>${professionalCrn ? ` · CRN: ${escapeHtmlText(professionalCrn)}` : ''} · Lei nº 13.709/2018
  </div>

  <div class="box">
    <div class="grid">
      <div><strong>Titular / Paciente:</strong> ${escapeHtmlText(patient.name)}</div>
      <div><strong>CPF (mascarado):</strong> ${escapeHtmlText(maskedCpf)}</div>
      <div><strong>Nascimento:</strong> ${escapeHtmlText(patient.birth_date || '—')}</div>
      <div><strong>Base legal principal:</strong> ${escapeHtmlText(basis)}</div>
    </div>
    ${
      isMinor
        ? `<div style="margin-top:8px;padding-top:8px;border-top:1px dashed #CBD5E1;">
             <strong>Art. 14 da LGPD (Criança ou Adolescente):</strong> Responsável Legal: ${escapeHtmlText(guardianName)} · CPF: ${escapeHtmlText(guardianCpf)}
           </div>`
        : ''
    }
  </div>

  <h2>1. Finalidade e Dados Tratados (Art. 6º e Art. 11 da LGPD)</h2>
  <p>Os dados pessoais cadastrais e os dados pessoais sensíveis referentes à saúde (anamnese, medidas antropométricas, exames bioquímicos anexados, cálculos nutricionais e planos alimentares) serão tratados exclusivamente para:</p>
  <p>${escapeHtmlText(purpose)}</p>

  <h2>2. Controlador, Operador e Segurança (Art. 39 e Art. 46)</h2>
  <p>O(a) nutricionista identificado(a) acima atua como <strong>Controlador(a)</strong> das decisões sobre o prontuário clínico. A plataforma <strong>NutriVínculo</strong> atua exclusivamente como <strong>Operadora</strong> de infraestrutura técnica, armazenando os dados em banco SQLite dedicado e isolado por consultório, sem compartilhamento com terceiros para fins comerciais ou publicitários.</p>

  <h2>3. Retenção Legal e Direitos do Titular (Art. 18)</h2>
  <ul>
    <li><strong>Guarda do prontuário:</strong> os registros clínicos poderão ser conservados pelo prazo mínimo de ${retentionYears} anos, em cumprimento à Lei nº 13.787/2018 e às normas do Conselho Federal de Nutrição (CFN).</li>
    <li><strong>Direitos garantidos:</strong> o titular pode solicitar confirmação de tratamento, acesso, correção de dados cadastrais, portabilidade em formato estruturado (JSON), revogação do consentimento e anonimização ou eliminação de dados não sujeitos à guarda legal obrigatória.</li>
    <li><strong>Canal de atendimento:</strong> solicitações podem ser encaminhadas diretamente ao consultório ou ao Encarregado (DPO) da plataforma pelo e-mail ${escapeHtmlText(dpoEmail || 'privacidade@nutrivinculo.com.br')}.</li>
  </ul>

  ${
    isMinor
      ? `<h2>4. Declaração do Responsável Legal (Art. 14, §1º)</h2>
         <p>Na qualidade de pai, mãe ou responsável legal pelo(a) paciente menor de 18 anos acima qualificado(a), declaro estar ciente das finalidades descritas e autorizo de forma específica e em destaque o tratamento dos dados de saúde no melhor interesse da criança ou adolescente.</p>`
      : ''
  }

  <p style="margin-top:16px;">Local e data: _________________________________________, ${escapeHtmlText(today)}.</p>

  <div class="sig-grid">
    <div class="sig-line">
      ${isMinor ? `Responsável Legal: ${escapeHtmlText(guardianName)}` : `Paciente / Titular: ${escapeHtmlText(patient.name)}`}
    </div>
    <div class="sig-line">
      ${escapeHtmlText(professionalName)}${professionalCrn ? ` · CRN ${escapeHtmlText(professionalCrn)}` : ''}
    </div>
  </div>
</body>
</html>`;
}
