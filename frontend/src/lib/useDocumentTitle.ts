import { useEffect } from 'react';

// Sets the browser tab title, e.g. "Feed · Media Integrator".
export function useDocumentTitle(title: string): void {
  useEffect(() => {
    document.title = title ? `${title} · Media Integrator` : 'Media Integrator';
  }, [title]);
}
