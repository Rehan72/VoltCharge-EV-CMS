import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { CurrencyCode } from '@/types';

type ThemeMode = 'light' | 'dark';

interface UiState {
  theme: ThemeMode;
  sidebarCollapsed: boolean;
  mobileNavOpen: boolean;
  timezone: string;
  currency: CurrencyCode;
}

const savedTheme = (localStorage.getItem('voltcharge_theme') as ThemeMode) || 'light';

const initialState: UiState = {
  theme: savedTheme,
  sidebarCollapsed: false,
  mobileNavOpen: false,
  timezone: localStorage.getItem('voltcharge_timezone') || 'Asia/Kolkata',
  currency: (localStorage.getItem('voltcharge_currency') as CurrencyCode) || 'INR',
};

const uiSlice = createSlice({
  name: 'ui',
  initialState,
  reducers: {
    toggleTheme(state) {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      localStorage.setItem('voltcharge_theme', state.theme);
    },
    setTheme(state, action: PayloadAction<ThemeMode>) {
      state.theme = action.payload;
      localStorage.setItem('voltcharge_theme', state.theme);
    },
    toggleSidebar(state) {
      state.sidebarCollapsed = !state.sidebarCollapsed;
    },
    setMobileNavOpen(state, action: PayloadAction<boolean>) {
      state.mobileNavOpen = action.payload;
    },
    setTimezone(state, action: PayloadAction<string>) {
      state.timezone = action.payload;
      localStorage.setItem('voltcharge_timezone', action.payload);
    },
    setCurrency(state, action: PayloadAction<CurrencyCode>) {
      state.currency = action.payload;
      localStorage.setItem('voltcharge_currency', action.payload);
    },
  },
});

export const {
  toggleTheme,
  setTheme,
  toggleSidebar,
  setMobileNavOpen,
  setTimezone,
  setCurrency,
} = uiSlice.actions;
export default uiSlice.reducer;
