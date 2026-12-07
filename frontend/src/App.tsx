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
      <Route path="/login" element={<AuthPage mode="login" />} />
      <Route path="/register" element={<AuthPage mode="register" />} />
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
