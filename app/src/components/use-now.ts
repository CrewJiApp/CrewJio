import { useEffect, useState } from 'react';

/** The current time in milliseconds, refreshed every few seconds so clocks stay on the minute. */
export function useNow(everyMs = 5000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(id);
  }, [everyMs]);
  return now;
}
