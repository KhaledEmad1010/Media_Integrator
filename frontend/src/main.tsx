import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import '@fontsource-variable/onest';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import App from './App';
import { AuthProvider } from './auth/AuthContext';
import { ToastProvider } from './components/Toast';
import './index.css';

// A reload (F5) opens at the top, on the newest posts. Left to itself the browser
// would jump back to the old scroll position, which no longer matches once the
// feed has reloaded with fresh posts.
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

// Fonts are bundled with the app (no request to Google Fonts), so the demo also
// works offline and no third party sees our users' visits.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
