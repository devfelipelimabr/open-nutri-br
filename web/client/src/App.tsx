import { Navigate, Route, Routes } from 'react-router-dom';
import { CookieNotice, LegalAcceptanceBanner } from './components/CookieNotice';
import { Layout } from './components/Layout';
import { OfflineIndicator, PWAUpdateBanner } from './components/PWAControls';
import { ToastHost } from './components/ui';
import { useAuth, useSettings } from './lib/auth';
import { clearPreviewTenantSlug, formatSubdomainLabel, getTenantShareUrl } from './lib/tenantContext';
import { AdminPage } from './pages/AdminPage';
import { AgendaPage } from './pages/AgendaPage';
import { AuthPage } from './pages/AuthPage';
import { BackupPage } from './pages/BackupPage';
import { CalculatorDetailPage } from './pages/CalculatorDetailPage';
import { CalculatorsPage } from './pages/CalculatorsPage';
import { FoodsPage } from './pages/FoodsPage';
import { HelpPage } from './pages/HelpPage';
import { HomePage } from './pages/HomePage';
import { LandingPage } from './pages/LandingPage';
import { MealPlanDetailPage } from './pages/MealPlanDetailPage';
import { MealPlansPage } from './pages/MealPlansPage';
import { MorePage } from './pages/MorePage';
import { PatientDetailPage } from './pages/PatientDetailPage';
import { PatientsPage } from './pages/PatientsPage';
import { PrivacyPolicyPage } from './pages/PrivacyPolicyPage';
import { TasksPage } from './pages/TasksPage';
import { TermsPage } from './pages/TermsPage';

function AuthenticatedShell() {
  useSettings();
  return (
    <Layout>
      <LegalAcceptanceBanner />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/calculadoras" element={<CalculatorsPage />} />
        <Route path="/calculadora/:slug" element={<CalculatorDetailPage />} />
        <Route path="/pacientes" element={<PatientsPage />} />
        <Route path="/paciente/:id" element={<PatientDetailPage />} />
        <Route path="/planos" element={<MealPlansPage />} />
        <Route path="/plano/:id" element={<MealPlanDetailPage />} />
        <Route path="/alimentos" element={<FoodsPage />} />
        <Route path="/agenda" element={<AgendaPage />} />
        <Route path="/tarefas" element={<TasksPage />} />
        <Route path="/ajuda" element={<HelpPage />} />
        <Route path="/backup" element={<BackupPage />} />
        <Route path="/mais" element={<MorePage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}

function TenantMismatchScreen() {
  const { user, tenant, baseDomain, logout } = useAuth();
  if (!user) return null;

  const ownUrl = getTenantShareUrl(user.subdomain, baseDomain);

  return (
    <div className="auth-page">
      <div className="auth-card stack">
        <div className="row">
          <div className="brand-mark" style={{ width: 46, height: 46, fontSize: 19 }}>
            NV
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 900 }}>Subdomínio de outro cliente</h1>
            <div className="muted small">Isolamento multi-tenant ativo</div>
          </div>
        </div>

        <p className="muted small" style={{ margin: 0 }}>
          Você está conectado como <strong>{user.email}</strong> (subdomínio{' '}
          <strong>{formatSubdomainLabel(user.subdomain, baseDomain)}</strong>), mas acessou o endereço{' '}
          <strong>{tenant ? formatSubdomainLabel(tenant.slug, baseDomain) : ''}</strong>.
        </p>

        <div className="stack" style={{ gap: 8 }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              clearPreviewTenantSlug();
              window.location.href = ownUrl;
            }}
          >
            Ir para meu subdomínio ({user.subdomain})
          </button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={async () => {
              await logout();
              window.location.href = '/entrar';
            }}
          >
            Sair para entrar com outra conta
          </button>
        </div>
      </div>
    </div>
  );
}

export function App() {
  const { user, loading, tenant, tenantMismatch } = useAuth();

  if (loading) {
    return (
      <div className="auth-page">
        <div className="stack" style={{ alignItems: 'center' }}>
          <div className="brand-mark" style={{ width: 56, height: 56, fontSize: 22 }}>
            NV
          </div>
          <div style={{ fontWeight: 900, fontSize: 18 }}>NutriVínculo</div>
          <div className="muted small">Carregando…</div>
        </div>
      </div>
    );
  }

  if (user && tenantMismatch) {
    return (
      <>
        <TenantMismatchScreen />
        <ToastHost />
      </>
    );
  }

  return (
    <>
      <Routes>
        <Route path="/sobre" element={<LandingPage />} />
        <Route path="/privacidade" element={<PrivacyPolicyPage />} />
        <Route path="/termos" element={<TermsPage />} />
        <Route path="/entrar" element={user ? <Navigate to="/" replace /> : <AuthPage />} />
        {user ? (
          <Route path="/*" element={<AuthenticatedShell />} />
        ) : (
          <>
            <Route path="/" element={tenant ? <Navigate to="/entrar" replace /> : <LandingPage />} />
            <Route path="/*" element={<Navigate to="/entrar" replace />} />
          </>
        )}
      </Routes>
      <CookieNotice />
      <OfflineIndicator />
      <PWAUpdateBanner />
      <ToastHost />
    </>
  );
}
