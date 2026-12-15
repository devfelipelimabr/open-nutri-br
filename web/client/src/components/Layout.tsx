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
  IoShieldCheckmarkOutline,
  IoSunnyOutline,
} from 'react-icons/io5';
import { useQueryClient } from '@tanstack/react-query';
import { NavLink, useNavigate } from 'react-router-dom';
import { initials } from '@mobile/lib/format';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatSubdomainLabel, isSafeAvatarUrl } from '../lib/tenantContext';
import { useTheme } from '../lib/theme';
import { PWAInstallButton } from './PWAControls';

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
  const { user, baseDomain, logout } = useAuth();
  const { resolved, setPreference } = useTheme();
  const qc = useQueryClient();
  const navigate = useNavigate();

  const toggleTheme = () => {
    const next = resolved === 'dark' ? 'light' : 'dark';
    setPreference(next);
    if (user) {
      api
        .patchSettings({ theme: next })
        .then(() => qc.invalidateQueries({ queryKey: ['settings'] }))
        .catch(() => {
          // Mantém preferência local em caso de uso offline.
        });
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/entrar');
  };

  const brandTitle = user?.clinic_name?.trim() || 'NutriVínculo';
  const brandSub = user?.subdomain
    ? formatSubdomainLabel(user.subdomain, baseDomain)
    : 'Versão web · SQLite';

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Navegação principal">
        <NavLink to="/" className="sidebar-brand" style={{ textDecoration: 'none', color: 'inherit' }}>
          <div className="brand-mark" aria-hidden="true">NV</div>
          <div style={{ minWidth: 0 }}>
            <div
              className="brand-title"
              style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            >
              {brandTitle}
            </div>
            <div
              className="brand-sub"
              title={brandSub}
              style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            >
              {brandSub}
            </div>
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

        {user?.is_admin && (
          <>
            <div className="nav-section">Administração</div>
            <NavLink
              to="/admin"
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
            >
              <IoShieldCheckmarkOutline size={19} aria-hidden="true" />
              <span>Painel SaaS</span>
            </NavLink>
          </>
        )}

        <div className="sidebar-footer">
          {user && (
            <div className="user-chip">
              {isSafeAvatarUrl(user.avatar_url) ? (
                <img
                  src={user.avatar_url}
                  alt={user.name}
                  className="avatar-img"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <span className="avatar">{initials(user.name)}</span>
              )}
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

          <PWAInstallButton variant="sidebar" />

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
        <header className="mobile-topbar">
          <NavLink to="/" className="mobile-topbar-brand">
            <div className="brand-mark" style={{ width: 32, height: 32, fontSize: 13, borderRadius: 10 }} aria-hidden="true">
              NV
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 900, fontSize: 15, lineHeight: 1.15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {brandTitle}
              </div>
              <div className="muted" style={{ fontSize: 11, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {brandSub}
              </div>
            </div>
          </NavLink>

          <div className="row" style={{ gap: 6, flexShrink: 0, flexWrap: 'nowrap' }}>
            <PWAInstallButton variant="topbar" />
            <button
              type="button"
              className="btn btn-outline btn-icon"
              onClick={toggleTheme}
              aria-label={resolved === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
              title={resolved === 'dark' ? 'Tema claro' : 'Tema escuro'}
            >
              {resolved === 'dark' ? <IoSunnyOutline size={18} /> : <IoMoonOutline size={18} />}
            </button>
          </div>
        </header>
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
