import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyBmiAdult, computeClinicalPreview, validateClinicInquiry } from './landingCalc';

test('computeClinicalPreview calcula IMC e Mifflin-St Jeor corretamente para mulher adulta', () => {
  const res = computeClinicalPreview({
    sex: 'female',
    ageYears: 32,
    weightKg: 64,
    heightCm: 165,
    activity: 'moderado',
  });
  assert.equal(res.valid, true);
  assert.equal(res.bmi, 23.5);
  assert.equal(res.bmiLabel, 'Eutrofia (OMS)');
  // 10*64 + 6.25*165 - 5*32 - 161 = 640 + 1031.25 - 160 - 161 = 1350.25 -> 1350
  assert.equal(res.bmrKcal, 1350);
  assert.equal(res.teeKcal, Math.round(1350 * 1.55));
  assert.deepEqual(res.proteinRangeG, [77, 102]);
});

test('computeClinicalPreview calcula Mifflin-St Jeor corretamente para homem adulto', () => {
  const res = computeClinicalPreview({
    sex: 'male',
    ageYears: 40,
    weightKg: 84,
    heightCm: 178,
    activity: 'leve',
  });
  assert.equal(res.valid, true);
  assert.equal(res.bmi, 26.5);
  assert.equal(res.bmiLabel, 'Sobrepeso (OMS)');
  // 840 + 1112.5 - 200 + 5 = 1757.5 -> 1758
  assert.equal(res.bmrKcal, 1758);
});

test('computeClinicalPreview rejeita valores fora da faixa clínica', () => {
  const res = computeClinicalPreview({
    sex: 'female',
    ageYears: 12,
    weightKg: 60,
    heightCm: 165,
    activity: 'sedentario',
  });
  assert.equal(res.valid, false);
  assert.equal(res.bmi, null);
});

test('classifyBmiAdult classifica todas as faixas da OMS', () => {
  assert.equal(classifyBmiAdult(17.9), 'Baixo peso (OMS)');
  assert.equal(classifyBmiAdult(22.0), 'Eutrofia (OMS)');
  assert.equal(classifyBmiAdult(27.4), 'Sobrepeso (OMS)');
  assert.equal(classifyBmiAdult(32.0), 'Obesidade grau I (OMS)');
  assert.equal(classifyBmiAdult(37.5), 'Obesidade grau II (OMS)');
  assert.equal(classifyBmiAdult(42.0), 'Obesidade grau III (OMS)');
});

test('validateClinicInquiry valida nome, e-mail e clínica', () => {
  assert.ok(validateClinicInquiry({ name: 'A', email: 'ana@clinica.br', clinicName: 'Raiz', teamSize: '2-5' }));
  assert.ok(validateClinicInquiry({ name: 'Dra. Ana', email: 'invalido', clinicName: 'Raiz', teamSize: '2-5' }));
  assert.ok(validateClinicInquiry({ name: 'Dra. Ana', email: 'ana@clinica.br', clinicName: '', teamSize: '2-5' }));
  assert.equal(
    validateClinicInquiry({ name: 'Dra. Ana Silva', email: 'ana@clinica.br', clinicName: 'Clínica Raiz', teamSize: '2-5' }),
    null,
  );
});
