import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant?: 'default' | 'success' | 'warning' | 'error';
}

interface RealtimeState {
  socketConnected: boolean;
  socketBackendConfirmed: boolean;
  socketError: string | null;
  liveEventsCount: number;
  lastEventAt: string | null;
  toasts: ToastMessage[];
}

const initialState: RealtimeState = {
  socketConnected: false,
  socketBackendConfirmed: false,
  socketError: null,
  liveEventsCount: 0,
  lastEventAt: null,
  toasts: [],
};

const realtimeSlice = createSlice({
  name: 'realtime',
  initialState,
  reducers: {
    setSocketConnected(state, action: PayloadAction<boolean>) {
      state.socketConnected = action.payload;
      if (!action.payload) state.socketBackendConfirmed = false;
    },
    setSocketBackendConfirmed(state, action: PayloadAction<boolean>) {
      state.socketBackendConfirmed = action.payload;
    },
    setSocketError(state, action: PayloadAction<string | null>) {
      state.socketError = action.payload;
    },
    recordLiveEvent(state) {
      state.liveEventsCount += 1;
      state.lastEventAt = new Date().toISOString();
    },
    pushToast(state, action: PayloadAction<Omit<ToastMessage, 'id'>>) {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      state.toasts.push({ id, ...action.payload });
    },
    dismissToast(state, action: PayloadAction<string>) {
      state.toasts = state.toasts.filter((t) => t.id !== action.payload);
    },
  },
});

export const {
  setSocketConnected,
  setSocketBackendConfirmed,
  setSocketError,
  recordLiveEvent,
  pushToast,
  dismissToast,
} = realtimeSlice.actions;
export default realtimeSlice.reducer;
