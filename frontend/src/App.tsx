import { Navigate, Route, Routes } from 'react-router';
import { Layout, ProtectedRoute } from './components/Layout';
import { AuthPage } from './pages/AuthPage';
import { ConnectPage } from './pages/ConnectPage';
import { FeedPage } from './pages/FeedPage';
import { NotFoundPage } from './pages/NotFoundPage';

// Routes:
//   /login, /register   public
//   /feed, /connect     signed-in only (ProtectedRoute), inside the app frame (Layout)
//   /connect is also where the Mastodon OAuth callback lands (?linked= / ?error=).
export default function App() {
  return (
    <Routes>
      {/* Different keys = a fresh form (empty fields) when switching between the two. */}
      <Route path="/login" element={<AuthPage key="login" mode="login" />} />
      <Route path="/register" element={<AuthPage key="register" mode="register" />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route path="/feed" element={<FeedPage />} />
          <Route path="/connect" element={<ConnectPage />} />
        </Route>
      </Route>
      <Route path="/" element={<Navigate to="/feed" replace />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
