import { useEffect, useState } from 'react';
import { API_BASE_URL } from './api';

export function useServerStatus() {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    let active = true;

    const check = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/health`, { cache: 'no-store' });
        if (active) setOnline(response.ok);
      } catch (_error) {
        if (active) setOnline(false);
      }
    };

    void check();
    const interval = window.setInterval(check, 8000);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  return online;
}
