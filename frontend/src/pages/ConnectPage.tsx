import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { Avatar } from '../components/Avatar';
import { BlueskyMark, ExternalIcon, MastodonMark } from '../components/Icons';
import { PageHeader } from '../components/Layout';
import { PlatformBadge } from '../components/PlatformBadge';
import { Notice } from '../components/States';
import { accountsApi } from '../lib/endpoints';
import { friendlyCode, friendlyError, PLATFORM_NAME, relativeTime } from '../lib/format';
import type { PublicAccount } from '../types';

// Same rule as the backend: only the app-password shape is accepted, so a user's
// MAIN Bluesky password is refused before it even leaves the browser.
const APP_PASSWORD = /^[a-z0-9]{4}(-[a-z0-9]{4}){3}$/i;

export function ConnectPage() {
  const [params, setParams] = useSearchParams();
  const [accounts, setAccounts] = useState<PublicAccount[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [instance, setInstance] = useState('mastodon.social');
  const [mastoBusy, setMastoBusy] = useState(false);
  const [identifier, setIdentifier] = useState('');
  const [appPassword, setAppPassword] = useState('');
  const [bskyBusy, setBskyBusy] = useState(false);

  const reload = useCallback(() => {
    accountsApi
      .list()
      .then(setAccounts)
      .catch((err) => setError(friendlyError(err)));
  }, []);

  useEffect(reload, [reload]);

  // The Mastodon OAuth callback lands here with ?linked=mastodon or ?error=CODE.
  useEffect(() => {
    const linked = params.get('linked');
    const code = params.get('error');
    if (linked) setSuccess(`Your ${linked === 'mastodon' ? 'Mastodon' : 'Bluesky'} account is connected.`);
    if (code) setError(friendlyCode(code));
    if (linked || code) setParams({}, { replace: true }); // a page refresh should not repeat the message
  }, [params, setParams]);

  async function connectMastodon(e: FormEvent) {
    e.preventDefault();
    setMastoBusy(true);
    setError(null);
    try {
      // OAuth step 1: the backend prepares everything and tells us where to send the browser.
      window.location.assign(await accountsApi.startMastodon(instance.trim()));
    } catch (err) {
      setError(friendlyError(err));
      setMastoBusy(false);
    }
  }

  async function connectBluesky(e: FormEvent) {
    e.preventDefault();
    if (!APP_PASSWORD.test(appPassword.trim())) {
      setError('Use a Bluesky app password (format xxxx-xxxx-xxxx-xxxx), not your main password.');
      return;
    }
    setBskyBusy(true);
    setError(null);
    try {
      const account = await accountsApi.connectBluesky(identifier.trim(), appPassword.trim());
      setSuccess(`${account.handle} is connected.`);
      setIdentifier('');
      setAppPassword(''); // never keep the password around
      reload();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBskyBusy(false);
    }
  }

  async function unlink(account: PublicAccount) {
    if (!window.confirm(`Disconnect ${account.handle}? Its saved posts will be removed from your feed.`)) return;
    try {
      await accountsApi.unlink(account.id);
      setSuccess(`${account.handle} was disconnected.`);
      reload();
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  return (
    <div className="page">
      <PageHeader title="Accounts" />

      <div className="stack">
        {error && <Notice tone="error" onClose={() => setError(null)}>{error}</Notice>}
        {success && <Notice tone="success" onClose={() => setSuccess(null)}>{success}</Notice>}

        <section className="card">
          <h2 className="section-title">Connected accounts</h2>
          {accounts === null ? (
            <p className="muted">Loading…</p>
          ) : accounts.length === 0 ? (
            <p className="muted">No accounts yet. Connect Mastodon or Bluesky below to start your feed.</p>
          ) : (
            <ul className="account-list">
              {accounts.map((a) => (
                <li key={a.id} className="account-row">
                  <Avatar name={a.handle} size={44} platform={a.platform} />
                  <div className="account-info">
                    <strong>{a.handle}</strong>
                    <span className="muted small">
                      {a.lastSyncedAt ? `Synced ${relativeTime(a.lastSyncedAt)}` : 'Not synced yet'}
                    </span>
                  </div>
                  <PlatformBadge platform={a.platform} />
                  <button type="button" className="button button-ghost button-small" onClick={() => void unlink(a)}>
                    Disconnect
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="connect-grid">
          <form className="card connect-card connect-mastodon" onSubmit={connectMastodon}>
            <div className="connect-head">
              <span className="connect-logo"><MastodonMark size={22} /></span>
              <div>
                <h2>{PLATFORM_NAME.mastodon}</h2>
                <p className="muted small">Sign in on your server. We only ask for read access.</p>
              </div>
            </div>
            <label className="field">
              <span>Your server</span>
              <input
                value={instance}
                onChange={(e) => setInstance(e.target.value)}
                placeholder="mastodon.social"
                required
                maxLength={253}
                autoCapitalize="none"
                spellCheck={false}
              />
            </label>
            <button type="submit" className="button button-mastodon button-block" disabled={mastoBusy}>
              {mastoBusy && <span className="spinner" aria-hidden="true" />}
              Continue with Mastodon
            </button>
          </form>

          <form className="card connect-card connect-bluesky" onSubmit={connectBluesky}>
            <div className="connect-head">
              <span className="connect-logo"><BlueskyMark size={22} /></span>
              <div>
                <h2>{PLATFORM_NAME.bluesky}</h2>
                <p className="muted small">Use an app password, never your main password. It is not stored.</p>
              </div>
            </div>
            <label className="field">
              <span>Handle</span>
              <input
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="you.bsky.social"
                required
                autoCapitalize="none"
                spellCheck={false}
              />
            </label>
            <label className="field">
              <span>App password</span>
              <input
                type="password"
                value={appPassword}
                onChange={(e) => setAppPassword(e.target.value)}
                placeholder="xxxx-xxxx-xxxx-xxxx"
                autoComplete="off"
                required
              />
            </label>
            <a className="help-link" href="https://bsky.app/settings/app-passwords" target="_blank" rel="noopener noreferrer">
              Create an app password <ExternalIcon size={13} />
            </a>
            <button type="submit" className="button button-bluesky button-block" disabled={bskyBusy}>
              {bskyBusy && <span className="spinner" aria-hidden="true" />}
              Connect Bluesky
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
