import { useEffect, useState } from 'react';

// Current time that updates every `intervalMs`, so labels such as
// "Updated 2 min ago" stay correct while the page is open.
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}
