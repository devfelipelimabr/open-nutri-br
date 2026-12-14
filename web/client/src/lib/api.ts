import type {
  Appointment,
  AppointmentStatus,
  Attachment,
  Consultation,
  ConsultationKind,
  MealPlan,
  MealPlanItem,
  MealPlanKind,
  MeasurementField,
  Patient,
  SavedCalculation,
  Sex,
  Task,
} from '@mobile/data/models';
import type { AppointmentWithPatient } from '@mobile/data/repositories/appointments';
import type { LatestMeasurements } from '@mobile/data/repositories/consultations';
import type { MealPlanWithPatient } from '@mobile/data/repositories/mealPlans';
import type { AppSettings } from '@mobile/data/repositories/settings';
import type { TaskFilter } from '@mobile/data/repositories/tasks';
import type { BackupFile } from '@mobile/data/services/backupService';
import type { CalculationOutcome } from '@mobile/domain/calculators/types';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  created_at: string;
}

export interface SessionInfo {
  id: string;
  created_at: string;
  last_seen_at: string;
  user_agent: string | null;
  current: boolean;
}

export class ApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has('X-Requested-With')) headers.set('X-Requested-With', 'OpenNutriWeb');
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');

  const res = await fetch(path, { ...init, headers, credentials: 'include' });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = { error: text.slice(0, 200) };
    }
  }

  if (!res.ok) {
    throw new ApiError(res.status, typeof data.error === 'string' ? data.error : `Erro ${res.status}`);
  }
  return data as T;
}

export const api = {
  // Auth
  me: () => request<{ user: AuthUser | null; allowRegistration: boolean }>('/api/auth/me'),
  register: (body: { name: string; email: string; password: string }) =>
    request<{ user: AuthUser }>('/api/auth/register', { method: 'POST', body: JSON.stringify(body) }),
  login: (body: { email: string; password: string }) =>
    request<{ user: AuthUser }>('/api/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  logout: () => request<{ ok: true }>('/api/auth/logout', { method: 'POST' }),
  sessions: () => request<{ sessions: SessionInfo[] }>('/api/auth/sessions'),
  revokeSession: (id: string) => request<{ ok: true }>(`/api/auth/sessions/${id}`, { method: 'DELETE' }),
  revokeOtherSessions: () => request<{ ok: true }>('/api/auth/sessions/revoke-others', { method: 'POST' }),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: true }>('/api/auth/password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),
  deleteAccount: (password: string) =>
    request<{ ok: true }>('/api/auth/account', { method: 'DELETE', body: JSON.stringify({ password }) }),

  // Dashboard
  dashboard: () =>
    request<{
      todayAppointments: AppointmentWithPatient[];
      upcomingAppointments: AppointmentWithPatient[];
      openTasks: Task[];
      openTasksCount: number;
      recentPatients: Patient[];
      patientCount: number;
      favorites: string[];
      mostUsedSlugs: string[];
      settings: AppSettings;
    }>('/api/dashboard'),

  // Patients
  listPatients: (search = '') =>
    request<{ patients: Patient[] }>(`/api/patients?search=${encodeURIComponent(search)}`),
  getPatient: (id: string) =>
    request<{
      patient: Patient;
      counts: { consultations: number; calculations: number; attachments: number; mealPlans: number };
      latestMeasurements: LatestMeasurements;
    }>(`/api/patients/${id}`),
  createPatient: (body: {
    name: string;
    birth_date: string;
    sex: Sex;
    phone?: string | null;
    email?: string | null;
    cpf?: string | null;
    notes?: string | null;
  }) => request<{ id: string; patient: Patient }>('/api/patients', { method: 'POST', body: JSON.stringify(body) }),
  updatePatient: (
    id: string,
    body: {
      name: string;
      birth_date: string;
      sex: Sex;
      phone?: string | null;
      email?: string | null;
      cpf?: string | null;
      notes?: string | null;
    },
  ) => request<{ patient: Patient }>(`/api/patients/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deletePatient: (id: string) => request<{ ok: true }>(`/api/patients/${id}`, { method: 'DELETE' }),
  patientEvolution: (id: string, field: MeasurementField) =>
    request<{ field: MeasurementField; series: { occurred_at: string; value: number }[] }>(
      `/api/patients/${id}/evolution?field=${encodeURIComponent(field)}`,
    ),

  // Consultations
  listConsultations: (patientId: string) =>
    request<{ consultations: Consultation[] }>(`/api/patients/${patientId}/consultations`),
  createConsultation: (body: {
    patient_id: string;
    occurred_at: string;
    kind: ConsultationKind;
    complaint?: string | null;
    notes?: string | null;
    plan?: string | null;
    weight_kg?: number | null;
    height_cm?: number | null;
    waist_cm?: number | null;
    hip_cm?: number | null;
    head_circumference_cm?: number | null;
  }) => request<{ id: string; consultation: Consultation }>('/api/consultations', { method: 'POST', body: JSON.stringify(body) }),
  updateConsultation: (
    id: string,
    body: {
      occurred_at: string;
      kind: ConsultationKind;
      complaint?: string | null;
      notes?: string | null;
      plan?: string | null;
      weight_kg?: number | null;
      height_cm?: number | null;
      waist_cm?: number | null;
      hip_cm?: number | null;
      head_circumference_cm?: number | null;
    },
  ) => request<{ consultation: Consultation }>(`/api/consultations/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteConsultation: (id: string) => request<{ ok: true }>(`/api/consultations/${id}`, { method: 'DELETE' }),

  // Calculations
  listCalculations: (patientId?: string, limit = 30) =>
    request<{ calculations: SavedCalculation[] }>(
      patientId ? `/api/calculations?patientId=${encodeURIComponent(patientId)}` : `/api/calculations?limit=${limit}`,
    ),
  saveCalculation: (body: {
    patient_id?: string | null;
    consultation_id?: string | null;
    calculator_slug: string;
    inputs: Record<string, unknown>;
  }) => request<{ id: string; outcome: CalculationOutcome }>('/api/calculations', { method: 'POST', body: JSON.stringify(body) }),
  deleteCalculation: (id: string) => request<{ ok: true }>(`/api/calculations/${id}`, { method: 'DELETE' }),

  // Attachments
  listAttachments: (patientId: string) =>
    request<{ attachments: Attachment[] }>(`/api/patients/${patientId}/attachments`),
  uploadAttachment: (
    patientId: string,
    body: { name: string; mime_type: string | null; content_base64: string },
  ) =>
    request<{ id: string }>(`/api/patients/${patientId}/attachments`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  deleteAttachment: (id: string) => request<{ ok: true }>(`/api/attachments/${id}`, { method: 'DELETE' }),

  // Meal plans
  listMealPlans: (patientId?: string) =>
    request<{ mealPlans: MealPlanWithPatient[] }>(
      patientId ? `/api/meal-plans?patientId=${encodeURIComponent(patientId)}` : '/api/meal-plans',
    ),
  getMealPlan: (id: string) =>
    request<{ plan: MealPlanWithPatient; items: MealPlanItem[] }>(`/api/meal-plans/${id}`),
  createMealPlan: (body: {
    patient_id?: string | null;
    kind: MealPlanKind;
    title: string;
    target_kcal?: number | null;
    reference_date?: string | null;
    notes?: string | null;
  }) => request<{ id: string; plan: MealPlan }>('/api/meal-plans', { method: 'POST', body: JSON.stringify(body) }),
  updateMealPlan: (
    id: string,
    body: Partial<Pick<MealPlan, 'title' | 'target_kcal' | 'reference_date' | 'notes'>>,
  ) => request<{ plan: MealPlanWithPatient }>(`/api/meal-plans/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  duplicateMealPlan: (id: string, title: string) =>
    request<{ id: string }>(`/api/meal-plans/${id}/duplicate`, { method: 'POST', body: JSON.stringify({ title }) }),
  deleteMealPlan: (id: string) => request<{ ok: true }>(`/api/meal-plans/${id}`, { method: 'DELETE' }),
  addMealPlanItem: (
    planId: string,
    body: {
      meal: string;
      food_id: number;
      food_name: string;
      quantity_g: number;
      household_measure?: string | null;
    },
  ) => request<{ id: string }>(`/api/meal-plans/${planId}/items`, { method: 'POST', body: JSON.stringify(body) }),
  updateMealPlanItem: (
    id: string,
    body: Partial<Pick<MealPlanItem, 'quantity_g' | 'household_measure' | 'meal'>>,
  ) => request<{ ok: true }>(`/api/meal-plan-items/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteMealPlanItem: (id: string) => request<{ ok: true }>(`/api/meal-plan-items/${id}`, { method: 'DELETE' }),

  // Appointments
  listAppointments: (params: { from?: string; to?: string; patientId?: string; upcoming?: number }) => {
    const qs = new URLSearchParams();
    if (params.from) qs.set('from', params.from);
    if (params.to) qs.set('to', params.to);
    if (params.patientId) qs.set('patientId', params.patientId);
    if (params.upcoming) qs.set('upcoming', String(params.upcoming));
    return request<{ appointments: AppointmentWithPatient[] }>(`/api/appointments?${qs.toString()}`);
  },
  createAppointment: (body: {
    title: string;
    patient_id?: string | null;
    starts_at: string;
    duration_minutes: number;
    location?: string | null;
    notes?: string | null;
    reminder_minutes?: number | null;
  }) => request<{ id: string; appointment: Appointment }>('/api/appointments', { method: 'POST', body: JSON.stringify(body) }),
  updateAppointment: (
    id: string,
    body: {
      title: string;
      patient_id?: string | null;
      starts_at: string;
      duration_minutes: number;
      location?: string | null;
      notes?: string | null;
      reminder_minutes?: number | null;
    },
  ) => request<{ appointment: AppointmentWithPatient }>(`/api/appointments/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  setAppointmentStatus: (id: string, status: AppointmentStatus) =>
    request<{ ok: true }>(`/api/appointments/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  deleteAppointment: (id: string) => request<{ ok: true }>(`/api/appointments/${id}`, { method: 'DELETE' }),

  // Tasks
  listTasks: (filter: TaskFilter = 'pendentes', patientId?: string) => {
    const qs = new URLSearchParams({ filter });
    if (patientId) qs.set('patientId', patientId);
    return request<{ tasks: Task[] }>(`/api/tasks?${qs.toString()}`);
  },
  createTask: (body: {
    title: string;
    notes?: string | null;
    due_at?: string | null;
    remind_at?: string | null;
    patient_id?: string | null;
  }) => request<{ id: string; task: Task }>('/api/tasks', { method: 'POST', body: JSON.stringify(body) }),
  updateTask: (
    id: string,
    body: {
      title: string;
      notes?: string | null;
      due_at?: string | null;
      remind_at?: string | null;
      patient_id?: string | null;
    },
  ) => request<{ task: Task }>(`/api/tasks/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  setTaskDone: (id: string, done: boolean) =>
    request<{ ok: true }>(`/api/tasks/${id}/done`, { method: 'PATCH', body: JSON.stringify({ done }) }),
  deleteTask: (id: string) => request<{ ok: true }>(`/api/tasks/${id}`, { method: 'DELETE' }),

  // Settings & Favorites
  getSettings: () => request<{ settings: AppSettings; favorites: string[] }>('/api/settings'),
  patchSettings: (patch: Partial<AppSettings>) =>
    request<{ settings: AppSettings }>('/api/settings', { method: 'PATCH', body: JSON.stringify(patch) }),
  toggleFavorite: (slug: string) =>
    request<{ favorited: boolean }>(`/api/favorites/${encodeURIComponent(slug)}/toggle`, { method: 'POST' }),

  // Backup
  exportBackup: () => request<{ backup: BackupFile }>('/api/backup/export', { method: 'POST' }),
  restoreBackup: (backup: BackupFile) =>
    request<{ ok: true }>('/api/backup/restore', { method: 'POST', body: JSON.stringify({ backup }) }),
};
