import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';

export function TermsPage() {
  const { user } = useAuth();
  const policyQuery = useQuery({
    queryKey: ['lgpd', 'policy-info'],
    queryFn: api.lgpdPolicyInfo,
    staleTime: 5 * 60_000,
  });
  const policy = policyQuery.data;

  return (
    <div className="legal-page">
      <header className="legal-header">
        <div className="legal-container legal-header-inner">
          <Link to="/" className="lp-brand">
            NutriVínculo
          </Link>
          <nav className="legal-nav" aria-label="Navegação de documentos legais">
            <Link to="/privacidade" className="legal-nav-link">
              Privacidade
            </Link>
            <Link to="/termos" className="legal-nav-link active">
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
          <p className="lp-kicker">Contrato de Uso e Acordo de Tratamento de Dados (DPA · Art. 39 LGPD)</p>
          <h1 className="legal-h1">Termos de Uso e Acordo de Tratamento de Dados</h1>
          <p className="legal-meta">
            Versão vigente: <strong className="mono">{policy?.termsVersion ?? '2026-04-v1'}</strong>
            {' · '}
            Aplicável a nutricionistas e clínicas usuárias da plataforma NutriVínculo
          </p>
        </div>

        <article className="legal-content">
          <section className="legal-section">
            <h2>1. Objeto e Natureza do Serviço</h2>
            <p>
              O <strong>NutriVínculo</strong> fornece ambiente web e aplicativo de apoio ao atendimento nutricional
              (calculadoras clínicas auditadas, prontuário eletrônico, planos alimentares com Tabela TACO, agenda,
              tarefas e backup cifrado). A ferramenta apoia a rotina profissional e não substitui o julgamento clínico
              privativo do(a) nutricionista legalmente habilitado(a) perante o Conselho Regional de Nutrição (CRN).
            </p>
          </section>

          <section className="legal-section">
            <h2>2. Propriedade Intelectual e Licença de Uso Comercial</h2>
            <p>
              O <strong>NutriVínculo</strong> é um <strong>software proprietário (código fechado)</strong>, de
              titularidade exclusiva de seus proprietários, com <strong>todos os direitos reservados</strong>. A
              plataforma não é distribuída sob licença open source ou software livre.
            </p>
            <ul>
              <li>
                <strong>Licença limitada de acesso (SaaS):</strong> a criação de conta ou assinatura concede ao(à)
                nutricionista ou clínica uma licença de uso comercial, limitada, não exclusiva, intransferível e
                revogável para utilizar a plataforma como serviço durante a vigência do plano contratado ou período de
                avaliação.
              </li>
              <li>
                <strong>Restrições de uso:</strong> é vedado copiar, reproduzir, modificar, distribuir, sublicenciar,
                revender, realizar engenharia reversa, descompilar ou tentar extrair o código-fonte, a arquitetura ou a
                identidade visual do NutriVínculo sem autorização prévia e por escrito.
              </li>
              <li>
                <strong>Titularidade dos dados clínicos:</strong> todo o conteúdo clínico, prontuários e planos
                alimentares registrados na plataforma permanecem sob titularidade exclusiva do profissional controlador
                e dos respectivos pacientes, com exportação livre garantida.
              </li>
            </ul>
          </section>

          <section className="legal-section">
            <h2>3. Acordo de Tratamento de Dados — DPA (Art. 39 da LGPD)</h2>
            <p>
              Ao utilizar o NutriVínculo para registrar informações de pacientes, aplicam-se automaticamente as
              cláusulas deste Acordo de Tratamento de Dados:
            </p>
            <ul>
              <li>
                <strong>Instruções documentadas:</strong> o NutriVínculo (Operador) trata os dados clínicos
                exclusivamente para prestar as funcionalidades solicitadas pelo(a) nutricionista (Controlador) dentro
                do banco SQLite dedicado à sua conta.
              </li>
              <li>
                <strong>Proibição de uso secundário:</strong> é vedado ao NutriVínculo vender, ceder, perfilar ou
                utilizar dados sensíveis de saúde de pacientes para treinamento de modelos externos, publicidade ou
                qualquer finalidade incompatível com o atendimento nutricional.
              </li>
              <li>
                <strong>Confidencialidade e isolamento:</strong> o acesso administrativo ao SaaS restringe-se à gestão
                de contas, métricas agregadas, segurança e atendimento de requisições LGPD, preservando o sigilo
                clínico do conteúdo dos prontuários.
              </li>
              <li>
                <strong>Suboperadores e hospedagem:</strong> infraestrutura de hospedagem segura com criptografia em
                trânsito (HTTPS/TLS) e autenticação OAuth 2.0 opcional via Google.
              </li>
            </ul>
          </section>

          <section className="legal-section">
            <h2>4. Obrigações do Profissional Controlador</h2>
            <ul>
              <li>
                Informar aos pacientes a finalidade do tratamento e registrar na ficha clínica a base legal adequada
                (Tutela da Saúde ou Consentimento), mantendo termo assinado (TCLE) quando aplicável.
              </li>
              <li>
                Para pacientes menores de 18 anos (<strong>Art. 14 da LGPD</strong>), coletar e registrar a
                identificação e autorização específica do pai, mãe ou responsável legal.
              </li>
              <li>
                Proteger suas credenciais de acesso, revogar sessões em dispositivos compartilhados e manter cópias de
                backup cifrado sob sua guarda conforme o prazo legal de retenção de{' '}
                <strong>{policy?.retentionYears ?? 20} anos</strong>.
              </li>
              <li>
                Atender às requisições de acesso, correção, portabilidade ou anonimização formuladas por seus pacientes
                utilizando os recursos integrados na aba <em>Privacidade e LGPD</em> do prontuário.
              </li>
            </ul>
          </section>

          <section className="legal-section">
            <h2>5. Incidentes de Segurança e Notificação (Art. 48)</h2>
            <p>
              Na hipótese de incidente de segurança com risco ou dano relevante aos titulares envolvendo a
              infraestrutura do NutriVínculo, o Operador comunicará o(a) Controlador(a) em prazo hábil com os detalhes
              técnicos disponíveis para subsidiar eventuais comunicações à ANPD e aos titulares afetados.
            </p>
          </section>

          <section className="legal-section">
            <h2>6. Portabilidade, Encerramento e Contato do DPO</h2>
            <p>
              O profissional pode exportar seus dados cadastrais, ROPA, prontuários individuais em JSON ou o backup
              completo cifrado a qualquer momento, sem fidelidade ou taxa de saída. Dúvidas sobre este acordo podem ser
              encaminhadas ao Encarregado (DPO):{' '}
              <a href={`mailto:${policy?.dpoEmail ?? 'privacidade@nutrivinculo.com.br'}`}>
                {policy?.dpoEmail ?? 'privacidade@nutrivinculo.com.br'}
              </a>
              .
            </p>
            <div className="row" style={{ gap: 10, marginTop: 16 }}>
              <Link to="/privacidade" className="btn btn-primary btn-sm">
                Ler Política de Privacidade e Canal DSAR
              </Link>
              <Link to={user ? '/mais' : '/entrar?modo=cadastro'} className="btn btn-outline btn-sm">
                {user ? 'Abrir painel LGPD do consultório' : 'Criar conta'}
              </Link>
            </div>
          </section>
        </article>
        <p className="muted small" style={{ marginTop: 24 }}>
          © {new Date().getFullYear()} NutriVínculo. Todos os direitos reservados. Software proprietário.
        </p>
      </main>
    </div>
  );
}
