import { Navigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { Card } from '@/components/ui/Card';
import { ShieldAlert } from 'lucide-react';

export function ProtectedRoute({
  children,
  permission,
}: {
  children: React.ReactNode;
  permission?: string;
}) {
  const { isAuthenticated, can } = useAuth();

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (permission && !can(permission)) {
    return (
      <Card className="p-8 text-center max-w-md mx-auto mt-12">
        <ShieldAlert className="h-8 w-8 text-amber-500 mx-auto" />
        <h2 className="mt-3 text-base font-semibold text-[var(--text-primary)]">
          Restricted Access
        </h2>
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          Your assigned role does not have permission ({permission}) to view this module.
        </p>
      </Card>
    );
  }

  return <>{children}</>;
}
