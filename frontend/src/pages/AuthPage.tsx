import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../auth/AuthContext';
import { AuthIllustration } from '../components/AuthIllustration';
import { EyeIcon, EyeOffIcon } from '../components/Icons';
import { BrandMark } from '../components/Layout';
import { Notice } from '../components/States';
import { friendlyError } from '../lib/format';

type Mode = 'login' | 'register';

const COPY: Record<Mode, { title: string; button: string; switchText: string; switchLink: string; switchTo: string }> = {
  login: { title: 'Welcome back', button: 'Sign in', switchText: 'New here?', switchLink: 'Create an account', switchTo: '/register' },
  register: { title: 'Create Account', button: 'Create account', switchText: 'Already have an account?', switchLink: 'Log in', switchTo: '/login' },
};

// Login and Register share one page; only the texts and the API call differ.
export function AuthPage({ mode }: { mode: Mode }) {
  const { user, login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const copy = COPY[mode];

  // Where to go after signing in: back to the page that sent us here, if any.
  const from = (location.state as { from?: { pathname: string; search: string } } | null)?.from;
  const next = from ? `${from.pathname}${from.search}` : mode === 'register' ? '/connect' : '/feed';

  if (user) return <Navigate to={next} replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await (mode === 'login' ? login(email, password) : register(email, password));
      navigate(next, { replace: true });
    } catch (err) {
      setError(friendlyError(err));
      setBusy(false);
    }
  }

  return (
    <div className="auth">
      <div className="auth-panel">
        <div className="auth-brandbar">
          <BrandMark size={28} />
          <span className="serif">Media Integrator</span>
        </div>

        <section className="auth-form-side">
          {/* key={mode}: replay the entrance animation when switching login <-> register. */}
          <form key={mode} className="auth-form" onSubmit={onSubmit}>
            <h1 className="serif auth-title">{copy.title}</h1>
            <p className="auth-switch">
              {copy.switchText} <Link to={copy.switchTo} state={location.state}>{copy.switchLink}</Link>
            </p>

            {error && <Notice tone="error">{error}</Notice>}

            <label className="sr-only" htmlFor="auth-email">Email address</label>
            <input
              id="auth-email"
              className="auth-input"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email address"
            />

            <label className="sr-only" htmlFor="auth-password">Password</label>
            <div className="auth-password">
              <input
                id="auth-password"
                className="auth-input"
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                required
                minLength={mode === 'register' ? 10 : 1}
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? 'Password (10+ characters)' : 'Password'}
              />
              <button
                type="button"
                className="auth-eye"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
              >
                {showPassword ? <EyeOffIcon size={18} /> : <EyeIcon size={18} />}
              </button>
            </div>

            <button type="submit" className="button button-primary button-block auth-submit" disabled={busy}>
              {busy ? <span className="spinner" aria-hidden="true" /> : null}
              {copy.button}
            </button>

            <p className="auth-legal">
              Read-only by design: Media Integrator never posts, likes or follows on your behalf.
            </p>
          </form>
        </section>

        <section className="auth-art">
          <AuthIllustration />
          <p className="auth-art-caption">
            <span>Mastodon</span> and <span>Bluesky</span>, together in one calm feed.
          </p>
        </section>
      </div>
    </div>
  );
}
