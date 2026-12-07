import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { Avatar } from '../components/Avatar';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { BlueskyMark, ExternalIcon, EyeIcon, EyeOffIcon, MastodonMark, ShieldIcon } from '../components/Icons';
import { PageHeader } from '../components/Layout';
import { PlatformBadge } from '../components/PlatformBadge';
import { Notice } from '../components/States';
import { useToast } from '../components/Toast';
import { accountsApi } from '../lib/endpoints';
import { accountHealth, friendlyCode, friendlyError, HEALTH_LABEL, PLATFORM_NAME, relativeTime, shortHandle } from '../lib/format';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import type { PublicAccount } from '../types';

// Same rule as the backend: only the app-password shape is accepted, so a user's
// MAIN Bluesky password is refused before it even leaves the browser.
const APP_PASSWORD = /^[a-z0-9]{4}(-[a-z0-9]{4}){3}$/i;

// A server name such as "mastodon.social" (an https:// prefix or a trailing slash is tolerated).
const DOMAIN = /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const cleanServer = (value: string) => value.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '').toLowerCase();

const POPULAR_SERVERS = ['mastodon.social', 'mastodon.online', 'mas.to', 'fosstodon.org', 'hachyderm.io', 'mstdn.social'];

export function ConnectPage() {
  useDocumentTitle('Accounts');
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [accounts, setAccounts] = useState<PublicAccount[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);

  const [instance, setInstance] = useState('mastodon.social');
  const [mastoError, setMastoError] = useState<string | null>(null);
  const [mastoBusy, setMastoBusy] = useState(false);

  const [identifier, setIdentifier] = useState('');
  const [appPassword, setAppPassword] = useState('');
  const [showAppPassword, setShowAppPassword] = useState(false);
  const [bskyError, setBskyError] = useState<string | null>(null);
  const [bskyBusy, setBskyBusy] = useState(false);
  const bskyHandleRef = useRef<HTMLInputElement>(null);

  const [toRemove, setToRemove] = useState<PublicAccount | null>(null);
  const [removing, setRemoving] = useState(false);

  const reload = useCallback(() => {
    accountsApi
      .list()
      .then((list) => {
        setAccounts(list);
        setListError(null);
      })
      .catch((err) => setListError(friendlyError(err)));
  }, []);

  useEffect(reload, [reload]);

  // The Mastodon OAuth callback lands here with ?linked=mastodon or ?error=CODE.
  useEffect(() => {
    const linked = params.get('linked');
    const code = params.get('error');
    if (linked) toast(`${linked === 'mastodon' ? 'Mastodon' : 'Bluesky'} connected`);
    if (code) setMastoError(friendlyCode(code));
    if (linked || code) setParams({}, { replace: true }); // a page refresh should not repeat the message
  }, [params, setParams, toast]);

  async function connectMastodon(e: FormEvent) {
    e.preventDefault();
    const server = cleanServer(instance);
    if (!DOMAIN.test(server)) {
      setMastoError('Enter a server name like mastodon.social (no @, no path).');
      return;
    }
    setMastoBusy(true);
    setMastoError(null);
    try {
      // OAuth step 1: the backend prepares everything and tells us where to send the browser.
      window.location.assign(await accountsApi.startMastodon(server));
    } catch (err) {
      setMastoError(friendlyError(err));
      setMastoBusy(false);
    }
  }

  async function connectBluesky(e: FormEvent) {
    e.preventDefault();
    if (!identifier.trim()) {
      setBskyError('Enter your Bluesky handle, e.g. you.bsky.social.');
      return;
    }
    if (!APP_PASSWORD.test(appPassword.trim())) {
      setBskyError('Use a Bluesky app password (format xxxx-xxxx-xxxx-xxxx), not your main password.');
      return;
    }
    setBskyBusy(true);
    setBskyError(null);
    try {
      const account = await accountsApi.connectBluesky(identifier.trim(), appPassword.trim());
      toast(`Bluesky connected · ${account.handle}`);
      setIdentifier('');
      setAppPassword(''); // never keep the password around
      reload();
    } catch (err) {
      setBskyError(friendlyError(err));
    } finally {
      setBskyBusy(false);
    }
  }

  // "Reconnect" for an expired account: Mastodon goes through OAuth again on the
  // same server; Bluesky needs a (new) app password, so we prefill the handle.
  function reconnect(a: PublicAccount) {
    if (a.platform === 'mastodon') {
      const server = a.instanceUrl ? new URL(a.instanceUrl).host : 'mastodon.social';
      setInstance(server);
      setMastoBusy(true);
      accountsApi
        .startMastodon(server)
        .then((url) => window.location.assign(url))
        .catch((err) => {
          setMastoError(friendlyError(err));
          setMastoBusy(false);
        });
    } else {
      setIdentifier(a.handle.replace(/^@/, ''));
      setBskyError(null);
      bskyHandleRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      window.setTimeout(() => document.getElementById('bsky-password')?.focus(), 350);
    }
  }

  async function confirmRemove() {
    if (!toRemove) return;
    setRemoving(true);
    try {
      await accountsApi.unlink(toRemove.id);
      toast(`${toRemove.handle} disconnected`);
      reload();
    } catch (err) {
      toast(friendlyError(err), 'error');
    } finally {
      setRemoving(false);
      setToRemove(null);
    }
  }

  return (
    <div className="page page-accounts">
      <PageHeader title="Accounts" />

      <div className="stack">
        <section className="card" aria-labelledby="connected-title">
          <div className="section-head">
            <h2 id="connected-title" className="section-title">Connected accounts</h2>
            {accounts && accounts.length > 0 && <span className="muted small">{accounts.length} linked</span>}
          </div>

          {listError && <Notice tone="error">{listError}</Notice>}

          {accounts === null && !listError ? (
            <div className="account-row account-row-loading" aria-label="Loading accounts">
              <span className="sk sk-circle" />
              <span className="sk sk-line" style={{ width: '40%' }} />
            </div>
          ) : accounts && accounts.length === 0 ? (
            <div className="account-placeholder">
              <span className="ghost-avatar ghost-mastodon" aria-hidden="true"><MastodonMark size={20} /></span>
              <span className="ghost-avatar ghost-bluesky" aria-hidden="true"><BlueskyMark size={20} /></span>
              <div>
                <strong>No accounts yet</strong>
                <p className="muted small">Connect Mastodon or Bluesky below to start your feed.</p>
              </div>
            </div>
          ) : (
            <ul className="account-list">
              {accounts?.map((a) => {
                const health = accountHealth(a.syncError);
                const name = a.displayName || shortHandle(a.handle);
                return (
                  <li key={a.id} className="account-row">
                    <Avatar name={name} src={a.avatarUrl ?? undefined} size={48} platform={a.platform} />
                    <div className="account-info">
                      <strong>{name}</strong>
                      <span className="account-handle">{a.handle}</span>
                      <span className="account-meta">
                        <PlatformBadge platform={a.platform} />
                        <span className={`status-badge status-${health}`}>{HEALTH_LABEL[health]}</span>
                        <span className="muted small">
                          {a.lastSyncedAt ? `Synced ${relativeTime(a.lastSyncedAt)}` : 'Not synced yet'}
                        </span>
                      </span>
                    </div>
                    <div className="account-actions">
                      {health === 'expired' && (
                        <button type="button" className="button button-small button-primary" onClick={() => reconnect(a)}>
                          Reconnect
                        </button>
                      )}
                      <button
                        type="button"
                        className="button button-small button-ghost"
                        onClick={() => setToRemove(a)}
                        aria-label={`Disconnect ${a.handle}`}
                      >
                        Disconnect
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <div className="connect-grid">
          <form className="card connect-card connect-mastodon" onSubmit={connectMastodon} noValidate>
            <div className="connect-head">
              <span className="connect-logo"><MastodonMark size={24} /></span>
              <div>
                <h2>{PLATFORM_NAME.mastodon}</h2>
                <p className="muted">You sign in on your own server. We only ask for read access.</p>
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="masto-server">Your server</label>
              <input
                id="masto-server"
                className={`input${mastoError ? ' is-invalid' : ''}`}
                value={instance}
                onChange={(e) => {
                  setInstance(e.target.value);
                  setMastoError(null);
                }}
                placeholder="mastodon.social"
                list="masto-servers"
                maxLength={253}
                autoCapitalize="none"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={Boolean(mastoError)}
                aria-describedby={mastoError ? 'masto-error' : 'masto-hint'}
              />
              <datalist id="masto-servers">
                {POPULAR_SERVERS.map((s) => <option key={s} value={s} />)}
              </datalist>
              {mastoError ? (
                <p id="masto-error" className="field-error" role="alert">{mastoError}</p>
              ) : (
                <p id="masto-hint" className="field-hint">The part after the second @ in your handle, e.g. mastodon.social, fosstodon.org.</p>
              )}
            </div>

            <div className="server-chips" aria-label="Popular servers">
              {POPULAR_SERVERS.slice(0, 4).map((s) => (
                <button
                  key={s}
                  type="button"
                  className={`chip chip-small${cleanServer(instance) === s ? ' is-active chip-mastodon' : ''}`}
                  onClick={() => {
                    setInstance(s);
                    setMastoError(null);
                  }}
                >
                  {s}
                </button>
              ))}
            </div>

            <button type="submit" className="button button-mastodon button-block button-lg connect-submit" disabled={mastoBusy}>
              {mastoBusy && <span className="spinner" aria-hidden="true" />}
              {mastoBusy ? 'Opening Mastodon…' : 'Continue with Mastodon'}
            </button>
          </form>

          <form className="card connect-card connect-bluesky" onSubmit={connectBluesky} noValidate>
            <div className="connect-head">
              <span className="connect-logo"><BlueskyMark size={24} /></span>
              <div>
                <h2>{PLATFORM_NAME.bluesky}</h2>
                <p className="muted">
                  We use an app password, never your main password. Only an encrypted session token is kept, and you can
                  revoke it anytime.
                </p>
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="bsky-handle">Handle</label>
              <input
                id="bsky-handle"
                ref={bskyHandleRef}
                className="input"
                value={identifier}
                onChange={(e) => {
                  setIdentifier(e.target.value);
                  setBskyError(null);
                }}
                placeholder="you.bsky.social"
                autoCapitalize="none"
                autoComplete="username"
                spellCheck={false}
              />
            </div>

            <div className="form-field">
              <label htmlFor="bsky-password">App password</label>
              <div className="input-with-button">
                <input
                  id="bsky-password"
                  className={`input${bskyError ? ' is-invalid' : ''}`}
                  type={showAppPassword ? 'text' : 'password'}
                  value={appPassword}
                  onChange={(e) => {
                    setAppPassword(e.target.value);
                    setBskyError(null);
                  }}
                  placeholder="xxxx-xxxx-xxxx-xxxx"
                  autoComplete="off"
                  aria-invalid={Boolean(bskyError)}
                  aria-describedby={bskyError ? 'bsky-error' : 'bsky-hint'}
                />
                <button
                  type="button"
                  className="input-icon-button"
                  onClick={() => setShowAppPassword((v) => !v)}
                  aria-label={showAppPassword ? 'Hide app password' : 'Show app password'}
                  aria-pressed={showAppPassword}
                >
                  {showAppPassword ? <EyeOffIcon size={18} /> : <EyeIcon size={18} />}
                </button>
              </div>
              {bskyError ? (
                <p id="bsky-error" className="field-error" role="alert">{bskyError}</p>
              ) : (
                <p id="bsky-hint" className="field-hint">
                  Create one in{' '}
                  <a href="https://bsky.app/settings/app-passwords" target="_blank" rel="noopener noreferrer">
                    Bluesky settings <ExternalIcon size={12} />
                  </a>
                </p>
              )}
            </div>

            <button type="submit" className="button button-bluesky button-block button-lg connect-submit" disabled={bskyBusy}>
              {bskyBusy && <span className="spinner" aria-hidden="true" />}
              {bskyBusy ? 'Connecting…' : 'Connect Bluesky'}
            </button>
          </form>
        </div>

        <p className="trust-badge trust-badge-center">
          <ShieldIcon size={16} />
          Read-only by design: Media Integrator never posts, likes or follows on your behalf.
        </p>
      </div>

      <ConfirmDialog
        open={toRemove !== null}
        title={`Disconnect ${toRemove?.handle ?? ''}?`}
        confirmLabel="Disconnect"
        busy={removing}
        onCancel={() => setToRemove(null)}
        onConfirm={() => void confirmRemove()}
      >
        Its saved posts will be removed from your feed, and our access is revoked on {toRemove ? PLATFORM_NAME[toRemove.platform] : 'the platform'}.
        You can connect it again at any time.
      </ConfirmDialog>
    </div>
  );
}
