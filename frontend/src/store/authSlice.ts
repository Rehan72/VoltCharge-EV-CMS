import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { AuthUser } from '@/types';

interface AuthState {
  token: string | null;
  refreshToken: string | null;
  user: AuthUser | null;
  activeTenantId: string | null;
}

const storedUser = localStorage.getItem('voltcharge_user');
const initialState: AuthState = {
  token: localStorage.getItem('voltcharge_token'),
  refreshToken: localStorage.getItem('voltcharge_refresh_token'),
  user: storedUser ? JSON.parse(storedUser) : null,
  activeTenantId: localStorage.getItem('voltcharge_tenant_id'),
};

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setCredentials(
      state,
      action: PayloadAction<{ token: string; refreshToken: string; user: AuthUser }>
    ) {
      state.token = action.payload.token;
      state.refreshToken = action.payload.refreshToken;
      state.user = action.payload.user;
      localStorage.setItem('voltcharge_token', action.payload.token);
      localStorage.setItem('voltcharge_refresh_token', action.payload.refreshToken);
      localStorage.setItem('voltcharge_user', JSON.stringify(action.payload.user));
    },
    updateUserState(state, action: PayloadAction<AuthUser>) {
      state.user = action.payload;
      localStorage.setItem('voltcharge_user', JSON.stringify(action.payload));
    },
    setActiveTenantId(state, action: PayloadAction<string | null>) {
      state.activeTenantId = action.payload;
      if (action.payload) {
        localStorage.setItem('voltcharge_tenant_id', action.payload);
      } else {
        localStorage.removeItem('voltcharge_tenant_id');
      }
    },
    logout(state) {
      state.token = null;
      state.refreshToken = null;
      state.user = null;
      state.activeTenantId = null;
      localStorage.removeItem('voltcharge_token');
      localStorage.removeItem('voltcharge_refresh_token');
      localStorage.removeItem('voltcharge_user');
      localStorage.removeItem('voltcharge_tenant_id');
    },
  },
});

export const { setCredentials, updateUserState, setActiveTenantId, logout } = authSlice.actions;
export default authSlice.reducer;
