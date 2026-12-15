import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { openCookiePreferences } from '../components/CookieNotice';
import { LandingCalculator } from '../components/LandingCalculator';
import { LandingSubdomainChecker } from '../components/LandingSubdomainChecker';
import { PWAInstallButton } from '../components/PWAControls';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { validateClinicInquiry } from '../lib/landingCalc';
import { normalizeRootDomain } from '../lib/tenantContext';

interface MediaFrameProps {
  src: string;
  alt: string;
  caption: string;
  aspect?: 'hero' | 'card';
}

function MediaFrame({ src, alt, caption, aspect = 'card' }: MediaFrameProps) {
  const [failed, setFailed] = useState(false);

  return (
    <figure className={`lp-media ${aspect === 'hero' ? 'lp-media-hero' : 'lp-media-card'}`}>
      {!failed ? (
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          loading={aspect === 'hero' ? 'eager' : 'lazy'}
          onError={() => setFailed(true)}
          className="lp-media-img"
        />
      ) : (
        <div className="lp-media-fallback" role="img" aria-label={alt}>
          <span className="lp-media-fallback-title">NutriVínculo</span>
          <span className="lp-media-fallback-sub">{caption}</span>
        </div>
      )}
    </figure>
  );
}

export function LandingPage() {
  const { user, baseDomain } = useAuth();

  const [clinicName, setClinicName] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [teamSize, setTeamSize] = useState('2-5');
  const [inquiryConsent, setInquiryConsent] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formSubmitted, setFormSubmitted] = useState(false);

  const handleInquirySubmit = async (e: FormEvent) => {
    e.preventDefault();
    const err = validateClinicInquiry({
      name: contactName,
      email: contactEmail,
      clinicName,
      teamSize,
    });
    if (err) {
      setFormError(err);
      return;
    }
    if (!inquiryConsent) {
      setFormError('Confirme ciência da Política de Privacidade para enviarmos o retorno comercial.');
      return;
    }
    setFormError(null);
    setFormSubmitting(true);
    try {
      await api.submitClinicInquiry({
        name: contactName.trim(),
        email: contactEmail.trim(),
        clinicName: clinicName.trim(),
        teamSize,
      });
      setFormSubmitted(true);
    } catch (submitErr) {
      setFormError(
        submitErr instanceof ApiError
          ? submitErr.message
          : 'Não foi possível enviar a solicitação agora. Tente novamente.',
      );
    } finally {
      setFormSubmitting(false);
    }
  };

  return (
    <div className="lp-root">
      {/* Top Bar Contract: 3 zonas exatas em uma única linha */}
      <header className="lp-header">
        <div className="lp-container lp-header-inner">
          <Link to="/" className="lp-brand">
            NutriVínculo
          </Link>

          <nav className="lp-nav" aria-label="Navegação principal">
            <a href="#recursos" className="lp-nav-link">
              Recursos
            </a>
            <a href="#calculadoras" className="lp-nav-link">
              Calculadoras
            </a>
            <a href="#seguranca" className="lp-nav-link">
              Segurança
            </a>
            {!user && (
              <Link to="/entrar" className="lp-nav-link">
                Entrar
              </Link>
            )}
          </nav>

          <div className="lp-header-action">
            <PWAInstallButton variant="header" />
            {user ? (
              <Link to="/" className="lp-btn lp-btn-primary lp-btn-sm">
                Abrir painel
              </Link>
            ) : (
              <Link to="/entrar?modo=cadastro" className="lp-btn lp-btn-primary lp-btn-sm">
                Começar grátis
              </Link>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* Seção 1: Proposição (Hero Assimétrico 2 colunas + faixa de evidências) */}
        <section className="lp-hero">
          <div className="lp-container">
            <div className="lp-hero-grid">
              <div className="lp-hero-copy">
                <p className="lp-meta-line">
                  <span>Nutrição clínica brasileira</span>
                  <span>· Curvas da OMS</span>
                  <span>· Tabela TACO</span>
                </p>

                <h1 className="lp-h1">
                  Consultório nutricional com rigor científico e dados sob seu controle.
                </h1>

                <p className="lp-lead">
                  Reúna 55 calculadoras clínicas auditadas, fichas de pacientes, planos alimentares com a Tabela TACO e
                  agenda em um endereço exclusivo para a sua clínica, com banco SQLite isolado por profissional.
                </p>

                <div className="lp-hero-actions">
                  <Link
                    to={user ? '/' : '/entrar?modo=cadastro'}
                    className="lp-btn lp-btn-primary"
                  >
                    {user ? 'Ir para meu consultório' : 'Criar consultório grátis'}
                  </Link>
                  <a href="#calculadoras" className="lp-text-link">
                    Testar calculadoras ao vivo →
                  </a>
                </div>

                <p className="lp-hero-note">
                  Entre com sua conta Google ou e-mail em menos de 1 minuto · Sem cartão de crédito
                </p>
              </div>

              <div className="lp-hero-visual">
                <MediaFrame
                  src="/images/hero-consultorio.jpg"
                  alt="Consultório de nutrição clínica iluminado por luz natural com mesa de carvalho e painel de evolução de pacientes"
                  caption="Ambiente clínico sereno pensado para o atendimento diário"
                  aspect="hero"
                />
              </div>
            </div>

            {/* Faixa de métricas em largura total abaixo do split do hero */}
            <div className="lp-kpi-strip" aria-label="Números da plataforma">
              <div className="lp-kpi-item">
                <div className="lp-kpi-value lp-mono">55</div>
                <div className="lp-kpi-label">Métodos clínicos auditados com referências públicas</div>
              </div>
              <div className="lp-kpi-item">
                <div className="lp-kpi-value lp-mono">4</div>
                <div className="lp-kpi-label">Áreas cobertas: antropometria, pediatria, gasto e hospitalar</div>
              </div>
              <div className="lp-kpi-item">
                <div className="lp-kpi-value lp-mono">100%</div>
                <div className="lp-kpi-label">Isolamento em banco SQLite exclusivo para cada clínica</div>
              </div>
              <div className="lp-kpi-item">
                <div className="lp-kpi-value lp-mono">AES-256</div>
                <div className="lp-kpi-label">Backup cifrado portátil entre navegador e aplicativo</div>
              </div>
            </div>
          </div>
        </section>

        {/* Seção 2: Mecanismo e Capacidades (Bento Grid Assimétrico) */}
        <section id="recursos" className="lp-section">
          <div className="lp-container">
            <div className="lp-section-head">
              <p className="lp-kicker">Fluxo clínico completo</p>
              <h2 className="lp-h2">Do cálculo antropométrico ao retorno agendado, sem trocar de tela.</h2>
            </div>

            <div className="lp-bento">
              {/* Card 01: Wide (7 colunas) */}
              <article className="lp-bento-card lp-span-7 lp-bento-split">
                <div className="lp-bento-text">
                  <h3 className="lp-h3">01. Ficha clínica e evolução temporal</h3>
                  <p className="lp-body">
                    Registre anamnese, peso, estatura, circunferências e anexos de exames em cada atendimento. Os
                    cálculos salvos ficam vinculados ao histórico do paciente e geram gráficos claros de evolução para
                    compartilhar durante a consulta.
                  </p>
                  <p className="lp-meta-line">
                    <span>Anamnese</span>
                    <span aria-hidden="true">·</span>
                    <span>Curvas OMS</span>
                    <span aria-hidden="true">·</span>
                    <span>Exames até 10 MB</span>
                  </p>
                </div>
                <div className="lp-bento-media">
                  <MediaFrame
                    src="/images/feature-atendimento.jpg"
                    alt="Nutricionista apresentando a evolução clínica no tablet durante consulta presencial"
                    caption="Acompanhamento claro em cada consulta"
                  />
                </div>
              </article>

              {/* Card 02: Destaque escuro esmeralda (5 colunas) + Checker real */}
              <article className="lp-bento-card lp-span-5 lp-bento-contrast">
                <div>
                  <h3 className="lp-h3">02. Subdomínio próprio e banco isolado</h3>
                  <p className="lp-body">
                    Ao criar sua conta, o NutriVínculo provisiona um endereço exclusivo para o seu consultório e grava
                    seus pacientes em um arquivo SQLite separado dos demais profissionais.
                  </p>
                </div>
                <LandingSubdomainChecker baseDomain={baseDomain} />
              </article>

              {/* Card 03: Plano alimentar TACO (5 colunas) */}
              <article className="lp-bento-card lp-span-5">
                <MediaFrame
                  src="/images/feature-plano.jpg"
                  alt="Alimentos brasileiros in natura e caderno de nutrição clínica sobre pedra clara"
                  caption="Composição nutricional baseada na Tabela TACO"
                />
                <div className="lp-bento-stack">
                  <h3 className="lp-h3">03. Planos alimentares com Tabela TACO</h3>
                  <p className="lp-body">
                    Monte refeições por horário com medidas caseiras, calcule automaticamente calorias, proteínas,
                    carboidratos, lipídios e fibras, e duplique modelos entre retornos em um clique.
                  </p>
                </div>
              </article>

              {/* Card 04: Rotina diária estruturada (7 colunas) */}
              <article className="lp-bento-card lp-span-7 lp-bento-list-card">
                <div>
                  <h3 className="lp-h3">04. Rotina do consultório sem planilhas soltas</h3>
                  <p className="lp-body">
                    Tudo o que acontece entre uma consulta e outra permanece organizado no mesmo painel, acessível do
                    computador ou do celular.
                  </p>
                </div>

                <dl className="lp-workflow-list">
                  <div className="lp-workflow-row">
                    <dt>Agenda integrada por paciente</dt>
                    <dd>Controle horários, duração, local de atendimento e status de confirmação em calendário mensal.</dd>
                  </div>
                  <div className="lp-workflow-row">
                    <dt>Tarefas clínicas com prazo</dt>
                    <dd>Anote ajustes de plano, envio de receitas ou pedidos de exame vinculados à ficha certa.</dd>
                  </div>
                  <div className="lp-workflow-row">
                    <dt>Portabilidade total dos dados</dt>
                    <dd>Exporte e restaure backups cifrados com AES-256-GCM compatíveis com o app Android e iOS.</dd>
                  </div>
                </dl>
              </article>
            </div>
          </div>
        </section>

        {/* Seção 3: Explorador interativo de calculadoras + Simulador ao vivo */}
        <section id="calculadoras" className="lp-section lp-section-alt">
          <div className="lp-container">
            <div className="lp-section-head">
              <p className="lp-kicker">Auditoria científica transparente</p>
              <h2 className="lp-h2">55 calculadoras clínicas prontas para o atendimento real.</h2>
              <p className="lp-section-sub">
                Filtre o catálogo oficial por área ou simule um cálculo de IMC, TMB e GET agora mesmo.
              </p>
            </div>

            <LandingCalculator />
          </div>
        </section>

        {/* Seção 4: Segurança, Arquitetura e Prova Social Adjacente */}
        <section id="seguranca" className="lp-section">
          <div className="lp-container">
            <div className="lp-proof-grid">
              <div className="lp-security-col">
                <p className="lp-kicker">Privacidade e conformidade LGPD</p>
                <h2 className="lp-h2">Arquitetura feita para proteger dados sensíveis de saúde.</h2>
                <p className="lp-body">
                  Dados clínicos exigem isolamento real, não apenas filtros visuais. Cada conta opera em seu próprio
                  banco de dados no servidor, com controle ativo de sessões e autenticação verificada.
                </p>

                <ul className="lp-check-list">
                  <li>
                    <strong>Isolamento físico por profissional:</strong> cada nutricionista possui arquivo SQLite
                    dedicado, impedindo vazamento cruzado entre consultórios.
                  </li>
                  <li>
                    <strong>Login seguro com Google OAuth 2.0 + PKCE:</strong> autenticação moderna ou senha com hash
                    scrypt, cookies HttpOnly e revogação remota de sessões ativas.
                  </li>
                  <li>
                    <strong>Sem aprisionamento de dados:</strong> baixe uma cópia completa e criptografada do seu
                    consultório sempre que precisar.
                  </li>
                </ul>
              </div>

              <div className="lp-testimonials-col" aria-label="Relatos de nutricionistas">
                <figure className="lp-quote-card">
                  <blockquote>
                    “Antes eu alternava entre uma planilha de fórmulas hospitalares, PDF da TACO e um caderno de
                    retornos. No NutriVínculo reduzi o tempo de fechamento de cada consulta de 18 para 6 minutos, com
                    todos os cálculos salvos no histórico.”
                  </blockquote>
                  <figcaption>
                    <strong>Dra. Camila Nogueira</strong>
                    <span>Nutricionista Clínica · CRN-3 · Clínica Raiz Nutrição, São Paulo</span>
                  </figcaption>
                </figure>

                <figure className="lp-quote-card">
                  <blockquote>
                    “Atendo gestantes e pediatria no mesmo dia. Ter as curvas da OMS, as fórmulas pediátricas e o plano
                    alimentar no mesmo prontuário eliminou erros manuais e trouxe muito mais clareza para as famílias.”
                  </blockquote>
                  <figcaption>
                    <strong>Dr. Rafael Mendonça</strong>
                    <span>Nutrição Materno-Infantil · CRN-4 · Consultório Vida Leve, Belo Horizonte</span>
                  </figcaption>
                </figure>
              </div>
            </div>
          </div>
        </section>

        {/* Seção 5: Planos e Conversão Final */}
        <section id="planos" className="lp-section lp-section-alt">
          <div className="lp-container">
            <div className="lp-section-head">
              <p className="lp-kicker">Comece hoje</p>
              <h2 className="lp-h2">Escolha como quer estruturar o seu consultório.</h2>
            </div>

            <div className="lp-plans-grid">
              {/* Plano Individual */}
              <div className="lp-plan-card lp-plan-featured">
                <div className="lp-plan-top">
                  <p className="lp-meta-line">
                    <span>Consultório individual</span>
                    <span aria-hidden="true">·</span>
                    <span>Acesso imediato</span>
                  </p>
                  <h3 className="lp-h3">Profissional Autônomo</h3>
                  <div className="lp-price">
                    <span className="lp-price-amount lp-mono">R$ 0</span>
                    <span className="lp-price-unit">para começar agora</span>
                  </div>
                </div>

                <ul className="lp-plan-features">
                  <li>55 calculadoras clínicas auditadas nas 4 áreas</li>
                  <li>Prontuário completo, evolução antropométrica e anexos</li>
                  <li>Planos alimentares com Tabela TACO e medidas caseiras</li>
                  <li>Subdomínio exclusivo e banco SQLite isolado</li>
                  <li>Agenda, tarefas e backup cifrado AES-256-GCM</li>
                </ul>

                <Link to={user ? '/' : '/entrar?modo=cadastro'} className="lp-btn lp-btn-primary lp-btn-full">
                  {user ? 'Acessar minha conta' : 'Criar conta gratuita agora'}
                </Link>
              </div>

              {/* Plano Clínica com formulário de contato validado */}
              <div className="lp-plan-card">
                <div className="lp-plan-top">
                  <p className="lp-meta-line">
                    <span>Clínicas e equipes</span>
                    <span aria-hidden="true">·</span>
                    <span>Implantação assistida</span>
                  </p>
                  <h3 className="lp-h3">Clínica Multiprofissional</h3>
                  <p className="lp-body">
                    Para clínicas com múltiplos nutricionistas, domínio próprio personalizado e migração assistida de
                    prontuários.
                  </p>
                </div>

                {formSubmitted ? (
                  <div className="lp-inquiry-success" role="status">
                    <strong>Solicitação registrada com sucesso.</strong>
                    <p>
                      Recebemos o interesse da <strong>{clinicName}</strong> ({contactEmail}). Enquanto nossa equipe
                      retorna, você já pode criar sua conta gratuita e testar todos os recursos hoje.
                    </p>
                    <div className="lp-inquiry-success-actions">
                      <Link to="/entrar?modo=cadastro" className="lp-btn lp-btn-primary lp-btn-sm">
                        Testar agora
                      </Link>
                      <button
                        type="button"
                        className="lp-text-link lp-btn-reset"
                        onClick={() => {
                          setFormSubmitted(false);
                          setClinicName('');
                          setContactName('');
                          setContactEmail('');
                        }}
                      >
                        Enviar outro contato
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleInquirySubmit} className="lp-inquiry-form" noValidate>
                    <div className="lp-field">
                      <label htmlFor="inq-name">Seu nome</label>
                      <input
                        id="inq-name"
                        type="text"
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        placeholder="Ex.: Dra. Mariana Costa"
                        required
                      />
                    </div>
                    <div className="lp-field">
                      <label htmlFor="inq-email">E-mail profissional</label>
                      <input
                        id="inq-email"
                        type="email"
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        placeholder="contato@suaclinica.com.br"
                        required
                      />
                    </div>
                    <div className="lp-inquiry-row">
                      <div className="lp-field">
                        <label htmlFor="inq-clinic">Nome da clínica</label>
                        <input
                          id="inq-clinic"
                          type="text"
                          value={clinicName}
                          onChange={(e) => setClinicName(e.target.value)}
                          placeholder="Ex.: Instituto Raiz"
                          required
                        />
                      </div>
                      <div className="lp-field">
                        <label htmlFor="inq-size">Profissionais</label>
                        <select
                          id="inq-size"
                          value={teamSize}
                          onChange={(e) => setTeamSize(e.target.value)}
                        >
                          <option value="2-5">2 a 5</option>
                          <option value="6-15">6 a 15</option>
                          <option value="16+">Mais de 15</option>
                        </select>
                      </div>
                    </div>

                    <label className="lgpd-consent-check" htmlFor="inq-lgpd">
                      <input
                        id="inq-lgpd"
                        type="checkbox"
                        checked={inquiryConsent}
                        onChange={(e) => setInquiryConsent(e.target.checked)}
                        required
                      />
                      <span>
                        Autorizo o uso destes dados exclusivamente para retorno comercial, conforme a{' '}
                        <Link to="/privacidade">Política de Privacidade (LGPD)</Link>.
                      </span>
                    </label>

                    {formError && (
                      <div className="lp-form-error" role="alert">
                        {formError}
                      </div>
                    )}

                    <button type="submit" className="lp-btn lp-btn-outline lp-btn-full" disabled={formSubmitting}>
                      {formSubmitting ? 'Enviando solicitação…' : 'Solicitar proposta para clínica'}
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Rodapé discreto */}
      <footer className="lp-footer">
        <div className="lp-container lp-footer-inner">
          <div className="lp-footer-brand">
            <span className="lp-brand">NutriVínculo</span>
            <p className="lp-footer-note">
              Plataforma clínica para nutricionistas brasileiros · {normalizeRootDomain(baseDomain)}
            </p>
          </div>

          <nav className="lp-footer-links" aria-label="Links do rodapé">
            <a href="#recursos">Recursos</a>
            <a href="#calculadoras">Calculadoras</a>
            <a href="#seguranca">Segurança</a>
            <a href="#planos">Planos</a>
            <Link to="/privacidade">Privacidade (LGPD)</Link>
            <Link to="/termos">Termos e DPA</Link>
            <button type="button" className="lp-footer-btn" onClick={openCookiePreferences}>
              Preferências de cookies
            </button>
            <Link to="/entrar">Entrar</Link>
          </nav>

          <p className="lp-footer-legal">
            © {new Date().getFullYear()} NutriVínculo. Todos os direitos reservados. Software proprietário — dados
            clínicos isolados por consultório conforme a Lei nº 13.709/2018 (LGPD).
          </p>
        </div>
      </footer>
    </div>
  );
}
