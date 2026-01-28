import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { API_BASE_URL } from './api';
import { useAuth } from './auth';

type RealtimeEvent = {
  event: string;
  data: unknown;
};

type RealtimeContextValue = {
  lastEvent: RealtimeEvent | null;
};

const RealtimeContext = createContext<RealtimeContextValue | undefined>(undefined);

function getWebSocketUrl() {
  const apiUrl = new URL(API_BASE_URL);
  apiUrl.protocol = apiUrl.protocol === 'https:' ? 'wss:' : 'ws:';
  apiUrl.pathname = '/ws';
  return apiUrl.toString();
}

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const { token } = useAuth();
  const [lastEvent, setLastEvent] = useState<RealtimeEvent | null>(null);

  useEffect(() => {
    if (!token) return;

    let active = true;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | undefined;

    const connect = () => {
      if (!active) return;
      socket = new WebSocket(getWebSocketUrl());

      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data) as RealtimeEvent;
          setLastEvent(data);
        } catch (_error) {
          // Ignore malformed messages.
        }
      };

      socket.onclose = () => {
        if (!active) return;
        reconnectTimer = window.setTimeout(connect, 4000);
      };
    };

    connect();

    return () => {
      active = false;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (socket) socket.close();
    };
  }, [token]);

  const value = useMemo(() => ({ lastEvent }), [lastEvent]);

  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export function useRealtime() {
  const context = useContext(RealtimeContext);
  if (!context) {
    throw new Error('useRealtime must be used within RealtimeProvider');
  }
  return context;
}
