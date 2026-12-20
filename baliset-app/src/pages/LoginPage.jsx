import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { loginAccount, registerAccount } from '../services/authService.js';

export function LoginPage({ onAuthenticated }) {
  const navigate = useNavigate();
  const [mode, setMode] = useState('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res =
        mode === 'register'
          ? await registerAccount({ displayName, email, password })
          : await loginAccount({ email, password });

      if (res?.user) {
        onAuthenticated(res.user);
        navigate('/app', { replace: true });
      }
    } catch (err) {
      setError(err?.message || 'Não foi possível autenticar.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="loginShell">
      <div className="loginBackdrop" aria-hidden="true">
        <div className="loginSun" />
        <div className="loginDune loginDuneBack" />
        <div className="loginDune loginDuneFront" />
      </div>

      <main className="loginCard">
        <div className="loginBrand">
          <div className="loginBrandMark" aria-hidden="true">
            <svg width="42" height="42" viewBox="0 0 40 40" fill="none">
              <path
                d="M20 3L34 11L30 28L20 37L10 28L6 11Z"
                fill="rgba(42, 12, 11, 0.82)"
                stroke="#F2A81D"
                strokeWidth="1.4"
              />
              <line x1="16" y1="8.5" x2="16" y2="30" stroke="rgba(242, 168, 29, 0.36)" strokeWidth="0.9" />
              <line x1="20" y1="6.5" x2="20" y2="33.5" stroke="rgba(242, 168, 29, 0.52)" strokeWidth="1" />
              <line x1="24" y1="8.5" x2="24" y2="30" stroke="rgba(242, 168, 29, 0.36)" strokeWidth="0.9" />
              <path
                d="M8.5 24.5C13.5 17.5 17.5 17 21.5 21.5C24.5 24.8 28 24.2 31.5 22"
                stroke="#F2A81D"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
              <circle cx="25.5" cy="12.5" r="2.1" fill="#F2A81D" />
            </svg>
          </div>
          <div>
            <h1>BALISET</h1>
            <p>GUITAR &amp; RIFF STUDIO</p>
          </div>
        </div>

        <div className="loginTabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={`loginTab ${mode === 'login' ? 'active' : ''}`}
            onClick={() => {
              setMode('login');
              setError('');
            }}
          >
            ENTRAR
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={`loginTab ${mode === 'register' ? 'active' : ''}`}
            onClick={() => {
              setMode('register');
              setError('');
            }}
          >
            CRIAR CONTA
          </button>
        </div>

        <form className="loginForm" onSubmit={handleSubmit}>
          {mode === 'register' && (
            <label className="loginField">
              <span>NOME OU BANDA</span>
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                placeholder="Ex.: Paul Atreides"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                autoComplete="name"
              />
            </label>
          )}

          <label className="loginField">
            <span>E-MAIL</span>
            <input
              type="email"
              required
              placeholder="voce@arrakis.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
            />
          </label>

          <label className="loginField">
            <span>SENHA</span>
            <input
              type="password"
              required
              minLength={6}
              maxLength={100}
              placeholder="Mínimo 6 caracteres"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
            />
          </label>

          {error && <div className="loginError">{error}</div>}

          <button type="submit" className="loginSubmit" disabled={loading}>
            {loading
              ? 'CONECTANDO A ARRAKIS...'
              : mode === 'register'
                ? 'GERAR MEU DESERTO →'
                : 'ENTRAR NO ESTÚDIO →'}
          </button>
        </form>

        <div className="loginFoot">
          {mode === 'register'
            ? 'Cada conta recebe um deserto único com Sietches próprias e salva treinos reais na nuvem.'
            : 'Suas dunas, trechos, vocalistas e horas reais de estudo sincronizados.'}
        </div>
      </main>
    </div>
  );
}
