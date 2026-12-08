import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../auth/AuthContext';
import { AuthIllustration } from '../components/AuthIllustration';
import { EyeIcon, EyeOffIcon, ShieldIcon } from '../components/Icons';
import { BrandMark } from '../components/Layout';
import { Notice } from '../components/States';
import { ApiError } from '../lib/api';
import { friendlyError } from '../lib/format';
import { useDocumentTitle } from '../lib/useDocumentTitle';

type Mode = 'login' | 'register';
type FieldErrors = { email?: string; password?: string; form?: string };

const MIN_PASSWORD = 10; // same rule as the backend

const COPY: Record<Mode, { title: string; tab: string; button: string; switchText: string; switchLink: string; switchTo: string }> = {
  login: { title: 'Welcome back', tab: 'Sign in', button: 'Sign in', switchText: 'New here?', switchLink: 'Create an account', switchTo: '/register' },
  register: { title: 'Create Account', tab: 'Create account', button: 'Create account', switchText: 'Already have an account?', switchLink: 'Log in', switchTo: '/login' },
};

// Backend error codes that belong under a specific field rather than above the form.
function toFieldErrors(err: unknown, mode: Mode): FieldErrors {
  if (err instanceof ApiError) {
    if (err.code === 'INVALID_CREDENTIALS') return { password: 'Incorrect email or password.' };
    if (err.code === 'EMAIL_TAKEN') return { email: 'An account with this email already exists. Try logging in.' };
    if (err.code === 'VALIDATION_ERROR' && mode === 'register') {
      return { password: `Use at least ${MIN_PASSWORD} characters.` };
    }
  }
  return { form: friendlyError(err) };
}

// Login and Register share one page; only the texts and the API call differ.
export function AuthPage({ mode }: { mode: Mode }) {
  const { user, login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  // After "Create account" the login page only learns THAT an account was created
  // (to show a message). Email and password are typed again, nothing is filled in.
  const state = location.state as { from?: { pathname: string; search: string }; registered?: boolean } | null;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const copy = COPY[mode];
  useDocumentTitle(copy.tab);

  // Where to go after signing in: back to the page that sent us here, if any,
  // otherwise the Feed (with no accounts yet, it shows how to connect one).
  const from = state?.from;
  const next = from ? `${from.pathname}${from.search}` : '/feed';
  const justRegistered = mode === 'login' && Boolean(state?.registered);

  if (user) return <Navigate to={next} replace />;

  const filled = email.trim() !== '' && password !== '';

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (mode === 'register' && password.length < MIN_PASSWORD) {
      setErrors({ password: `Use at least ${MIN_PASSWORD} characters.` });
      return;
    }
    setBusy(true);
    setErrors({});
    try {
      if (mode === 'login') {
        await login(email.trim(), password);
        navigate(next, { replace: true });
      } else {
        await register(email.trim(), password);
        // Account created: continue on the login page with an empty form.
        navigate('/login', { replace: true, state: { ...state, registered: true } });
      }
    } catch (err) {
      setErrors(toFieldErrors(err, mode));
      setBusy(false);
    }
  }

  return (
    <div className="auth">
      <div className="auth-panel">
        <header className="auth-brandbar">
          <BrandMark size={30} />
          <span className="serif">Media Integrator</span>
        </header>

        <div className="auth-grid">
          <section className="auth-form-side">
            {/* key={mode}: replay the entrance animation when switching login <-> register. */}
            <form key={mode} className="auth-form" onSubmit={onSubmit} noValidate>
              <h1 className="serif auth-title">{copy.title}</h1>
              <p className="auth-switch">
                {copy.switchText} <Link to={copy.switchTo} state={state?.from ? { from: state.from } : null}>{copy.switchLink}</Link>
              </p>

              {justRegistered && !errors.form && (
                <Notice tone="success">Account created. Log in with your email and password to continue.</Notice>
              )}
              {errors.form && <Notice tone="error">{errors.form}</Notice>}

              <div className="form-field">
                <label htmlFor="auth-email">Email</label>
                <input
                  id="auth-email"
                  className={`input${errors.email ? ' is-invalid' : ''}`}
                  type="email"
                  autoComplete="email"
                  autoFocus={justRegistered} // ready to type right after creating an account
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (errors.email) setErrors((x) => ({ ...x, email: undefined }));
                  }}
                  placeholder="you@example.com"
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? 'auth-email-error' : undefined}
                />
                {errors.email && <p id="auth-email-error" className="field-error">{errors.email}</p>}
              </div>

              <div className="form-field">
                <label htmlFor="auth-password">Password</label>
                <div className="input-with-button">
                  <input
                    id="auth-password"
                    className={`input${errors.password ? ' is-invalid' : ''}`}
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    required
                    maxLength={128}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (errors.password) setErrors((x) => ({ ...x, password: undefined }));
                    }}
                    placeholder={mode === 'register' ? `At least ${MIN_PASSWORD} characters` : 'Your password'}
                    aria-invalid={Boolean(errors.password)}
                    aria-describedby={errors.password ? 'auth-password-error' : mode === 'register' ? 'auth-password-hint' : undefined}
                  />
                  <button
                    type="button"
                    className="input-icon-button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? <EyeOffIcon size={18} /> : <EyeIcon size={18} />}
                  </button>
                </div>
                {errors.password ? (
                  <p id="auth-password-error" className="field-error">{errors.password}</p>
                ) : (
                  mode === 'register' && <p id="auth-password-hint" className="field-hint">Use at least {MIN_PASSWORD} characters.</p>
                )}
              </div>

              <button
                type="submit"
                className="button button-primary button-block button-lg"
                disabled={busy || !filled}
                aria-busy={busy}
              >
                {busy && <span className="spinner" aria-hidden="true" />}
                {busy ? (mode === 'login' ? 'Signing in…' : 'Creating account…') : copy.button}
              </button>

              <p className="trust-badge">
                <ShieldIcon size={16} />
                Read-only by design: we never post, like or follow on your behalf.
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
    </div>
  );
}
