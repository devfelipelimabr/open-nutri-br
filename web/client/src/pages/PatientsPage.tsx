import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { IoPersonAddOutline, IoSearchOutline } from 'react-icons/io5';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { Sex } from '@mobile/data/models';
import { formatAge, formatDate, initials } from '@mobile/lib/format';
import { EmptyState, Modal, toast } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { isMinorBirthDate } from '../lib/lgpdHelpers';

export function PatientsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(searchParams.get('novo') === '1');
  const navigate = useNavigate();
  const qc = useQueryClient();

  useEffect(() => {
    if (searchParams.get('novo') === '1') {
      setModalOpen(true);
      searchParams.delete('novo');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const { data, isLoading } = useQuery({
    queryKey: ['patients', search],
    queryFn: () => api.listPatients(search),
  });

  const [name, setName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [sex, setSex] = useState<Sex>('female');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [cpf, setCpf] = useState('');
  const [notes, setNotes] = useState('');

  const createPatient = useMutation({
    mutationFn: () =>
      api.createPatient({
        name,
        birth_date: birthDate,
        sex,
        phone: phone || null,
        email: email || null,
        cpf: cpf || null,
        notes: notes || null,
      }),
    onSuccess: (res) => {
      toast.show('Paciente cadastrado.');
      setModalOpen(false);
      setName('');
      setBirthDate('');
      setPhone('');
      setEmail('');
      setCpf('');
      setNotes('');
      void qc.invalidateQueries({ queryKey: ['patients'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      navigate(`/paciente/${res.id}`);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao cadastrar paciente.'),
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    createPatient.mutate();
  };

  const patients = data?.patients ?? [];

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-header">
        <div>
          <h1>Pacientes</h1>
          <p>Fichas clínicas, atendimentos, evolução, cálculos, planos e anexos.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setModalOpen(true)}>
          <IoPersonAddOutline size={18} /> Novo paciente
        </button>
      </div>

      <div className="card">
        <div style={{ position: 'relative' }}>
          <IoSearchOutline
            size={18}
            style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-subtle)' }}
          />
          <input
            type="search"
            className="input"
            style={{ paddingLeft: 38 }}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar paciente por nome..."
            aria-label="Buscar paciente"
          />
        </div>
      </div>

      {isLoading ? (
        <div className="card muted small">Carregando pacientes…</div>
      ) : patients.length === 0 ? (
        <EmptyState
          title={search ? 'Nenhum paciente encontrado' : 'Nenhum paciente cadastrado'}
          description={
            search
              ? 'Verifique a grafia ou limpe o campo de busca.'
              : 'Cadastre seu primeiro paciente para registrar atendimentos, evoluções e planos alimentares.'
          }
          action={
            !search && (
              <button type="button" className="btn btn-primary" onClick={() => setModalOpen(true)}>
                <IoPersonAddOutline size={18} /> Cadastrar paciente
              </button>
            )
          }
        />
      ) : (
        <div className="stack">
          {patients.map((p) => (
            <Link key={p.id} to={`/paciente/${p.id}`} className="list-item">
              <div className="row">
                <span className="avatar">{initials(p.name)}</span>
                <div>
                  <div style={{ fontWeight: 800 }}>{p.name}</div>
                  <div className="muted small">
                    {formatAge(p.birth_date)} · {p.sex === 'female' ? 'Feminino' : 'Masculino'} · nasc.{' '}
                    {formatDate(p.birth_date)}
                  </div>
                </div>
              </div>
              <span className="badge badge-neutral">Abrir ficha →</span>
            </Link>
          ))}
        </div>
      )}

      <Modal open={modalOpen} title="Novo paciente" onClose={() => setModalOpen(false)}>
        <form onSubmit={onSubmit} className="stack">
          <div className="field">
            <label htmlFor="p-name">Nome completo *</label>
            <input
              id="p-name"
              className="input"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="grid-2">
            <div className="field">
              <label htmlFor="p-birth">Data de nascimento *</label>
              <input
                id="p-birth"
                className="input"
                type="date"
                required
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Sexo biológico *</label>
              <div className="chips">
                <button
                  type="button"
                  className={`chip ${sex === 'female' ? 'selected' : ''}`}
                  onClick={() => setSex('female')}
                >
                  Feminino
                </button>
                <button
                  type="button"
                  className={`chip ${sex === 'male' ? 'selected' : ''}`}
                  onClick={() => setSex('male')}
                >
                  Masculino
                </button>
              </div>
            </div>
          </div>

          {isMinorBirthDate(birthDate) && (
            <div className="callout callout-info small" role="note">
              <div>
                <strong>Paciente menor de 18 anos (Art. 14 da LGPD):</strong> após salvar o cadastro, abra a aba{' '}
                <strong>Privacidade e LGPD</strong> da ficha para registrar o nome do responsável legal e imprimir o
                TCLE.
              </div>
            </div>
          )}

          <div className="grid-2">
            <div className="field">
              <label htmlFor="p-phone">Telefone</label>
              <input id="p-phone" className="input" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="p-email">E-mail</label>
              <input
                id="p-email"
                className="input"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="p-cpf">CPF (opcional)</label>
            <input id="p-cpf" className="input" value={cpf} onChange={(e) => setCpf(e.target.value)} />
          </div>

          <div className="field">
            <label htmlFor="p-notes">Observações clínicas</label>
            <textarea
              id="p-notes"
              className="textarea"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Alergias, diagnósticos, objetivos…"
            />
          </div>

          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-outline" onClick={() => setModalOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={createPatient.isPending}>
              {createPatient.isPending ? 'Salvando…' : 'Salvar paciente'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
