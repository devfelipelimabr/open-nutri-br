import { describe, expect, it } from 'vitest';
import {
  computeDsarDueDate,
  escapeHtmlText,
  generateProtocolCode,
  hashIpForAudit,
  isMinorBirthDate,
  isValidDsarStatus,
  isValidDsarType,
  isValidLegalBasis,
  maskCpf,
  validatePatientConsentInput,
} from './lgpdRules';

describe('lgpdRules', () => {
  it('mascara CPF de 11 dígitos mantendo apenas 3 dígitos centrais', () => {
    expect(maskCpf('123.456.789-00')).toBe('***.***.789-**');
    expect(maskCpf('12345678900')).toBe('***.***.789-**');
    expect(maskCpf('')).toBe('—');
    expect(maskCpf(null)).toBe('—');
  });

  it('identifica menores de 18 anos conforme Art. 14 da LGPD', () => {
    const ref = new Date('2026-04-15T12:00:00.000Z');
    expect(isMinorBirthDate('2012-06-01', ref)).toBe(true);
    expect(isMinorBirthDate('2008-04-16', ref)).toBe(true);
    expect(isMinorBirthDate('2008-04-15', ref)).toBe(false);
    expect(isMinorBirthDate('1990-01-10', ref)).toBe(false);
    expect(isMinorBirthDate('invalid', ref)).toBe(false);
  });

  it('exige responsável legal ativo para menores de 18 anos', () => {
    const blocked = validatePatientConsentInput({
      legalBasis: 'tutela_saude',
      status: 'ativo',
      isMinor: true,
      guardianName: '',
    });
    expect(blocked.ok).toBe(false);

    const allowed = validatePatientConsentInput({
      legalBasis: 'tutela_saude',
      status: 'ativo',
      isMinor: true,
      guardianName: 'Maria da Silva',
    });
    expect(allowed.ok).toBe(true);

    const pendingMinor = validatePatientConsentInput({
      legalBasis: 'consentimento',
      status: 'pendente',
      isMinor: true,
      guardianName: '',
    });
    expect(pendingMinor.ok).toBe(true);
  });

  it('aplica prazo legal de 15 dias corridos (Art. 19, II)', () => {
    const start = new Date('2026-04-01T10:00:00.000Z');
    expect(computeDsarDueDate(start)).toBe('2026-04-16T10:00:00.000Z');
  });

  it('gera código de protocolo no padrão LGPD-AAAA-XXXXXX', () => {
    const code = generateProtocolCode(new Date('2026-04-01T00:00:00.000Z'));
    expect(code).toMatch(/^LGPD-2026-[A-F0-9]{6}$/);
  });

  it('minimiza IP gerando hash truncado determinístico', () => {
    const h1 = hashIpForAudit('187.10.20.30', 'salt-a');
    const h2 = hashIpForAudit('187.10.20.30', 'salt-a');
    const h3 = hashIpForAudit('187.10.20.30', 'salt-b');
    expect(h1).toHaveLength(16);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
    expect(hashIpForAudit('', 'salt-a')).toBeNull();
  });

  it('valida enums LGPD e escapa HTML com segurança', () => {
    expect(isValidLegalBasis('tutela_saude')).toBe(true);
    expect(isValidLegalBasis('invalido')).toBe(false);
    expect(isValidDsarType('portabilidade')).toBe(true);
    expect(isValidDsarType('outro')).toBe(false);
    expect(isValidDsarStatus('em_analise')).toBe(true);
    expect(escapeHtmlText('<script>"x"&\'y\'</script>')).toBe(
      '&lt;script&gt;&quot;x&quot;&amp;&#39;y&#39;&lt;/script&gt;',
    );
  });
});
