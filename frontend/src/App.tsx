import { useEffect, useState } from 'react';
import { Route, Routes } from 'react-router';
import { api } from './lib/api';

type Status = { kind: 'loading' } | { kind: 'ok'; time: string } | { kind: 'error'; message: string };

// Phase 1 placeholder: proves the frontend can reach the API.
// Phase 7 replaces this with the Register, Login, Connect and Feed pages.
function StatusPage() {
  const [status, setStatus] = useState<Status>({ kind: 'loading' });

  useEffect(() => {
    api<{ status: string; time: string }>('/health')
      .then((r) => setStatus({ kind: 'ok', time: r.time }))
      .catch((e: Error) => setStatus({ kind: 'error', message: e.message }));
  }, []);

  return (
    <main className="page">
      <h1>Media Integrator</h1>
      <p className="muted">Mastodon and Bluesky in one feed.</p>
      <p role="status" className={`status status-${status.kind}`}>
        {status.kind === 'loading' && 'Checking the API...'}
        {status.kind === 'ok' && `API is reachable (${new Date(status.time).toLocaleTimeString()})`}
        {status.kind === 'error' && status.message}
      </p>
    </main>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="*" element={<StatusPage />} />
    </Routes>
  );
}
