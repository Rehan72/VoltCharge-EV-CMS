import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { connectSocket, disconnectSocket } from '@/lib/socket';
import { useAppDispatch, useAuth } from './useAuth';
import {
  pushToast,
  recordLiveEvent,
  setSocketBackendConfirmed,
  setSocketConnected,
  setSocketError,
} from '@/store/realtimeSlice';

export function useSocket() {
  const { token, isAuthenticated } = useAuth();
  const dispatch = useAppDispatch();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!isAuthenticated || !token) {
      disconnectSocket();
      dispatch(setSocketConnected(false));
      return;
    }

    const socket = connectSocket(token);

    socket.on('connect', () => {
      dispatch(setSocketConnected(true));
      dispatch(setSocketBackendConfirmed(false));
      dispatch(setSocketError(null));
    });

    socket.on('connected', () => {
      dispatch(setSocketBackendConfirmed(true));
      dispatch(setSocketError(null));
      dispatch(recordLiveEvent());
    });

    socket.on('connect_error', (error) => {
      dispatch(setSocketConnected(false));
      dispatch(setSocketError(error.message || 'The real-time connection could not be established.'));
    });

    socket.on('disconnect', (reason) => {
      dispatch(setSocketConnected(false));
      if (reason !== 'io client disconnect') {
        dispatch(setSocketError(`Real-time stream disconnected: ${reason}`));
      }
    });

    const invalidateAndNotify = (keys: string[][], toast?: { title: string; description?: string; variant?: 'default' | 'success' | 'warning' | 'error' }) => {
      dispatch(recordLiveEvent());
      keys.forEach((k) => queryClient.invalidateQueries({ queryKey: k }));
      if (toast) dispatch(pushToast(toast));
    };

    socket.on('charger:status', (payload) => {
      invalidateAndNotify([['chargers'], ['dashboard'], ['locations']], {
        title: `Charger ${payload.code} is ${payload.status}`,
        variant: payload.status === 'Faulted' ? 'error' : 'default',
      });
    });

    socket.on('connector:status', () => {
      invalidateAndNotify([['connectors'], ['chargers'], ['locations'], ['dashboard']]);
    });

    socket.on('session:started', (payload) => {
      invalidateAndNotify([['sessions'], ['dashboard'], ['connectors']], {
        title: 'Session Started',
        description: `${payload.session?.sessionId} is now charging`,
        variant: 'success',
      });
    });

    socket.on('session:update', () => {
      invalidateAndNotify([['sessions'], ['dashboard']]);
    });

    socket.on('session:stopped', (payload) => {
      invalidateAndNotify([['sessions'], ['dashboard'], ['connectors'], ['transactions'], ['invoices']], {
        title: 'Session Completed',
        description: `${payload.session?.sessionId} finished (${payload.session?.energyConsumedKwh} kWh)`,
        variant: 'default',
      });
    });

    socket.on('notification:new', () => {
      invalidateAndNotify([['notifications']]);
    });

    socket.on('transaction:update', () => {
      invalidateAndNotify([['transactions'], ['invoices'], ['wallets']]);
    });

    return () => {
      socket.off('connect');
      socket.off('connected');
      socket.off('connect_error');
      socket.off('disconnect');
      socket.off('charger:status');
      socket.off('connector:status');
      socket.off('session:started');
      socket.off('session:update');
      socket.off('session:stopped');
      socket.off('notification:new');
      socket.off('transaction:update');
    };
  }, [isAuthenticated, token, dispatch, queryClient]);
}
