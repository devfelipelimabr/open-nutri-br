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

import { getPreviewTenantSlug } from './tenantContext';

export type UserRole = 'owner' | 'admin' | 'member';
export type AccountStatus = 'active' | 'suspended';
export type PlanTier = 'autonomo' | 'clinica' | 'enterprise';
export type InquiryStatus = 'novo' | 'em_contato' | 'convertido' | 'arquivado';

export type LegalBasis = 'tutela_saude' | 'consentimento' | 'execucao_contrato' | 'obrigacao_legal';
export type ConsentStatus = 'ativo' | 'pendente' | 'revogado';
export type DsarRequestType =
  | 'confirmacao_acesso'
  | 'correcao'
  | 'anonimizacao_eliminacao'
  | 'portabilidade'
  | 'revogacao_consentimento'
  | 'oposicao_informacao';
export type DsarStatus = 'aberto' | 'em_analise' | 'concluido' | 'recusado';
export type DsarRequesterRole = 'nutricionista' | 'paciente' | 'visitante';

export interface LgpdPublicSettings {
  dpoName: string;
  dpoEmail: string;
  privacyPolicyVersion: string;
  termsVersion: string;
  retentionYears: number;
}

export interface LgpdCookieItem {
  name: string;
  kind: string;
  purpose: string;
  duration: string;
}

export interface LgpdPolicyInfoResponse extends LgpdPublicSettings {
  cookiePolicy: {
    usesTrackingCookies: boolean;
    usesAdvertisingCookies: boolean;
    items: LgpdCookieItem[];
  };
}

export interface PrivacyRequestItem {
  id: string;
  protocol_code: string;
  requester_name: string;
  requester_email: string;
  requester_role: DsarRequesterRole;
  request_type: DsarRequestType;
  details: string;
  status: DsarStatus;
  response_note: string | null;
  due_at: string;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
}

export interface UserConsentLogItem {
  id: string;
  user_id: string;
  document_type: string;
  document_version: string;
  accepted: number;
  ip_hash: string | null;
  user_agent: string | null;
  created_at: string;
}

export interface PatientConsentRecord {
  patient_id: string;
  legal_basis: LegalBasis;
  status: ConsentStatus;
  term_version: string;
  is_minor: number;
  guardian_name: string | null;
  guardian_cpf: string | null;
  purpose: string | null;
  notes: string | null;
  granted_at: string | null;
  revoked_at: string | null;
  updated_at: string;
}

export interface LgpdAccessLogItem {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  summary: string;
  created_at: string;
}

export interface RopaSummary {
  totalPatients: number;
  activeConsents: number;
  pendingConsents: number;
  revokedConsents: number;
  minorsCount: number;
  minorsPendingGuardian: number;
  totalConsultations: number;
  totalMealPlans: number;
  totalAttachments: number;
  totalAuditEvents: number;
}

export interface TenantLgpdOverviewResponse {
  policy: LgpdPublicSettings;
  account: {
    privacy_policy_version: string | null;
    privacy_accepted_at: string | null;
    terms_version: string | null;
    terms_accepted_at: string | null;
    acceptedLatest: boolean;
  };
  consentLogs: UserConsentLogItem[];
  ropa: RopaSummary;
  recentLogs: LgpdAccessLogItem[];
  lastBackupAt: string | null;
  privacyAcceptedVersion: string | null;
}

export interface AdminLgpdOverviewResponse {
  settings: LgpdPublicSettings;
  metrics: {
    totalTenants: number;
    acceptedCurrent: number;
    pendingAcceptance: number;
    totalRequests: number;
    openRequests: number;
    overdueRequests: number;
  };
  requests: PrivacyRequestItem[];
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  subdomain: string;
  clinic_name: string | null;
  avatar_url: string | null;
  auth_provider: 'local' | 'google';
  has_password: boolean;
  role: UserRole;
  status: AccountStatus;
  plan_tier: PlanTier;
  is_admin: boolean;
  privacy_policy_version: string | null;
  privacy_accepted_at: string | null;
  terms_version: string | null;
  terms_accepted_at: string | null;
  created_at: string;
}

export interface ActiveTenant {
  slug: string;
  source: 'host' | 'header' | 'query';
  found: boolean;
  clinic_name: string | null;
  owner_name: string | null;
}

export interface AuthMeResponse {
  user: AuthUser | null;
  allowRegistration: boolean;
  maintenanceNotice?: string;
  googleAuthEnabled: boolean;
  googleCallbackUrl: string;
  baseDomain: string | null;
  tenant: ActiveTenant | null;
  tenantMismatch: boolean;
  userTenantUrl: string | null;
  lgpd?: LgpdPublicSettings & { needsLegalAcceptance: boolean };
}

export interface AdminTenantMetrics {
  dbSizeBytes: number;
  patients: number;
  consultations: number;
  mealPlans: number;
  appointments: number;
  calculations: number;
}

export interface AdminTenantItem extends AuthUser {
  admin_notes: string | null;
  active_sessions: number;
  last_seen_at: string | null;
  tenantUrl: string;
  metrics: AdminTenantMetrics;
}

export interface AdminOverviewResponse {
  ownerEmail: string;
  kpis: {
    totalTenants: number;
    activeTenants: number;
    suspendedTenants: number;
    newLast7Days: number;
    activeSessions: number;
    openInquiries: number;
    totalInquiries: number;
    totalStorageBytes: number;
    totalPatients: number;
    totalConsultations: number;
    totalMealPlans: number;
    totalAppointments: number;
    totalCalculations: number;
  };
  breakdown: {
    byPlan: Record<PlanTier, number>;
    byProvider: { google: number; local: number };
  };
  system: {
    appUrl: string;
    baseDomain: string | null;
    googleAuthEnabled: boolean;
    allowRegistration: boolean;
    defaultPlan: PlanTier;
    maintenanceNotice: string;
    nodeVersion: string;
    uptimeSeconds: number;
  };
  recentTenants: AdminTenantItem[];
}

export interface AdminSessionItem {
  id: string;
  user_id: string;
  user_name: string;
  user_email: string;
  subdomain: string;
  user_agent: string | null;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
}

export interface ClinicInquiryItem {
  id: string;
  contact_name: string;
  contact_email: string;
  clinic_name: string;
  team_size: string;
  status: InquiryStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminAuditItem {
  id: string;
  actor_user_id: string;
  actor_email: string;
  action: string;
  target_user_id: string | null;
  target_email: string | null;
  summary: string;
  created_at: string;
}

export interface PlatformSettingsData {
  allowRegistration: boolean;
  defaultPlan: PlanTier;
  maintenanceNotice: string;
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

// Token mantido apenas em memória RAM (nunca em localStorage/sessionStorage) como fallback
// quando um iframe cross-site bloqueia cookies de terceiros.
let memorySessionToken: string | null = null;

export function setMemorySessionToken(token: string | null) {
  memorySessionToken = token && token.length > 0 ? token : null;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has('X-Requested-With')) headers.set('X-Requested-With', 'OpenNutriWeb');
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (memorySessionToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${memorySessionToken}`);
  }
  const previewTenant = getPreviewTenantSlug();
  if (previewTenant && !headers.has('X-Tenant-Slug')) {
    headers.set('X-Tenant-Slug', previewTenant);
  }

  const res = await fetch(path, { ...init, headers, credentials: 'include', cache: 'no-store' });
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
    if (res.status === 401) {
      memorySessionToken = null;
    }
    throw new ApiError(res.status, typeof data.error === 'string' ? data.error : `Erro ${res.status}`);
  }
  return data as T;
}

export const api = {
  // Auth & Tenant
  me: () => request<AuthMeResponse>('/api/auth/me'),
  googleAuthUrl: () =>
    request<{ url: string; redirectUri: string; state: string; handshakeNonce: string }>('/api/auth/google/url'),
  googleExchange: (exchangeCode: string) =>
    request<{ user: AuthUser; sessionToken: string }>('/api/auth/google/exchange', {
      method: 'POST',
      body: JSON.stringify({ exchangeCode }),
    }),
  googleComplete: (body: { code: string; state: string; handshakeNonce: string }) =>
    request<{ user: AuthUser; sessionToken: string }>('/api/auth/google/complete', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  googlePoll: (body: { state: string; handshakeNonce: string }) =>
    request<
      | { status: 'pending' }
      | { status: 'authenticated'; user: AuthUser; sessionToken: string }
      | { status: 'error'; error: string }
    >('/api/auth/google/poll', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  checkSubdomain: (slug: string) =>
    request<{ available: boolean; slug: string; error: string | null; previewUrl?: string }>(
      `/api/auth/subdomain-check?slug=${encodeURIComponent(slug)}`,
    ),
  register: (body: {
    name: string;
    email: string;
    password: string;
    subdomain?: string;
    clinicName?: string;
    acceptedPrivacy?: boolean;
  }) =>
    request<{ user: AuthUser; tenantUrl: string; sessionToken?: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  login: (body: { email: string; password: string }) =>
    request<{ user: AuthUser; sessionToken?: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateTenant: (body: { subdomain: string; clinicName: string }) =>
    request<{ user: AuthUser; tenantUrl: string }>('/api/auth/tenant', { method: 'PATCH', body: JSON.stringify(body) }),
  logout: () => request<{ ok: true }>('/api/auth/logout', { method: 'POST' }),
  sessions: () => request<{ sessions: SessionInfo[] }>('/api/auth/sessions'),
  revokeSession: (id: string) => request<{ ok: true }>(`/api/auth/sessions/${id}`, { method: 'DELETE' }),
  revokeOtherSessions: () => request<{ ok: true }>('/api/auth/sessions/revoke-others', { method: 'POST' }),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: true }>('/api/auth/password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),
  deleteAccount: (body: { password?: string; confirmEmail?: string }) =>
    request<{ ok: true }>('/api/auth/account', { method: 'DELETE', body: JSON.stringify(body) }),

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

  // Public Clinic Inquiry
  submitClinicInquiry: (body: { name: string; email: string; clinicName: string; teamSize: string }) =>
    request<{ ok: true; id: string }>('/api/auth/clinic-inquiry', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  // SaaS Admin (Owner / Admin only)
  adminOverview: () => request<AdminOverviewResponse>('/api/admin/overview'),
  adminListTenants: (params: { search?: string; status?: string; plan?: string } = {}) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    if (params.status && params.status !== 'all') qs.set('status', params.status);
    if (params.plan && params.plan !== 'all') qs.set('plan', params.plan);
    const query = qs.toString();
    return request<{ tenants: AdminTenantItem[]; total: number }>(
      query ? `/api/admin/tenants?${query}` : '/api/admin/tenants',
    );
  },
  adminCreateTenant: (body: {
    name: string;
    email: string;
    password: string;
    clinicName?: string;
    subdomain?: string;
    planTier?: PlanTier;
  }) =>
    request<{ tenant: AdminTenantItem }>('/api/admin/tenants', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  adminUpdateTenant: (
    id: string,
    body: {
      role?: UserRole;
      status?: AccountStatus;
      plan_tier?: PlanTier;
      clinic_name?: string | null;
      admin_notes?: string | null;
    },
  ) =>
    request<{ tenant: AdminTenantItem }>(`/api/admin/tenants/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  adminRevokeTenantSessions: (id: string) =>
    request<{ ok: true; revoked: number }>(`/api/admin/tenants/${encodeURIComponent(id)}/revoke-sessions`, {
      method: 'POST',
    }),
  adminDeleteTenant: (id: string) =>
    request<{ ok: true }>(`/api/admin/tenants/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminListSessions: () => request<{ sessions: AdminSessionItem[] }>('/api/admin/sessions'),
  adminRevokeSession: (id: string) =>
    request<{ ok: true }>(`/api/admin/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminListInquiries: () => request<{ inquiries: ClinicInquiryItem[] }>('/api/admin/inquiries'),
  adminUpdateInquiry: (id: string, body: { status?: InquiryStatus; notes?: string | null }) =>
    request<{ inquiry: ClinicInquiryItem }>(`/api/admin/inquiries/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  adminGetSettings: () =>
    request<{ settings: PlatformSettingsData; ownerEmail: string }>('/api/admin/settings'),
  adminUpdateSettings: (body: Partial<PlatformSettingsData>) =>
    request<{ settings: PlatformSettingsData }>('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  adminListAudit: () => request<{ logs: AdminAuditItem[] }>('/api/admin/audit'),

  // LGPD (Público, Consultório, Paciente e Admin DPO)
  lgpdPolicyInfo: () => request<LgpdPolicyInfoResponse>('/api/lgpd/policy-info'),
  submitLgpdRequest: (body: {
    name: string;
    email: string;
    role: DsarRequesterRole;
    requestType: DsarRequestType;
    details: string;
  }) =>
    request<{ ok: true; protocolCode: string; dueAt: string; request: PrivacyRequestItem }>('/api/lgpd/requests', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  lgpdAcceptTerms: () => request<{ ok: true; user: AuthUser }>('/api/lgpd/accept-terms', { method: 'POST' }),
  lgpdOverview: () => request<TenantLgpdOverviewResponse>('/api/lgpd/overview'),
  lgpdMyData: () => request<Record<string, unknown>>('/api/lgpd/my-data'),
  lgpdAuditLogs: (patientId?: string, limit = 50) => {
    const qs = new URLSearchParams({ limit: String(limit) });
    if (patientId) qs.set('patientId', patientId);
    return request<{ logs: LgpdAccessLogItem[] }>(`/api/lgpd/audit-logs?${qs.toString()}`);
  },
  getPatientConsent: (patientId: string) =>
    request<{
      consent: PatientConsentRecord | null;
      isMinor: boolean;
      termVersion: string;
      logs: LgpdAccessLogItem[];
    }>(`/api/patients/${encodeURIComponent(patientId)}/lgpd/consent`),
  savePatientConsent: (
    patientId: string,
    body: {
      legal_basis: LegalBasis;
      status: ConsentStatus;
      guardian_name?: string | null;
      guardian_cpf?: string | null;
      purpose?: string | null;
      notes?: string | null;
    },
  ) =>
    request<{ consent: PatientConsentRecord; isMinor: boolean }>(
      `/api/patients/${encodeURIComponent(patientId)}/lgpd/consent`,
      {
        method: 'PUT',
        body: JSON.stringify(body),
      },
    ),
  revealPatientCpf: (patientId: string) =>
    request<{ ok: true }>(`/api/patients/${encodeURIComponent(patientId)}/lgpd/reveal-cpf`, {
      method: 'POST',
    }),
  exportPatientLgpd: (patientId: string) =>
    request<{ dossier: Record<string, unknown> }>(`/api/patients/${encodeURIComponent(patientId)}/lgpd/export`),
  anonymizePatientLgpd: (patientId: string) =>
    request<{ ok: true; anonymizedName: string; deletedAttachments: number }>(
      `/api/patients/${encodeURIComponent(patientId)}/lgpd/anonymize`,
      {
        method: 'POST',
        body: JSON.stringify({ confirm: true }),
      },
    ),
  adminLgpdOverview: () => request<AdminLgpdOverviewResponse>('/api/admin/lgpd/overview'),
  adminUpdateLgpdSettings: (body: Partial<LgpdPublicSettings>) =>
    request<{ settings: LgpdPublicSettings }>('/api/admin/lgpd/settings', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  adminUpdateLgpdRequest: (id: string, body: { status?: DsarStatus; responseNote?: string | null }) =>
    request<{ request: PrivacyRequestItem }>(`/api/admin/lgpd/requests/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
};
