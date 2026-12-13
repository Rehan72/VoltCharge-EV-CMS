import { useSelector, useDispatch } from 'react-redux';
import type { RootState, AppDispatch } from '@/store';
import { hasPermission } from '@/utils/permissions';

export const useAppDispatch = () => useDispatch<AppDispatch>();
export const useAppSelector = <T,>(selector: (state: RootState) => T) => useSelector(selector);

export function useAuth() {
  const { user, token, activeTenantId } = useAppSelector((s) => s.auth);
  return {
    user,
    token,
    activeTenantId,
    isAuthenticated: Boolean(token && user),
    can: (permission: string) => hasPermission(user, permission),
  };
}
