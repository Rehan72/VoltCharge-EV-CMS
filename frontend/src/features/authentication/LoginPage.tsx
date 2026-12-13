import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Bolt, ShieldCheck } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { authService } from '@/services/apiServices';
import { useAppDispatch } from '@/hooks/useAuth';
import { setCredentials } from '@/store/authSlice';
import { setCurrency, setTimezone } from '@/store/uiSlice';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Card, CardContent } from '@/components/ui/Card';

const loginSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

type LoginForm = z.infer<typeof loginSchema>;

const DEMO_ACCOUNTS = [
  { role: 'Super Admin', email: 'superadmin@voltcharge.io' },
  { role: 'Admin', email: 'admin@voltcharge.io' },
  { role: 'CPO', email: 'cpo@voltcharge.io' },
  { role: 'Fleet Manager', email: 'fleet@voltcharge.io' },
  { role: 'Site Manager', email: 'site@voltcharge.io' },
  { role: 'Support Agent', email: 'support@voltcharge.io' },
  { role: 'Driver', email: 'driver@voltcharge.io' },
];

export function LoginPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: 'admin@voltcharge.io', password: 'Password@123' },
  });

  const onSubmit = async (values: LoginForm) => {
    setErrorMsg(null);
    try {
      const data = await authService.login(values);
      dispatch(setCredentials({
        token: data.token,
        refreshToken: data.refreshToken,
        user: data.user,
      }));
      if (data.user.timezone) dispatch(setTimezone(data.user.timezone));
      if (data.user.organization?.defaultCurrency) {
        dispatch(setCurrency(data.user.organization.defaultCurrency));
      }
      navigate(data.user.role === 'Driver' ? '/map' : '/dashboard');
    } catch (err: any) {
      setErrorMsg(err.message || 'Sign-in failed');
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] p-4">
      <div className="w-full max-w-4xl grid gap-6 lg:grid-cols-5 items-stretch">
        <Card className="lg:col-span-3 p-6 sm:p-8 flex flex-col justify-center">
          <div className="mb-6 flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-600 text-white">
              <Bolt className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">
                VoltCharge EV CMS
              </h1>
              <p className="text-xs text-[var(--text-muted)]">
                Enterprise Multi-Tenant Charging Network Platform
              </p>
            </div>
          </div>

          <h2 className="text-base font-semibold text-[var(--text-primary)]">Sign in to Console</h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Authenticate with your organization credentials to manage chargers, sessions, and tariffs.
          </p>

          {errorMsg && (
            <div className="mt-4 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-4">
            <Input
              label="Work Email"
              type="email"
              placeholder="admin@voltcharge.io"
              error={errors.email?.message}
              {...register('email')}
            />
            <Input
              label="Password"
              type="password"
              placeholder="••••••••"
              error={errors.password?.message}
              {...register('password')}
            />
            <Button type="submit" className="w-full" loading={isSubmitting}>
              Sign In
            </Button>
          </form>

          <p className="mt-5 text-center text-xs text-[var(--text-muted)]">
            New operator or driver?{' '}
            <Link to="/register" className="font-medium text-teal-600 hover:underline">
              Create an account
            </Link>
          </p>
        </Card>

        <Card className="lg:col-span-2 bg-[var(--bg-elevated)]/60">
          <CardContent className="space-y-3">
            <div className="flex items-center gap-2 text-teal-600 dark:text-teal-400">
              <ShieldCheck className="h-4 w-4" />
              <span className="text-xs font-semibold uppercase tracking-wider">
                RBAC Sandbox Accounts
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              Click any role below to populate credentials (password:{' '}
              <code className="font-mono text-[var(--text-primary)]">Password@123</code>).
            </p>
            <div className="space-y-1.5 pt-1">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => {
                    setValue('email', acc.email);
                    setValue('password', 'Password@123');
                  }}
                  className="w-full flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-left text-xs hover:border-teal-500 transition-colors cursor-pointer"
                >
                  <span className="font-medium text-[var(--text-primary)]">{acc.role}</span>
                  <span className="font-mono text-[11px] text-[var(--text-muted)]">{acc.email}</span>
                </button>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
