import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  IoAddOutline,
  IoArrowBackOutline,
  IoAttachOutline,
  IoCalculatorOutline,
  IoCreateOutline,
  IoDownloadOutline,
  IoEyeOffOutline,
  IoEyeOutline,
  IoPrintOutline,
  IoRestaurantOutline,
  IoShieldCheckmarkOutline,
  IoTrashOutline,
} from 'react-icons/io5';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Consultation, ConsultationKind, MeasurementField, Sex } from '@mobile/data/models';
import { classificationTone } from '@mobile/domain/catalog';
import { classificationLabel, fieldLabel, formatFieldValue } from '@mobile/domain/forms/fieldLabels';
import { buildPatientReportHtml } from '@mobile/features/files/patientReport';
import {
  formatAge,
  formatBytes,
  formatDate,
  formatDateTime,
  formatNumber,
  initials,
} from '@mobile/lib/format';
import { EmptyState, EvolutionChart, Modal, toast } from '../components/ui';
import { api, ApiError, type ConsentStatus, type LegalBasis } from '../lib/api';
import { useAuth, useSettings } from '../lib/auth';
import {
  buildPatientTcleHtml,
  CONSENT_STATUS_LABELS,
  formatDateTimeBr,
  isMinorBirthDate,
  LEGAL_BASIS_OPTIONS,
  maskCpf,
} from '../lib/lgpdHelpers';
import { downloadTextFile, printHtmlDocument } from '../lib/print';

type Tab = 'resumo' | 'atendimentos' | 'calculos' | 'planos' | 'anexos' | 'lgpd';

const MEASURES: { key: MeasurementField; label: string; unit: string }[] = [
  { key: 'weight_kg', label: 'Peso', unit: 'kg' },
  { key: 'height_cm', label: 'Estatura', unit: 'cm' },
  { key: 'waist_cm', label: 'Cintura', unit: 'cm' },
  { key: 'hip_cm', label: 'Quadril', unit: 'cm' },
  { key: 'head_circumference_cm', label: 'Perímetro cefálico', unit: 'cm' },
];

const KIND_LABELS: Record<ConsultationKind, string> = {
  consulta: 'Consulta',
  retorno: 'Retorno',
  avaliacao: 'Avaliação',
};

function toLocalDateTimeInput(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function PatientDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user, lgpd: authLgpd } = useAuth();
  const { data: settingsData } = useSettings();

  const [tab, setTab] = useState<Tab>('resumo');
  const [measureField, setMeasureField] = useState<MeasurementField>('weight_kg');
  const [editModal, setEditModal] = useState(false);
  const [consultModal, setConsultModal] = useState<Consultation | 'new' | null>(null);
  const [cpfRevealed, setCpfRevealed] = useState(false);
  const [anonymizeModal, setAnonymizeModal] = useState(false);
  const [anonymizeConfirmText, setAnonymizeConfirmText] = useState('');

  // LGPD consent form state
  const [legalBasis, setLegalBasis] = useState<LegalBasis>('tutela_saude');
  const [consentStatus, setConsentStatus] = useState<ConsentStatus>('ativo');
  const [guardianName, setGuardianName] = useState('');
  const [guardianCpf, setGuardianCpf] = useState('');
  const [consentPurpose, setConsentPurpose] = useState('');
  const [consentNotes, setConsentNotes] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['patient', id],
    queryFn: () => api.getPatient(id),
    enabled: !!id,
  });

  const { data: evolution } = useQuery({
    queryKey: ['patient', id, 'evolution', measureField],
    queryFn: () => api.patientEvolution(id, measureField),
    enabled: !!id && tab === 'resumo',
  });

  const { data: consultationsData } = useQuery({
    queryKey: ['consultations', id],
    queryFn: () => api.listConsultations(id),
    enabled: !!id,
  });

  const { data: calculationsData } = useQuery({
    queryKey: ['calculations', id],
    queryFn: () => api.listCalculations(id),
    enabled: !!id,
  });

  const { data: mealPlansData } = useQuery({
    queryKey: ['meal-plans', id],
    queryFn: () => api.listMealPlans(id),
    enabled: !!id && tab === 'planos',
  });

  const { data: attachmentsData } = useQuery({
    queryKey: ['attachments', id],
    queryFn: () => api.listAttachments(id),
    enabled: !!id && tab === 'anexos',
  });

  const { data: lgpdConsentData, isLoading: lgpdLoading } = useQuery({
    queryKey: ['patient-lgpd', id],
    queryFn: () => api.getPatientConsent(id),
    enabled: !!id && tab === 'lgpd',
  });

  useEffect(() => {
    setCpfRevealed(false);
  }, [id]);

  useEffect(() => {
    const c = lgpdConsentData?.consent;
    if (c) {
      setLegalBasis(c.legal_basis);
      setConsentStatus(c.status);
      setGuardianName(c.guardian_name ?? '');
      setGuardianCpf(c.guardian_cpf ?? '');
      setConsentPurpose(c.purpose ?? '');
      setConsentNotes(c.notes ?? '');
    } else if (lgpdConsentData) {
      setLegalBasis('tutela_saude');
      setConsentStatus(lgpdConsentData.isMinor ? 'pendente' : 'ativo');
      setGuardianName('');
      setGuardianCpf('');
      setConsentPurpose('');
      setConsentNotes('');
    }
  }, [lgpdConsentData]);

  // Patient edit state
  const [pName, setPName] = useState('');
  const [pBirth, setPBirth] = useState('');
  const [pSex, setPSex] = useState<Sex>('female');
  const [pPhone, setPPhone] = useState('');
  const [pEmail, setPEmail] = useState('');
  const [pCpf, setPCpf] = useState('');
  const [pNotes, setPNotes] = useState('');

  const openEdit = () => {
    if (!data) return;
    const p = data.patient;
    setPName(p.name);
    setPBirth(p.birth_date);
    setPSex(p.sex);
    setPPhone(p.phone ?? '');
    setPEmail(p.email ?? '');
    setPCpf(p.cpf ?? '');
    setPNotes(p.notes ?? '');
    setEditModal(true);
  };

  const updatePatient = useMutation({
    mutationFn: () =>
      api.updatePatient(id, {
        name: pName,
        birth_date: pBirth,
        sex: pSex,
        phone: pPhone || null,
        email: pEmail || null,
        cpf: pCpf || null,
        notes: pNotes || null,
      }),
    onSuccess: () => {
      toast.show('Ficha atualizada.');
      setEditModal(false);
      void qc.invalidateQueries({ queryKey: ['patient', id] });
      void qc.invalidateQueries({ queryKey: ['patients'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao atualizar.'),
  });

  const deletePatient = useMutation({
    mutationFn: () => api.deletePatient(id),
    onSuccess: () => {
      toast.show('Paciente excluído.');
      void qc.invalidateQueries({ queryKey: ['patients'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      navigate('/pacientes', { replace: true });
    },
  });

  // Consultation form state
  const [cDate, setCDate] = useState(toLocalDateTimeInput());
  const [cKind, setCKind] = useState<ConsultationKind>('consulta');
  const [cWeight, setCWeight] = useState('');
  const [cHeight, setCHeight] = useState('');
  const [cWaist, setCWaist] = useState('');
  const [cHip, setCHip] = useState('');
  const [cHead, setCHead] = useState('');
  const [cComplaint, setCComplaint] = useState('');
  const [cNotes, setCNotes] = useState('');
  const [cPlan, setCPlan] = useState('');

  const openConsultation = (item: Consultation | 'new') => {
    if (item === 'new') {
      setCDate(toLocalDateTimeInput());
      setCKind('consulta');
      setCWeight('');
      setCHeight('');
      setCWaist('');
      setCHip('');
      setCHead('');
      setCComplaint('');
      setCNotes('');
      setCPlan('');
    } else {
      setCDate(toLocalDateTimeInput(item.occurred_at));
      setCKind(item.kind);
      setCWeight(item.weight_kg != null ? String(item.weight_kg) : '');
      setCHeight(item.height_cm != null ? String(item.height_cm) : '');
      setCWaist(item.waist_cm != null ? String(item.waist_cm) : '');
      setCHip(item.hip_cm != null ? String(item.hip_cm) : '');
      setCHead(item.head_circumference_cm != null ? String(item.head_circumference_cm) : '');
      setCComplaint(item.complaint ?? '');
      setCNotes(item.notes ?? '');
      setCPlan(item.plan ?? '');
    }
    setConsultModal(item);
  };

  const numOrNull = (s: string) => {
    const n = Number(s.replace(',', '.').trim());
    return s.trim() && Number.isFinite(n) ? n : null;
  };

  const saveConsultation = useMutation({
    mutationFn: () => {
      const payload = {
        occurred_at: new Date(cDate).toISOString(),
        kind: cKind,
        weight_kg: numOrNull(cWeight),
        height_cm: numOrNull(cHeight),
        waist_cm: numOrNull(cWaist),
        hip_cm: numOrNull(cHip),
        head_circumference_cm: numOrNull(cHead),
        complaint: cComplaint || null,
        notes: cNotes || null,
        plan: cPlan || null,
      };
      if (consultModal && consultModal !== 'new') {
        return api.updateConsultation(consultModal.id, payload);
      }
      return api.createConsultation({ patient_id: id, ...payload });
    },
    onSuccess: () => {
      toast.show('Atendimento salvo.');
      setConsultModal(null);
      void qc.invalidateQueries({ queryKey: ['consultations', id] });
      void qc.invalidateQueries({ queryKey: ['patient', id] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao salvar atendimento.'),
  });

  const removeConsultation = useMutation({
    mutationFn: (cid: string) => api.deleteConsultation(cid),
    onSuccess: () => {
      toast.show('Atendimento excluído.');
      void qc.invalidateQueries({ queryKey: ['consultations', id] });
      void qc.invalidateQueries({ queryKey: ['patient', id] });
    },
  });

  const removeCalculation = useMutation({
    mutationFn: (calcId: string) => api.deleteCalculation(calcId),
    onSuccess: () => {
      toast.show('Cálculo excluído.');
      void qc.invalidateQueries({ queryKey: ['calculations', id] });
      void qc.invalidateQueries({ queryKey: ['patient', id] });
    },
  });

  const uploadAttachment = useMutation({
    mutationFn: (body: { name: string; mime_type: string | null; content_base64: string }) =>
      api.uploadAttachment(id, body),
    onSuccess: () => {
      toast.show('Arquivo anexado.');
      void qc.invalidateQueries({ queryKey: ['attachments', id] });
      void qc.invalidateQueries({ queryKey: ['patient', id] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao enviar arquivo.'),
  });

  const removeAttachment = useMutation({
    mutationFn: (attId: string) => api.deleteAttachment(attId),
    onSuccess: () => {
      toast.show('Anexo excluído.');
      void qc.invalidateQueries({ queryKey: ['attachments', id] });
      void qc.invalidateQueries({ queryKey: ['patient', id] });
    },
  });

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      toast.error('Arquivo maior que 10 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      uploadAttachment.mutate({ name: file.name, mime_type: file.type || null, content_base64: base64 });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const saveConsentMutation = useMutation({
    mutationFn: () =>
      api.savePatientConsent(id, {
        legal_basis: legalBasis,
        status: consentStatus,
        guardian_name: guardianName.trim() || null,
        guardian_cpf: guardianCpf.trim() || null,
        purpose: consentPurpose.trim() || null,
        notes: consentNotes.trim() || null,
      }),
    onSuccess: () => {
      toast.show('Registro LGPD do paciente salvo.');
      void qc.invalidateQueries({ queryKey: ['patient-lgpd', id] });
      void qc.invalidateQueries({ queryKey: ['lgpd-overview'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Não foi possível salvar a base legal.'),
  });

  const exportPatientDossier = useMutation({
    mutationFn: () => api.exportPatientLgpd(id),
    onSuccess: (res) => {
      const safeName = (data?.patient.name ?? 'paciente')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      downloadTextFile(
        `portabilidade-lgpd-${safeName || id.slice(0, 8)}.json`,
        JSON.stringify(res.dossier, null, 2),
      );
      toast.show('Pacote de portabilidade (JSON) gerado com sucesso.');
      void qc.invalidateQueries({ queryKey: ['patient-lgpd', id] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao exportar dados do titular.'),
  });

  const anonymizeMutation = useMutation({
    mutationFn: () => api.anonymizePatientLgpd(id),
    onSuccess: (res) => {
      toast.show(
        `Paciente anonimizado (${res.anonymizedName}). ${res.deletedAttachments} anexo(s) removido(s).`,
      );
      setAnonymizeModal(false);
      setAnonymizeConfirmText('');
      setCpfRevealed(false);
      void qc.invalidateQueries({ queryKey: ['patient', id] });
      void qc.invalidateQueries({ queryKey: ['patient-lgpd', id] });
      void qc.invalidateQueries({ queryKey: ['patients'] });
      void qc.invalidateQueries({ queryKey: ['attachments', id] });
      void qc.invalidateQueries({ queryKey: ['lgpd-overview'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao anonimizar paciente.'),
  });

  const handleToggleCpf = async () => {
    if (cpfRevealed) {
      setCpfRevealed(false);
      return;
    }
    try {
      await api.revealPatientCpf(id);
      setCpfRevealed(true);
      void qc.invalidateQueries({ queryKey: ['patient-lgpd', id] });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Não foi possível registrar o acesso ao CPF.');
    }
  };

  const handlePrintTcle = () => {
    if (!data) return;
    const prof = settingsData?.settings.profile;
    const html = buildPatientTcleHtml({
      patient: data.patient,
      consent: lgpdConsentData?.consent ?? null,
      professionalName: prof?.name || user?.name || 'Nutricionista',
      professionalCrn: prof?.crn_number ? `${prof.crn_number}${prof.crn_state ? ` / ${prof.crn_state}` : ''}` : null,
      clinicName: user?.clinic_name || null,
      dpoEmail: authLgpd?.dpoEmail || null,
      retentionYears: authLgpd?.retentionYears ?? 20,
    });
    printHtmlDocument(html);
  };

  const handlePrintPdf = () => {
    if (!data) return;
    const html = buildPatientReportHtml({
      patient: data.patient,
      consultations: consultationsData?.consultations ?? [],
      calculations: calculationsData?.calculations ?? [],
      profile: settingsData?.settings.profile ?? { name: '', crn_number: '', crn_state: '', specialty: '' },
    });
    printHtmlDocument(html);
  };

  if (isLoading) return <div className="card muted small">Carregando ficha…</div>;
  if (!data) {
    return (
      <div className="card">
        <h1>Paciente não encontrado</h1>
        <Link to="/pacientes" className="btn btn-primary">
          Voltar para pacientes
        </Link>
      </div>
    );
  }

  const { patient, counts, latestMeasurements } = data;
  const activeMeasure = MEASURES.find((m) => m.key === measureField)!;

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="hero">
        <div className="row" style={{ gap: 14 }}>
          <span
            className="avatar"
            style={{ width: 52, height: 52, fontSize: 18, background: 'rgba(255,255,255,0.2)', color: '#fff' }}
          >
            {initials(patient.name)}
          </span>
          <div>
            <Link
              to="/pacientes"
              style={{ color: 'inherit', opacity: 0.9, fontSize: 13, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              <IoArrowBackOutline size={14} /> Pacientes
            </Link>
            <h1>{patient.name}</h1>
            <div className="hero-sub">
              {formatAge(patient.birth_date)} · {patient.sex === 'female' ? 'Feminino' : 'Masculino'} · nasc.{' '}
              {formatDate(patient.birth_date)}
            </div>
          </div>
        </div>
        <div className="row">
          <button
            type="button"
            className="btn btn-sm"
            style={{ background: 'rgba(255,255,255,0.2)', color: '#fff' }}
            onClick={handlePrintPdf}
          >
            <IoPrintOutline size={16} /> Imprimir / PDF
          </button>
          <button
            type="button"
            className="btn btn-sm"
            style={{ background: 'rgba(255,255,255,0.2)', color: '#fff' }}
            onClick={openEdit}
          >
            <IoCreateOutline size={16} /> Editar
          </button>
        </div>
      </div>

      {/* Ações rápidas do paciente */}
      <div className="row">
        <button type="button" className="btn btn-primary btn-sm" onClick={() => openConsultation('new')}>
          <IoAddOutline size={16} /> Novo atendimento
        </button>
        <Link to={`/calculadoras?patientId=${patient.id}`} className="btn btn-soft btn-sm">
          <IoCalculatorOutline size={16} /> Calcular para este paciente
        </Link>
        <Link to={`/planos?novo=1&patientId=${patient.id}`} className="btn btn-soft btn-sm">
          <IoRestaurantOutline size={16} /> Novo plano alimentar
        </Link>
      </div>

      <div className="tabs">
        <button type="button" className={`tab ${tab === 'resumo' ? 'active' : ''}`} onClick={() => setTab('resumo')}>
          Resumo e evolução
        </button>
        <button
          type="button"
          className={`tab ${tab === 'atendimentos' ? 'active' : ''}`}
          onClick={() => setTab('atendimentos')}
        >
          Atendimentos ({counts.consultations})
        </button>
        <button
          type="button"
          className={`tab ${tab === 'calculos' ? 'active' : ''}`}
          onClick={() => setTab('calculos')}
        >
          Cálculos ({counts.calculations})
        </button>
        <button type="button" className={`tab ${tab === 'planos' ? 'active' : ''}`} onClick={() => setTab('planos')}>
          Planos ({counts.mealPlans})
        </button>
        <button type="button" className={`tab ${tab === 'anexos' ? 'active' : ''}`} onClick={() => setTab('anexos')}>
          Anexos ({counts.attachments})
        </button>
        <button type="button" className={`tab ${tab === 'lgpd' ? 'active' : ''}`} onClick={() => setTab('lgpd')}>
          Privacidade e LGPD
        </button>
      </div>

      {/* ── RESUMO ─────────────────────────────────────────────────────── */}
      {tab === 'resumo' && (
        <div className="stack">
          <div className="card">
            <div className="card-title">Últimas medidas</div>
            <div className="grid-4">
              {MEASURES.map((m) => {
                const v = latestMeasurements[m.key];
                return (
                  <div key={m.key} style={{ padding: 12, borderRadius: 12, background: 'var(--surface-alt)' }}>
                    <div className="overline">{m.label}</div>
                    <div style={{ fontSize: 20, fontWeight: 900, marginTop: 4 }} className="tabular">
                      {v != null ? `${formatNumber(v)} ${m.unit}` : '—'}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="card stack">
            <div className="row-between">
              <div className="card-title" style={{ margin: 0 }}>
                Evolução antropométrica
              </div>
              <div className="chips">
                {MEASURES.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    className={`chip ${measureField === m.key ? 'selected' : ''}`}
                    onClick={() => setMeasureField(m.key)}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
            <EvolutionChart
              series={evolution?.series ?? []}
              unit={activeMeasure.unit}
              label={activeMeasure.label}
            />
          </div>

          <div className="card stack">
            <div className="card-title">Dados cadastrais</div>
            <div className="grid-2 small">
              <div>
                <strong>Telefone:</strong> {patient.phone || '—'}
              </div>
              <div>
                <strong>E-mail:</strong> {patient.email || '—'}
              </div>
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <span>
                  <strong>CPF:</strong>{' '}
                  <span className="tabular">
                    {patient.cpf ? (cpfRevealed ? patient.cpf : maskCpf(patient.cpf)) : '—'}
                  </span>
                </span>
                {patient.cpf && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={handleToggleCpf}
                    style={{ padding: '4px 10px', minHeight: 30, fontSize: 12 }}
                  >
                    {cpfRevealed ? <IoEyeOffOutline size={14} /> : <IoEyeOutline size={14} />}
                    <span>{cpfRevealed ? 'Ocultar CPF' : 'Revelar CPF'}</span>
                  </button>
                )}
              </div>
              <div>
                <strong>Cadastro:</strong> {formatDate(patient.created_at)}
              </div>
            </div>
            {patient.notes && (
              <div>
                <div className="overline">Observações</div>
                <p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap' }}>{patient.notes}</p>
              </div>
            )}
            <div style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
              <button
                type="button"
                className="btn btn-danger-soft btn-sm"
                onClick={() => {
                  if (window.confirm(`Excluir ${patient.name} e todos os seus atendimentos, cálculos e planos?`)) {
                    deletePatient.mutate();
                  }
                }}
              >
                <IoTrashOutline size={15} /> Excluir paciente
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── ATENDIMENTOS ───────────────────────────────────────────────── */}
      {tab === 'atendimentos' && (
        <div className="stack">
          {(consultationsData?.consultations ?? []).length === 0 ? (
            <EmptyState
              title="Nenhum atendimento registrado"
              description="Registre consultas com peso, estatura e conduta para acompanhar a evolução e preencher calculadoras automaticamente."
              action={
                <button type="button" className="btn btn-primary" onClick={() => openConsultation('new')}>
                  <IoAddOutline size={18} /> Registrar atendimento
                </button>
              }
            />
          ) : (
            (consultationsData?.consultations ?? []).map((c) => (
              <div key={c.id} className="card stack">
                <div className="row-between">
                  <div className="row">
                    <span className="badge badge-primary">{KIND_LABELS[c.kind]}</span>
                    <strong>{formatDateTime(c.occurred_at)}</strong>
                  </div>
                  <div className="row">
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => openConsultation(c)}>
                      Editar
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger-soft btn-sm"
                      onClick={() => {
                        if (window.confirm('Excluir este atendimento?')) removeConsultation.mutate(c.id);
                      }}
                    >
                      Excluir
                    </button>
                  </div>
                </div>
                <div className="chips">
                  {c.weight_kg != null && <span className="badge badge-neutral">Peso: {formatNumber(c.weight_kg)} kg</span>}
                  {c.height_cm != null && <span className="badge badge-neutral">Estatura: {formatNumber(c.height_cm)} cm</span>}
                  {c.waist_cm != null && <span className="badge badge-neutral">Cintura: {formatNumber(c.waist_cm)} cm</span>}
                  {c.hip_cm != null && <span className="badge badge-neutral">Quadril: {formatNumber(c.hip_cm)} cm</span>}
                  {c.head_circumference_cm != null && (
                    <span className="badge badge-neutral">PC: {formatNumber(c.head_circumference_cm)} cm</span>
                  )}
                </div>
                {c.complaint && (
                  <div className="small">
                    <strong>Motivo:</strong> {c.complaint}
                  </div>
                )}
                {c.notes && (
                  <div className="small" style={{ whiteSpace: 'pre-wrap' }}>
                    <strong>Evolução:</strong> {c.notes}
                  </div>
                )}
                {c.plan && (
                  <div className="small" style={{ whiteSpace: 'pre-wrap' }}>
                    <strong>Conduta:</strong> {c.plan}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* ── CÁLCULOS ───────────────────────────────────────────────────── */}
      {tab === 'calculos' && (
        <div className="stack">
          {(calculationsData?.calculations ?? []).length === 0 ? (
            <EmptyState
              title="Nenhum cálculo salvo"
              description="Abra uma calculadora com este paciente selecionado para preencher automaticamente e salvar na ficha."
              action={
                <Link to={`/calculadoras?patientId=${patient.id}`} className="btn btn-primary">
                  <IoCalculatorOutline size={18} /> Abrir calculadoras
                </Link>
              }
            />
          ) : (
            (calculationsData?.calculations ?? []).map((calc) => {
              const tone = calc.classification ? classificationTone(calc.classification) : 'neutral';
              return (
                <div key={calc.id} className="card stack">
                  <div className="row-between">
                    <div>
                      <Link to={`/calculadora/${calc.calculator_slug}?patientId=${patient.id}`} style={{ fontWeight: 900 }}>
                        {calc.calculator_name}
                      </Link>
                      <div className="muted small">
                        {formatDateTime(calc.created_at)} · fórmula {calc.formula_version}
                      </div>
                    </div>
                    <div className="row">
                      {calc.classification && (
                        <span className={`badge badge-${tone}`}>{classificationLabel(calc.classification)}</span>
                      )}
                      <button
                        type="button"
                        className="btn btn-danger-soft btn-sm"
                        onClick={() => {
                          if (window.confirm('Excluir este cálculo?')) removeCalculation.mutate(calc.id);
                        }}
                      >
                        <IoTrashOutline size={15} />
                      </button>
                    </div>
                  </div>
                  <div className="chips">
                    {Object.entries(calc.values).map(([k, v]) => (
                      <span key={k} className="badge badge-neutral tabular">
                        {fieldLabel(k)}: {formatFieldValue(k, v)}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ── PLANOS ─────────────────────────────────────────────────────── */}
      {tab === 'planos' && (
        <div className="stack">
          {(mealPlansData?.mealPlans ?? []).length === 0 ? (
            <EmptyState
              title="Nenhum plano alimentar ou recordatório"
              action={
                <Link to={`/planos?novo=1&patientId=${patient.id}`} className="btn btn-primary">
                  <IoRestaurantOutline size={18} /> Criar plano alimentar
                </Link>
              }
            />
          ) : (
            (mealPlansData?.mealPlans ?? []).map((mp) => (
              <Link key={mp.id} to={`/plano/${mp.id}`} className="list-item">
                <div>
                  <div className="row">
                    <strong>{mp.title}</strong>
                    <span className="badge badge-primary">
                      {mp.kind === 'plano' ? 'Plano' : 'Recordatório 24h'}
                    </span>
                  </div>
                  <div className="muted small">
                    {mp.item_count} alimentos
                    {mp.target_kcal ? ` · meta ${formatNumber(Math.round(mp.target_kcal))} kcal` : ''}
                  </div>
                </div>
                <span className="badge badge-neutral">Abrir →</span>
              </Link>
            ))
          )}
        </div>
      )}

      {/* ── ANEXOS ─────────────────────────────────────────────────────── */}
      {tab === 'anexos' && (
        <div className="stack">
          <div className="card row-between">
            <div>
              <strong>Enviar exame, foto ou PDF</strong>
              <div className="muted small">Até 10 MB por arquivo. Entra automaticamente no backup cifrado.</div>
            </div>
            <label className="btn btn-primary" style={{ cursor: 'pointer' }}>
              <IoAttachOutline size={18} />
              <span>{uploadAttachment.isPending ? 'Enviando…' : 'Escolher arquivo'}</span>
              <input type="file" hidden onChange={handleFileChange} disabled={uploadAttachment.isPending} />
            </label>
          </div>

          {(attachmentsData?.attachments ?? []).length === 0 ? (
            <EmptyState title="Nenhum anexo nesta ficha" />
          ) : (
            (attachmentsData?.attachments ?? []).map((att) => (
              <div key={att.id} className="list-item">
                <div>
                  <div style={{ fontWeight: 800 }}>{att.name}</div>
                  <div className="muted small">
                    {formatBytes(att.size_bytes)} · {formatDateTime(att.created_at)}
                  </div>
                </div>
                <div className="row">
                  <a href={`/api/attachments/${att.id}/content`} className="btn btn-soft btn-sm">
                    <IoDownloadOutline size={15} /> Baixar
                  </a>
                  <button
                    type="button"
                    className="btn btn-danger-soft btn-sm"
                    onClick={() => {
                      if (window.confirm(`Excluir ${att.name}?`)) removeAttachment.mutate(att.id);
                    }}
                  >
                    <IoTrashOutline size={15} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ── PRIVACIDADE E LGPD ─────────────────────────────────────────── */}
      {tab === 'lgpd' && (
        <div className="stack">
          {isMinorBirthDate(patient.birth_date) && (
            <div className="callout callout-warning" role="note">
              <div>
                <strong>Art. 14 da LGPD — Paciente menor de 18 anos:</strong> o tratamento de dados sensíveis de saúde
                de crianças e adolescentes exige consentimento específico e em destaque de pelo menos um dos pais ou do
                responsável legal.
              </div>
            </div>
          )}

          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              saveConsentMutation.mutate();
            }}
            className="card stack"
          >
            <div className="row-between" style={{ gap: 10, flexWrap: 'wrap' }}>
              <div>
                <div className="card-title" style={{ margin: 0 }}>
                  Base legal e consentimento do titular
                </div>
                <div className="muted small">
                  Versão do termo clínico: <span className="mono">{lgpdConsentData?.termVersion ?? '2026-04-tcle-v1'}</span>
                  {lgpdConsentData?.consent?.updated_at
                    ? ` · Atualizado em ${formatDateTimeBr(lgpdConsentData.consent.updated_at)}`
                    : ' · Ainda não formalizado'}
                </div>
              </div>
              {lgpdConsentData?.consent && (
                <span
                  className={`lgpd-status-text ${
                    lgpdConsentData.consent.status === 'ativo'
                      ? 'lgpd-status-ok'
                      : lgpdConsentData.consent.status === 'revogado'
                        ? 'lgpd-status-danger'
                        : 'lgpd-status-warn'
                  }`}
                >
                  {CONSENT_STATUS_LABELS[lgpdConsentData.consent.status]}
                </span>
              )}
            </div>

            {lgpdLoading ? (
              <div className="muted small">Carregando registro LGPD…</div>
            ) : (
              <>
                <div className="grid-2">
                  <div className="field">
                    <label htmlFor="lgpd-basis">Base legal principal (Art. 7º / Art. 11)</label>
                    <select
                      id="lgpd-basis"
                      className="select"
                      value={legalBasis}
                      onChange={(e) => setLegalBasis(e.target.value as LegalBasis)}
                    >
                      {LEGAL_BASIS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="field">
                    <label htmlFor="lgpd-status">Status do termo / ciência</label>
                    <select
                      id="lgpd-status"
                      className="select"
                      value={consentStatus}
                      onChange={(e) => setConsentStatus(e.target.value as ConsentStatus)}
                    >
                      <option value="ativo">Regular / Ativo</option>
                      <option value="pendente">Pendente de coleta</option>
                      <option value="revogado">Revogado pelo titular</option>
                    </select>
                  </div>
                </div>

                {isMinorBirthDate(patient.birth_date) && (
                  <div className="grid-2">
                    <div className="field">
                      <label htmlFor="lgpd-guardian-name">Nome do responsável legal *</label>
                      <input
                        id="lgpd-guardian-name"
                        className="input"
                        required={consentStatus === 'ativo'}
                        value={guardianName}
                        onChange={(e) => setGuardianName(e.target.value)}
                        placeholder="Pai, mãe ou responsável legal"
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="lgpd-guardian-cpf">CPF do responsável (opcional)</label>
                      <input
                        id="lgpd-guardian-cpf"
                        className="input"
                        value={guardianCpf}
                        onChange={(e) => setGuardianCpf(e.target.value)}
                        placeholder="000.000.000-00"
                      />
                    </div>
                  </div>
                )}

                <div className="field">
                  <label htmlFor="lgpd-purpose">Finalidade clínica informada ao paciente</label>
                  <input
                    id="lgpd-purpose"
                    className="input"
                    value={consentPurpose}
                    onChange={(e) => setConsentPurpose(e.target.value)}
                    placeholder="Avaliação antropométrica, plano alimentar e acompanhamento nutricional"
                  />
                </div>

                <div className="field">
                  <label htmlFor="lgpd-notes">Observações de privacidade (ex.: data de assinatura física do TCLE)</label>
                  <textarea
                    id="lgpd-notes"
                    className="textarea"
                    rows={2}
                    value={consentNotes}
                    onChange={(e) => setConsentNotes(e.target.value)}
                    placeholder="Ex.: TCLE assinado presencialmente na primeira consulta."
                  />
                </div>

                <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <button type="submit" className="btn btn-primary btn-sm" disabled={saveConsentMutation.isPending}>
                    <IoShieldCheckmarkOutline size={16} />
                    <span>{saveConsentMutation.isPending ? 'Salvando…' : 'Salvar registro LGPD'}</span>
                  </button>
                  <button type="button" className="btn btn-outline btn-sm" onClick={handlePrintTcle}>
                    <IoPrintOutline size={16} />
                    <span>Imprimir TCLE (LGPD)</span>
                  </button>
                </div>
              </>
            )}
          </form>

          <div className="card stack">
            <div className="card-title" style={{ margin: 0 }}>
              Direitos do titular (Art. 18 da LGPD)
            </div>
            <p className="muted small" style={{ margin: 0 }}>
              Atenda solicitações de portabilidade ou anonimização diretamente a partir do prontuário. A anonimização
              remove nome, CPF, telefone, e-mail, observações e anexos de forma irreversível, preservando apenas a
              série antropométrica desidentificada (Art. 12).
            </p>
            <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-soft btn-sm"
                onClick={() => exportPatientDossier.mutate()}
                disabled={exportPatientDossier.isPending}
              >
                <IoDownloadOutline size={16} />
                <span>
                  {exportPatientDossier.isPending ? 'Exportando…' : 'Exportar dados do titular (JSON)'}
                </span>
              </button>
              <button
                type="button"
                className="btn btn-danger-soft btn-sm"
                onClick={() => {
                  setAnonymizeConfirmText('');
                  setAnonymizeModal(true);
                }}
              >
                <IoTrashOutline size={15} />
                <span>Anonimizar dados pessoais</span>
              </button>
            </div>
          </div>

          <div className="card stack">
            <div className="card-title" style={{ margin: 0 }}>
              Trilha de auditoria deste prontuário
            </div>
            {(lgpdConsentData?.logs ?? []).length === 0 ? (
              <div className="muted small">Nenhum evento LGPD registrado ainda para este paciente.</div>
            ) : (
              <div className="stack" style={{ gap: 8 }}>
                {lgpdConsentData!.logs.map((log) => (
                  <div key={log.id} className="lgpd-audit-row">
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 13 }}>{log.summary}</div>
                      <div className="subtle small mono">{log.action}</div>
                    </div>
                    <div className="muted small mono">{formatDateTimeBr(log.created_at)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Confirmação de Anonimização Irreversível (Art. 12 e Art. 18, IV) */}
      <Modal
        open={anonymizeModal}
        title="Anonimizar dados pessoais do paciente"
        onClose={() => setAnonymizeModal(false)}
      >
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            if (anonymizeConfirmText.trim().toUpperCase() !== 'ANONIMIZAR') return;
            anonymizeMutation.mutate();
          }}
          className="stack"
        >
          <div className="callout callout-danger small">
            <div>
              <strong>Ação irreversível (Art. 12 e Art. 18, IV da LGPD):</strong> o nome de{' '}
              <strong>{patient.name}</strong> será substituído por um código anônimo; CPF, telefone, e-mail,
              observações textuais e arquivos anexados serão apagados permanentemente. Apenas medidas numéricas e
              cálculos ficam mantidos sem vínculo civil.
            </div>
          </div>
          <div className="field">
            <label htmlFor="anon-confirm">Digite ANONIMIZAR para confirmar</label>
            <input
              id="anon-confirm"
              className="input"
              required
              value={anonymizeConfirmText}
              onChange={(e) => setAnonymizeConfirmText(e.target.value)}
              placeholder="ANONIMIZAR"
            />
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-outline" onClick={() => setAnonymizeModal(false)}>
              Cancelar
            </button>
            <button
              type="submit"
              className="btn btn-danger"
              disabled={
                anonymizeMutation.isPending || anonymizeConfirmText.trim().toUpperCase() !== 'ANONIMIZAR'
              }
            >
              {anonymizeMutation.isPending ? 'Anonimizando…' : 'Confirmar anonimização'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Editar paciente */}
      <Modal open={editModal} title="Editar paciente" onClose={() => setEditModal(false)}>
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            updatePatient.mutate();
          }}
          className="stack"
        >
          <div className="field">
            <label>Nome completo *</label>
            <input className="input" required value={pName} onChange={(e) => setPName(e.target.value)} />
          </div>
          <div className="grid-2">
            <div className="field">
              <label>Nascimento *</label>
              <input className="input" type="date" required value={pBirth} onChange={(e) => setPBirth(e.target.value)} />
            </div>
            <div className="field">
              <label>Sexo *</label>
              <div className="chips">
                <button type="button" className={`chip ${pSex === 'female' ? 'selected' : ''}`} onClick={() => setPSex('female')}>
                  Feminino
                </button>
                <button type="button" className={`chip ${pSex === 'male' ? 'selected' : ''}`} onClick={() => setPSex('male')}>
                  Masculino
                </button>
              </div>
            </div>
          </div>
          <div className="grid-2">
            <div className="field">
              <label>Telefone</label>
              <input className="input" value={pPhone} onChange={(e) => setPPhone(e.target.value)} />
            </div>
            <div className="field">
              <label>E-mail</label>
              <input className="input" type="email" value={pEmail} onChange={(e) => setPEmail(e.target.value)} />
            </div>
          </div>
          <div className="field">
            <label>CPF</label>
            <input className="input" value={pCpf} onChange={(e) => setPCpf(e.target.value)} />
          </div>
          <div className="field">
            <label>Observações</label>
            <textarea className="textarea" value={pNotes} onChange={(e) => setPNotes(e.target.value)} />
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-outline" onClick={() => setEditModal(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={updatePatient.isPending}>
              Salvar
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Atendimento */}
      <Modal
        open={consultModal !== null}
        title={consultModal === 'new' ? 'Novo atendimento' : 'Editar atendimento'}
        onClose={() => setConsultModal(null)}
      >
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            saveConsultation.mutate();
          }}
          className="stack"
        >
          <div className="grid-2">
            <div className="field">
              <label>Data e hora *</label>
              <input
                className="input"
                type="datetime-local"
                required
                value={cDate}
                onChange={(e) => setCDate(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Tipo</label>
              <select className="select" value={cKind} onChange={(e) => setCKind(e.target.value as ConsultationKind)}>
                <option value="consulta">Consulta</option>
                <option value="retorno">Retorno</option>
                <option value="avaliacao">Avaliação</option>
              </select>
            </div>
          </div>

          <div className="grid-3">
            <div className="field">
              <label>Peso (kg)</label>
              <input className="input" inputMode="decimal" value={cWeight} onChange={(e) => setCWeight(e.target.value)} />
            </div>
            <div className="field">
              <label>Estatura (cm)</label>
              <input className="input" inputMode="decimal" value={cHeight} onChange={(e) => setCHeight(e.target.value)} />
            </div>
            <div className="field">
              <label>Cintura (cm)</label>
              <input className="input" inputMode="decimal" value={cWaist} onChange={(e) => setCWaist(e.target.value)} />
            </div>
            <div className="field">
              <label>Quadril (cm)</label>
              <input className="input" inputMode="decimal" value={cHip} onChange={(e) => setCHip(e.target.value)} />
            </div>
            <div className="field">
              <label>Perím. cefálico (cm)</label>
              <input className="input" inputMode="decimal" value={cHead} onChange={(e) => setCHead(e.target.value)} />
            </div>
          </div>

          <div className="field">
            <label>Motivo / queixa principal</label>
            <input className="input" value={cComplaint} onChange={(e) => setCComplaint(e.target.value)} />
          </div>
          <div className="field">
            <label>Evolução clínica</label>
            <textarea className="textarea" value={cNotes} onChange={(e) => setCNotes(e.target.value)} />
          </div>
          <div className="field">
            <label>Conduta / plano</label>
            <textarea className="textarea" value={cPlan} onChange={(e) => setCPlan(e.target.value)} />
          </div>

          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-outline" onClick={() => setConsultModal(null)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={saveConsultation.isPending}>
              {saveConsultation.isPending ? 'Salvando…' : 'Salvar atendimento'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
