import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';

import type {
  AlertResolvedPayload,
  AlertTriggeredPayload,
  ConnectedPayload,
  InsightReadyPayload,
  NetWorthUpdatedPayload,
  SocketEventEnvelope,
  TransactionNewPayload,
} from '../types';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL ?? 'http://localhost:3000';

interface UseFinancialSocketOptions {
  token: string | null;
  onNetWorthUpdated: (payload: NetWorthUpdatedPayload) => void;
  onTransactionNew: (payload: TransactionNewPayload) => void;
  onAlertTriggered: (payload: AlertTriggeredPayload) => void;
  onAlertResolved: (payload: AlertResolvedPayload) => void;
  onInsightReady: (payload: InsightReadyPayload) => void;
}

export function useFinancialSocket(options: UseFinancialSocketOptions) {
  const [status, setStatus] = useState<'offline' | 'connecting' | 'live'>('offline');
  const [socketId, setSocketId] = useState<string | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const handlersRef = useRef({
    onNetWorthUpdated: options.onNetWorthUpdated,
    onTransactionNew: options.onTransactionNew,
    onAlertTriggered: options.onAlertTriggered,
    onAlertResolved: options.onAlertResolved,
    onInsightReady: options.onInsightReady,
  });

  useEffect(() => {
    handlersRef.current = {
      onNetWorthUpdated: options.onNetWorthUpdated,
      onTransactionNew: options.onTransactionNew,
      onAlertTriggered: options.onAlertTriggered,
      onAlertResolved: options.onAlertResolved,
      onInsightReady: options.onInsightReady,
    };
  }, [
    options.onAlertResolved,
    options.onAlertTriggered,
    options.onInsightReady,
    options.onNetWorthUpdated,
    options.onTransactionNew,
  ]);

  useEffect(() => {
    if (!options.token) {
      setStatus('offline');
      setSocketId(null);
      return;
    }

    setStatus('connecting');

    const socket: Socket = io(SOCKET_URL, {
      auth: { token: options.token },
      transports: ['websocket'],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 30_000,
      reconnectionAttempts: Infinity,
    });

    socket.on('connect', () => {
      setStatus('live');
    });

    socket.on('disconnect', () => {
      setStatus('offline');
    });

    socket.on('connect_error', () => {
      setStatus('offline');
    });

    socket.on('connected', (payload: ConnectedPayload) => {
      setSocketId(payload.socketId);
      setLastSyncAt(payload.serverTime);
    });

    socket.on('pong', (payload: { serverTime: string }) => {
      setLastSyncAt(payload.serverTime);
    });

    socket.on(
      'networth:updated',
      (event: SocketEventEnvelope<NetWorthUpdatedPayload>) => {
        setLastSyncAt(event.timestamp);
        handlersRef.current.onNetWorthUpdated(event.payload);
      },
    );

    socket.on(
      'transaction:new',
      (event: SocketEventEnvelope<TransactionNewPayload>) => {
        setLastSyncAt(event.timestamp);
        handlersRef.current.onTransactionNew(event.payload);
      },
    );

    socket.on(
      'alert:triggered',
      (event: SocketEventEnvelope<AlertTriggeredPayload>) => {
        setLastSyncAt(event.timestamp);
        handlersRef.current.onAlertTriggered(event.payload);
      },
    );

    socket.on(
      'alert:resolved',
      (event: SocketEventEnvelope<AlertResolvedPayload>) => {
        setLastSyncAt(event.timestamp);
        handlersRef.current.onAlertResolved(event.payload);
      },
    );

    socket.on(
      'insight:ready',
      (event: SocketEventEnvelope<InsightReadyPayload>) => {
        setLastSyncAt(event.timestamp);
        handlersRef.current.onInsightReady(event.payload);
      },
    );

    const pingInterval = window.setInterval(() => {
      socket.emit('ping');
    }, 15_000);

    return () => {
      window.clearInterval(pingInterval);
      socket.close();
    };
  }, [options.token]);

  return {
    status,
    socketId,
    lastSyncAt,
  };
}
