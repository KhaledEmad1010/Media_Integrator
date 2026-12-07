import type { ReactNode } from 'react';
import { Navigate, NavLink, Outlet, useLocation } from 'react-router';
import { useAuth } from '../auth/AuthContext';
import { HomeIcon, LinkIcon, LogoutIcon } from './Icons';

// The app's logo: two overlapping circles, one per platform, merging into one feed.
export function BrandMark({ size = 34 }: { size?: number }) {
  return (
    <span className="brand-mark" style={{ width: size, height: size }} aria-hidden="true">
      <span className="brand-dot brand-dot-a" />
      <span className="brand-dot brand-dot-b" />
    </span>
  );
}

// Sticky frosted header used by each signed-in page.
export function PageHeader({ title, actions }: { title: string; actions?: ReactNode }) {
  return (
    <header className="page-header">
      <div className="page-title">
        <BrandMark />
        <h1 className="serif">{title}</h1>
      </div>
      {actions && <div className="page-actions">{actions}</div>}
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

// Page frame: soft background + the floating navigation pill at the bottom.
export function Layout() {
  const { logout } = useAuth();
  return (
    <div className="shell">
      <main className="shell-main">
        <Outlet />
      </main>
      <nav className="dock" aria-label="Main">
        <NavLink to="/feed" className="dock-item" title="Feed">
          <HomeIcon />
          <span className="sr-only">Feed</span>
        </NavLink>
        <NavLink to="/connect" className="dock-item" title="Accounts">
          <LinkIcon />
          <span className="sr-only">Accounts</span>
        </NavLink>
        <button type="button" className="dock-item" title="Sign out" onClick={() => void logout()}>
          <LogoutIcon />
          <span className="sr-only">Sign out</span>
        </button>
      </nav>
    </div>
  );
}
