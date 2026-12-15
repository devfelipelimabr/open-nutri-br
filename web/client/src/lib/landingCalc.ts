export type ActivityLevelKey = 'sedentario' | 'leve' | 'moderado' | 'intenso';

export interface ActivityOption {
  key: ActivityLevelKey;
  label: string;
  factor: number;
}

export const ACTIVITY_OPTIONS: ActivityOption[] = [
  { key: 'sedentario', label: 'Sedentário (1,20)', factor: 1.2 },
  { key: 'leve', label: 'Leve · 1–3x/sem (1,375)', factor: 1.375 },
  { key: 'moderado', label: 'Moderado · 3–5x/sem (1,55)', factor: 1.55 },
  { key: 'intenso', label: 'Intenso · 6–7x/sem (1,725)', factor: 1.725 },
];

export interface ClinicalPreviewInput {
  sex: 'female' | 'male';
  ageYears: number;
  weightKg: number;
  heightCm: number;
  activity: ActivityLevelKey;
}

export interface ClinicalPreviewResult {
  valid: boolean;
  bmi: number | null;
  bmiLabel: string;
  bmrKcal: number | null;
  teeKcal: number | null;
  proteinRangeG: [number, number] | null;
}

export function classifyBmiAdult(bmi: number): string {
  if (bmi < 18.5) return 'Baixo peso (OMS)';
  if (bmi < 25) return 'Eutrofia (OMS)';
  if (bmi < 30) return 'Sobrepeso (OMS)';
  if (bmi < 35) return 'Obesidade grau I (OMS)';
  if (bmi < 40) return 'Obesidade grau II (OMS)';
  return 'Obesidade grau III (OMS)';
}

/**
 * Calcula IMC (OMS), TMB (Mifflin-St Jeor, 1990), GET e faixa proteica clínica (1,2–1,6 g/kg).
 */
export function computeClinicalPreview(input: ClinicalPreviewInput): ClinicalPreviewResult {
  const { sex, ageYears, weightKg, heightCm, activity } = input;
  if (
    !Number.isFinite(ageYears) ||
    !Number.isFinite(weightKg) ||
    !Number.isFinite(heightCm) ||
    ageYears < 18 ||
    ageYears > 110 ||
    weightKg < 25 ||
    weightKg > 300 ||
    heightCm < 120 ||
    heightCm > 230
  ) {
    return {
      valid: false,
      bmi: null,
      bmiLabel: 'Informe idade (18–110), peso (25–300 kg) e estatura (120–230 cm).',
      bmrKcal: null,
      teeKcal: null,
      proteinRangeG: null,
    };
  }

  const heightM = heightCm / 100;
  const bmi = Math.round((weightKg / (heightM * heightM)) * 10) / 10;
  const offset = sex === 'male' ? 5 : -161;
  const bmrKcal = Math.round(10 * weightKg + 6.25 * heightCm - 5 * ageYears + offset);
  const factor = ACTIVITY_OPTIONS.find((opt) => opt.key === activity)?.factor ?? 1.375;
  const teeKcal = Math.round(bmrKcal * factor);
  const proteinRangeG: [number, number] = [Math.round(weightKg * 1.2), Math.round(weightKg * 1.6)];

  return {
    valid: true,
    bmi,
    bmiLabel: classifyBmiAdult(bmi),
    bmrKcal,
    teeKcal,
    proteinRangeG,
  };
}

export interface ClinicInquiryInput {
  name: string;
  email: string;
  clinicName: string;
  teamSize: string;
}

export function validateClinicInquiry(input: ClinicInquiryInput): string | null {
  if (input.name.trim().length < 2) {
    return 'Informe seu nome completo para contato.';
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    return 'Informe um e-mail profissional válido.';
  }
  if (input.clinicName.trim().length < 2) {
    return 'Informe o nome da clínica ou consultório.';
  }
  return null;
}
