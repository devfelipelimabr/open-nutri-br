import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';

export function AuthPage() {
  const { login, register, allowRegistration } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'register') {
        await register(name, email, password);
      } else {
        await login(email, password);
      }
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível concluir. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="row" style={{ marginBottom: 18 }}>
          <div className="brand-mark" style={{ width: 46, height: 46, fontSize: 19 }}>
            ON
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 900 }}>OpenNutri BR</h1>
            <div className="muted small">Ferramentas clínicas para nutricionistas</div>
          </div>
        </div>

        {allowRegistration && (
          <div className="tabs" style={{ marginBottom: 18 }}>
            <button
              type="button"
              className={`tab ${mode === 'login' ? 'active' : ''}`}
              onClick={() => {
                setMode('login');
                setError(null);
              }}
            >
              Entrar
            </button>
            <button
              type="button"
              className={`tab ${mode === 'register' ? 'active' : ''}`}
              onClick={() => {
                setMode('register');
                setError(null);
              }}
            >
              Criar conta
            </button>
          </div>
        )}

        <form onSubmit={onSubmit} className="stack">
          {mode === 'register' && (
            <div className="field">
              <label htmlFor="auth-name">Nome completo</label>
              <input
                id="auth-name"
                className="input"
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Dra. Ana Silva"
              />
            </div>
          )}

          <div className="field">
            <label htmlFor="auth-email">E-mail</label>
            <input
              id="auth-email"
              className="input"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="voce@consultorio.com.br"
            />
          </div>

          <div className="field">
            <label htmlFor="auth-password">Senha</label>
            <input
              id="auth-password"
              className="input"
              type="password"
              required
              minLength={mode === 'register' ? 8 : 1}
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'register' ? 'Mínimo 8 caracteres' : 'Sua senha'}
            />
          </div>

          {error && <div className="callout callout-danger">{error}</div>}

          <button type="submit" className="btn btn-primary" disabled={submitting} style={{ marginTop: 4 }}>
            {submitting ? 'Aguarde…' : mode === 'register' ? 'Criar minha conta' : 'Entrar'}
          </button>
        </form>

        <p className="subtle small" style={{ marginTop: 18, marginBottom: 0 }}>
          Cada profissional tem um banco SQLite isolado no servidor. Seus pacientes, atendimentos e planos ficam
          acessíveis somente na sua conta.
        </p>
      </div>
    </div>
  );
}
