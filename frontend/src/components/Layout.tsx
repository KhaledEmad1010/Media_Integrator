import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Navigate, NavLink, Outlet, useLocation } from 'react-router';
import { useAuth } from '../auth/AuthContext';
import { ConfirmDialog } from './ConfirmDialog';
import { ChevronDownIcon, HomeIcon, LogoutIcon, UsersIcon } from './Icons';

// The app's logo: two overlapping circles, one per platform, merging into one feed.
export function BrandMark({ size = 34 }: { size?: number }) {
  return (
    <span className="brand-mark" style={{ width: size, height: size }} aria-hidden="true">
      <span className="brand-dot brand-dot-a" />
      <span className="brand-dot brand-dot-b" />
    </span>
  );
}

const NAV = [
  { to: '/feed', label: 'Feed', Icon: HomeIcon },
  { to: '/connect', label: 'Accounts', Icon: UsersIcon },
] as const;

// Avatar button + small menu with the signed-in email and "Sign out".
// Signing out is an action, not a page, so it lives here instead of in the nav.
function ProfileMenu({ placement }: { placement: 'sidebar' | 'header' }) {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Close on a click outside the menu or on Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const email = user?.email ?? '';
  const letter = (email[0] ?? '?').toUpperCase();

  return (
    <div className={`profile profile-${placement}`} ref={ref}>
      <button
        type="button"
        className="profile-button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="profile-avatar" aria-hidden="true">{letter}</span>
        <span className="profile-text">
          <span className="profile-label">Signed in as</span>
          <span className="profile-email">{email}</span>
        </span>
        <ChevronDownIcon size={16} className="profile-chevron" />
      </button>

      {open && (
        <div className="profile-menu" role="menu">
          <p className="profile-menu-email">{email}</p>
          <button
            type="button"
            role="menuitem"
            className="profile-menu-item"
            onClick={() => {
              setOpen(false);
              setConfirming(true);
            }}
          >
            <LogoutIcon size={18} /> Sign out
          </button>
        </div>
      )}

      <ConfirmDialog
        open={confirming}
        title="Sign out?"
        confirmLabel="Sign out"
        busy={busy}
        onCancel={() => setConfirming(false)}
        onConfirm={async () => {
          setBusy(true);
          await logout(); // ProtectedRoute then shows the login page
        }}
      >
        Your linked accounts stay connected. You can sign back in at any time.
      </ConfirmDialog>
    </div>
  );
}

// Page header used by every signed-in page: same height and border everywhere.
// Left: logo (mobile only; the sidebar shows it on larger screens) + title.
// Right: the page's own actions, plus the profile menu on mobile.
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="page-header">
      <div className="page-title">
        <span className="page-logo"><BrandMark size={30} /></span>
        <div>
          <h1 className="serif">{title}</h1>
          {subtitle && <p className="page-subtitle">{subtitle}</p>}
        </div>
      </div>
      <div className="page-actions">
        {actions}
        <ProfileMenu placement="header" />
      </div>
    </header>
  );
}

// Only signed-in users may see the app pages; others go to /login and come back after.
export function ProtectedRoute() {
  const { user, checking } = useAuth();
  const location = useLocation();
  if (checking) {
    return (
      <div className="splash" role="status" aria-label="Loading">
        <BrandMark size={56} />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  return <Outlet />;
}

// App frame.
//   Desktop (>= 1024px): left sidebar with logo, labelled nav and profile menu.
//   Tablet (640-1023px): the same sidebar, collapsed to a narrow icon rail.
//   Mobile (< 640px):    a floating pill at the bottom; profile menu in the header.
// NavLink sets aria-current="page" on the active item automatically.
export function Layout() {
  return (
    <div className="shell">
      <aside className="sidebar" aria-label="Main">
        <NavLink to="/feed" className="sidebar-brand" aria-label="Media Integrator home">
          <BrandMark size={32} />
          <span className="serif sidebar-wordmark">Media Integrator</span>
        </NavLink>
        <nav className="sidebar-nav" aria-label="Main navigation">
          {NAV.map(({ to, label, Icon }) => (
            <NavLink key={to} to={to} className="sidebar-link" title={label}>
              <Icon size={22} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <ProfileMenu placement="sidebar" />
      </aside>

      <main className="shell-main">
        <Outlet />
      </main>

      <nav className="dock" aria-label="Main navigation">
        {NAV.map(({ to, label, Icon }) => (
          <NavLink key={to} to={to} className="dock-item">
            <Icon size={22} />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
