import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { openCookiePreferences } from '../components/CookieNotice';
import { api, ApiError, type DsarRequestType, type DsarRequesterRole } from '../lib/api';
import { useAuth } from '../lib/auth';
import { DSAR_ROLE_OPTIONS, DSAR_TYPE_OPTIONS, formatDsarDeadline } from '../lib/lgpdHelpers';

export function PrivacyPolicyPage() {
  const { user } = useAuth();
  const policyQuery = useQuery({
    queryKey: ['lgpd', 'policy-info'],
    queryFn: api.lgpdPolicyInfo,
    staleTime: 5 * 60_000,
  });

  const policy = policyQuery.data;

  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [role, setRole] = useState<DsarRequesterRole>(user ? 'nutricionista' : 'paciente');
  const [requestType, setRequestType] = useState<DsarRequestType>('confirmacao_acesso');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ protocolCode: string; dueAt: string } | null>(null);

  const handleSubmitDsar = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      const res = await api.submitLgpdRequest({
        name: name.trim(),
        email: email.trim(),
        role,
        requestType,
        details: details.trim(),
      });
      setReceipt({ protocolCode: res.protocolCode, dueAt: res.dueAt });
      setDetails('');
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : 'Não foi possível registrar sua solicitação agora. Tente novamente.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="legal-page">
      <header className="legal-header">
        <div className="legal-container legal-header-inner">
          <Link to="/" className="lp-brand">
            NutriVínculo
          </Link>
          <nav className="legal-nav" aria-label="Navegação de documentos legais">
            <Link to="/privacidade" className="legal-nav-link active">
              Privacidade
            </Link>
            <Link to="/termos" className="legal-nav-link">
              Termos e DPA
            </Link>
            <Link to={user ? '/' : '/entrar'} className="btn btn-outline btn-sm">
              {user ? 'Voltar ao painel' : 'Entrar'}
            </Link>
          </nav>
        </div>
      </header>

      <main className="legal-container legal-main">
        <div className="legal-hero">
          <p className="lp-kicker">Lei nº 13.709/2018 · Transparência e Proteção de Dados</p>
          <h1 className="legal-h1">Política de Privacidade e Adequação à LGPD</h1>
          <p className="legal-meta">
            Versão vigente: <strong className="mono">{policy?.privacyPolicyVersion ?? '2026-04-v1'}</strong>
            {' · '}
            Retenção clínica de referência: <strong className="mono">{policy?.retentionYears ?? 20} anos</strong>
            {' · '}
            Sem cookies de rastreamento ou publicidade
          </p>
        </div>

        <div className="legal-grid">
          <article className="legal-content">
            <section className="legal-section">
              <h2>1. Papéis no Tratamento de Dados (Controlador e Operador)</h2>
              <p>
                O <strong>NutriVínculo</strong> foi projetado especificamente para o atendimento nutricional brasileiro
                e separa claramente as responsabilidades definidas pela LGPD:
              </p>
              <ul>
                <li>
                  <strong>Dados cadastrais da conta do nutricionista:</strong> o NutriVínculo atua como{' '}
                  <strong>Controlador</strong> (Art. 5º, VI) para autenticação, provisionamento do subdomínio,
                  segurança de sessões e suporte técnico.
                </li>
                <li>
                  <strong>Prontuários e dados sensíveis de saúde dos pacientes (Art. 5º, II e Art. 11):</strong> o(a)
                  nutricionista ou clínica titular da conta atua como <strong>Controlador(a)</strong>, decidindo a
                  finalidade clínica e a base legal de cada atendimento. O NutriVínculo atua exclusivamente como{' '}
                  <strong>Operador</strong> de infraestrutura técnica (Art. 39), mantendo cada consultório em um banco
                  de dados SQLite dedicado e fisicamente isolado.
                </li>
              </ul>
            </section>

            <section className="legal-section">
              <h2>2. Categorias de Dados e Bases Legais (Art. 7º e Art. 11)</h2>
              <div className="legal-table-wrap">
                <table className="legal-table">
                  <thead>
                    <tr>
                      <th>Categoria</th>
                      <th>Exemplos</th>
                      <th>Base legal LGPD</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Conta do nutricionista</td>
                      <td>Nome, e-mail, clínica, subdomínio, hash de senha ou ID Google</td>
                      <td>Execução de contrato (Art. 7º, V)</td>
                    </tr>
                    <tr>
                      <td>Prontuário e dados de saúde</td>
                      <td>Anamnese, antropometria, cálculos clínicos, planos alimentares e exames</td>
                      <td>Tutela da saúde (Art. 11, II, f) ou Consentimento específico (Art. 11, I)</td>
                    </tr>
                    <tr>
                      <td>Pacientes menores de 18 anos</td>
                      <td>Dados clínicos pediátricos e identificação do responsável legal</td>
                      <td>Art. 14, §1º — consentimento específico e em destaque de um dos pais ou responsável</td>
                    </tr>
                    <tr>
                      <td>Segurança e auditoria</td>
                      <td>Sessões ativas, trilha de acessos sem PII e registros de aceite legal</td>
                      <td>Obrigação legal (Art. 7º, II) e prevenção à fraude/segurança (Art. 11, II, g)</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            <section className="legal-section">
              <h2>3. Medidas Técnicas de Segurança (Art. 46)</h2>
              <ul>
                <li>
                  <strong>Isolamento físico por consultório:</strong> cada nutricionista recebe arquivo SQLite próprio,
                  eliminando risco de vazamento cruzado entre contas.
                </li>
                <li>
                  <strong>Proteção de credenciais e sessões:</strong> senhas protegidas com <code>scrypt</code> e sal
                  aleatório, login Google com OAuth 2.0 + PKCE, cookies <code>HttpOnly</code> + <code>SameSite</code>,
                  proteção CSRF e revogação remota de dispositivos.
                </li>
                <li>
                  <strong>Minimização e mascaramento:</strong> CPF exibido mascarado por padrão no prontuário, com
                  registro em trilha de auditoria sempre que revelado; IPs de aceite armazenados apenas como hash
                  irreversível.
                </li>
                <li>
                  <strong>Portabilidade e backup cifrado:</strong> exportação estruturada em JSON por paciente ou conta
                  e backup completo com criptografia autenticada AES-256-GCM.
                </li>
              </ul>
            </section>

            <section className="legal-section">
              <h2>4. Retenção, Guarda Legal e Eliminação (Art. 15 e Art. 16)</h2>
              <p>
                Os prontuários nutricionais seguem o prazo mínimo de guarda de{' '}
                <strong>{policy?.retentionYears ?? 20} anos</strong> a partir do último registro (Lei nº 13.787/2018 e
                diretrizes do CFN), podendo o profissional aplicar <strong>anonimização irreversível</strong> (Art. 12 e
                Art. 18, IV) quando não houver mais necessidade de identificação civil do paciente. Ao encerrar sua
                conta no painel, o profissional remove imediatamente seu banco de dados isolado, sessões e anexos.
              </p>
            </section>

            <section className="legal-section">
              <h2>5. Cookies e Armazenamento Local (Diretrizes ANPD)</h2>
              <p>
                O NutriVínculo utiliza <strong>apenas cookies estritamente necessários</strong> ao funcionamento seguro
                da sessão e preferências locais de interface. Não utilizamos cookies de rastreamento, pixels de
                anúncios ou compartilhamento comportamental com terceiros.
              </p>
              <div className="legal-table-wrap">
                <table className="legal-table">
                  <thead>
                    <tr>
                      <th>Identificador</th>
                      <th>Classificação</th>
                      <th>Finalidade</th>
                      <th>Duração</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(policy?.cookiePolicy.items ?? []).map((item) => (
                      <tr key={item.name}>
                        <td className="mono">{item.name}</td>
                        <td>{item.kind}</td>
                        <td>{item.purpose}</td>
                        <td>{item.duration}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ marginTop: 12 }}>
                <button type="button" className="btn btn-outline btn-sm" onClick={openCookiePreferences}>
                  Gerenciar preferências de cookies
                </button>
              </div>
            </section>

            <section className="legal-section" id="direitos-titular">
              <h2>6. Canal de Direitos do Titular e Encarregado / DPO (Art. 18 e Art. 41)</h2>
              <p>
                Qualquer titular de dados pode exercer os direitos previstos no Art. 18 da LGPD (confirmação, acesso,
                correção, anonimização, portabilidade, eliminação e revogação de consentimento). As solicitações
                registradas abaixo recebem protocolo imediato e têm prazo legal de resposta de até{' '}
                <strong>15 dias corridos</strong> (Art. 19, II).
              </p>

              <div className="lgpd-dpo-box">
                <div>
                  <div className="small muted">Encarregado pelo Tratamento de Dados Pessoais (DPO)</div>
                  <strong>{policy?.dpoName ?? 'Encarregado de Dados (DPO) — NutriVínculo'}</strong>
                </div>
                <a
                  className="btn btn-outline btn-sm"
                  href={`mailto:${policy?.dpoEmail ?? 'privacidade@nutrivinculo.com.br'}`}
                >
                  {policy?.dpoEmail ?? 'privacidade@nutrivinculo.com.br'}
                </a>
              </div>

              {receipt ? (
                <div className="callout callout-success" role="status" style={{ marginTop: 16 }}>
                  <div className="stack" style={{ gap: 6 }}>
                    <strong>Solicitação LGPD registrada com protocolo {receipt.protocolCode}</strong>
                    <div className="small">
                      Prazo legal de atendimento (Art. 19, II):{' '}
                      <strong className="mono">{formatDsarDeadline(receipt.dueAt).text}</strong>. O Encarregado (DPO)
                      responderá no e-mail informado.
                    </div>
                    <div>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => setReceipt(null)}
                      >
                        Registrar nova solicitação
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmitDsar} className="lgpd-dsar-form stack" style={{ marginTop: 16 }}>
                  <div className="grid-2">
                    <div className="field">
                      <label htmlFor="dsar-name">Nome completo</label>
                      <input
                        id="dsar-name"
                        className="input"
                        type="text"
                        required
                        minLength={2}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Seu nome completo"
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="dsar-email">E-mail para resposta</label>
                      <input
                        id="dsar-email"
                        className="input"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="seu@email.com.br"
                      />
                    </div>
                  </div>

                  <div className="grid-2">
                    <div className="field">
                      <label htmlFor="dsar-role">Seu vínculo</label>
                      <select
                        id="dsar-role"
                        className="select"
                        value={role}
                        onChange={(e) => setRole(e.target.value as DsarRequesterRole)}
                      >
                        {DSAR_ROLE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="dsar-type">Direito solicitado (Art. 18)</label>
                      <select
                        id="dsar-type"
                        className="select"
                        value={requestType}
                        onChange={(e) => setRequestType(e.target.value as DsarRequestType)}
                      >
                        {DSAR_TYPE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="field">
                    <label htmlFor="dsar-details">Detalhes da solicitação</label>
                    <textarea
                      id="dsar-details"
                      className="textarea"
                      required
                      minLength={10}
                      maxLength={2000}
                      rows={4}
                      value={details}
                      onChange={(e) => setDetails(e.target.value)}
                      placeholder="Descreva o pedido. Se você for paciente, informe o nome da clínica ou nutricionista responsável pelo seu atendimento."
                    />
                  </div>

                  {formError && (
                    <div className="callout callout-danger" role="alert">
                      {formError}
                    </div>
                  )}

                  <div>
                    <button type="submit" className="btn btn-primary" disabled={submitting}>
                      {submitting ? 'Registrando protocolo…' : 'Enviar solicitação ao Encarregado (DPO)'}
                    </button>
                  </div>
                </form>
              )}
            </section>
          </article>
        </div>
        <p className="muted small" style={{ marginTop: 24 }}>
          © {new Date().getFullYear()} NutriVínculo. Todos os direitos reservados. Software proprietário.
        </p>
      </main>
    </div>
  );
}
