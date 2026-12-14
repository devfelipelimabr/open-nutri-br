import type { ReactNode } from 'react';
import {
  IoBookOutline,
  IoCalculatorOutline,
  IoCalendarOutline,
  IoCheckboxOutline,
  IoCloudDownloadOutline,
  IoEllipsisHorizontalCircleOutline,
  IoHomeOutline,
  IoLogOutOutline,
  IoMoonOutline,
  IoNutritionOutline,
  IoPeopleOutline,
  IoRestaurantOutline,
  IoSettingsOutline,
  IoSunnyOutline,
} from 'react-icons/io5';
import { NavLink, useNavigate } from 'react-router-dom';
import { initials } from '@mobile/lib/format';
import { useAuth } from '../lib/auth';
import { useTheme } from '../lib/theme';

const PRIMARY_LINKS = [
  { to: '/', label: 'Início', icon: IoHomeOutline, end: true },
  { to: '/calculadoras', label: 'Calculadoras', icon: IoCalculatorOutline },
  { to: '/pacientes', label: 'Pacientes', icon: IoPeopleOutline },
  { to: '/planos', label: 'Planos alimentares', icon: IoRestaurantOutline },
  { to: '/alimentos', label: 'Tabela TACO', icon: IoNutritionOutline },
  { to: '/agenda', label: 'Agenda', icon: IoCalendarOutline },
  { to: '/tarefas', label: 'Tarefas', icon: IoCheckboxOutline },
];

const SECONDARY_LINKS = [
  { to: '/ajuda', label: 'Central de ajuda', icon: IoBookOutline },
  { to: '/backup', label: 'Backup cifrado', icon: IoCloudDownloadOutline },
  { to: '/mais', label: 'Configurações e conta', icon: IoSettingsOutline },
];

export function Layout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const { resolved, setPreference } = useTheme();
  const navigate = useNavigate();

  const toggleTheme = () => setPreference(resolved === 'dark' ? 'light' : 'dark');

  const handleLogout = async () => {
    await logout();
    navigate('/entrar');
  };

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Navegação principal">
        <NavLink to="/" className="sidebar-brand" style={{ textDecoration: 'none', color: 'inherit' }}>
          <div className="brand-mark" aria-hidden="true">ON</div>
          <div>
            <div className="brand-title">OpenNutri BR</div>
            <div className="brand-sub">Versão web · SQLite</div>
          </div>
        </NavLink>

        <div className="nav-section">Clínica</div>
        {PRIMARY_LINKS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
            >
              <Icon size={19} aria-hidden="true" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}

        <div className="nav-section">Sistema</div>
        {SECONDARY_LINKS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
            >
              <Icon size={19} aria-hidden="true" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}

        <div className="sidebar-footer">
          {user && (
            <div className="user-chip">
              <span className="avatar">{initials(user.name)}</span>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontWeight: 800, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {user.name}
                </div>
                <div className="subtle" style={{ fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {user.email}
                </div>
              </div>
            </div>
          )}

          <div className="row" style={{ gap: 6 }}>
            <button type="button" className="btn btn-outline btn-sm" style={{ flex: 1 }} onClick={toggleTheme}>
              {resolved === 'dark' ? <IoSunnyOutline size={16} /> : <IoMoonOutline size={16} />}
              <span>{resolved === 'dark' ? 'Claro' : 'Escuro'}</span>
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={handleLogout} title="Sair da conta">
              <IoLogOutOutline size={16} />
              <span>Sair</span>
            </button>
          </div>
        </div>
      </aside>

      <main className="main-area">
        <div className="page-container">{children}</div>
      </main>

      <nav className="bottom-nav" aria-label="Navegação móvel">
        <NavLink to="/" end className={({ isActive }) => (isActive ? 'active' : '')}>
          <IoHomeOutline size={20} />
          <span>Início</span>
        </NavLink>
        <NavLink to="/calculadoras" className={({ isActive }) => (isActive ? 'active' : '')}>
          <IoCalculatorOutline size={20} />
          <span>Cálculos</span>
        </NavLink>
        <NavLink to="/pacientes" className={({ isActive }) => (isActive ? 'active' : '')}>
          <IoPeopleOutline size={20} />
          <span>Pacientes</span>
        </NavLink>
        <NavLink to="/agenda" className={({ isActive }) => (isActive ? 'active' : '')}>
          <IoCalendarOutline size={20} />
          <span>Agenda</span>
        </NavLink>
        <NavLink to="/mais" className={({ isActive }) => (isActive ? 'active' : '')}>
          <IoEllipsisHorizontalCircleOutline size={20} />
          <span>Mais</span>
        </NavLink>
      </nav>
    </div>
  );
}
