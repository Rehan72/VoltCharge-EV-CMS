import type { AuthUser } from '@/types';

export function hasPermission(user: AuthUser | null, permission: string): boolean {
  if (!user) return false;
  if (user.role === 'Super Admin') return true;
  return user.permissions?.includes(permission) ?? false;
}

export function hasAnyPermission(user: AuthUser | null, permissions: string[]): boolean {
  return permissions.some((p) => hasPermission(user, p));
}
