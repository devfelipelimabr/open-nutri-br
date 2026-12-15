import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPatientTcleHtml,
  escapeHtmlText,
  isMinorBirthDate,
  maskCpf,
} from './lgpdHelpers';

test('maskCpf oculta dígitos iniciais e verificadores no cliente', () => {
  assert.equal(maskCpf('123.456.789-01'), '***.456.789-**');
  assert.equal(maskCpf('12345678901'), '***.456.789-**');
  assert.equal(maskCpf(''), '');
});

test('isMinorBirthDate detecta menores de 18 anos no cliente', () => {
  const ref = new Date('2026-04-15T12:00:00.000Z');
  assert.equal(isMinorBirthDate('2015-05-01', ref), true);
  assert.equal(isMinorBirthDate('1995-05-01', ref), false);
});

test('buildPatientTcleHtml escapa HTML e inclui cláusula do Art. 14 para menores', () => {
  const html = buildPatientTcleHtml({
    patient: {
      id: 'p1',
      name: 'Pedro <script>alert(1)</script>',
      birth_date: `${new Date().getUTCFullYear() - 9}-05-10`,
      sex: 'male',
      phone: null,
      email: null,
      cpf: '123.456.789-01',
      notes: null,
      archived: 0,
      created_at: '2026-04-01T00:00:00.000Z',
      updated_at: '2026-04-01T00:00:00.000Z',
    },
    consent: {
      patient_id: 'p1',
      legal_basis: 'consentimento',
      status: 'ativo',
      term_version: '2026-04-tcle-v1',
      is_minor: 1,
      guardian_name: 'Carla Mendes',
      guardian_cpf: '987.654.321-00',
      purpose: 'Acompanhamento pediátrico',
      notes: null,
      granted_at: '2026-04-01T00:00:00.000Z',
      revoked_at: null,
      updated_at: '2026-04-01T00:00:00.000Z',
    },
    professionalName: 'Dra. Sofia',
    professionalCrn: '12345 / SP',
    clinicName: 'Clínica Raiz',
    dpoEmail: 'dpo@nutrivinculo.com.br',
    retentionYears: 20,
  });

  assert.equal(html.includes('<script>'), false);
  assert.equal(html.includes(escapeHtmlText('Pedro <script>alert(1)</script>')), true);
  assert.equal(html.includes('Art. 14'), true);
  assert.equal(html.includes('Carla Mendes'), true);
  assert.equal(html.includes('***.456.789-**'), true);
  assert.equal(html.includes('123.456.789-01'), false);
});
