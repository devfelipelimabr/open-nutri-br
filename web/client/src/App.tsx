import { Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { ToastHost } from './components/ui';
import { useAuth, useSettings } from './lib/auth';
import { AgendaPage } from './pages/AgendaPage';
import { AuthPage } from './pages/AuthPage';
import { BackupPage } from './pages/BackupPage';
import { CalculatorDetailPage } from './pages/CalculatorDetailPage';
import { CalculatorsPage } from './pages/CalculatorsPage';
import { FoodsPage } from './pages/FoodsPage';
import { HelpPage } from './pages/HelpPage';
import { HomePage } from './pages/HomePage';
import { MealPlanDetailPage } from './pages/MealPlanDetailPage';
import { MealPlansPage } from './pages/MealPlansPage';
import { MorePage } from './pages/MorePage';
import { PatientDetailPage } from './pages/PatientDetailPage';
import { PatientsPage } from './pages/PatientsPage';
import { TasksPage } from './pages/TasksPage';

function AuthenticatedShell() {
  useSettings();
  return (
    <Layout>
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
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}

export function App() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="auth-page">
        <div className="stack" style={{ alignItems: 'center' }}>
          <div className="brand-mark" style={{ width: 56, height: 56, fontSize: 22 }}>
            ON
          </div>
          <div style={{ fontWeight: 900, fontSize: 18 }}>OpenNutri BR</div>
          <div className="muted small">Carregando…</div>
        </div>
      </div>
    );
  }

  return (
    <>
      <Routes>
        <Route path="/entrar" element={user ? <Navigate to="/" replace /> : <AuthPage />} />
        <Route path="/*" element={user ? <AuthenticatedShell /> : <Navigate to="/entrar" replace />} />
      </Routes>
      <ToastHost />
    </>
  );
}
