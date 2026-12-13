import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Bolt } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { authService } from '@/services/apiServices';
import { useAppDispatch } from '@/hooks/useAuth';
import { setCredentials } from '@/store/authSlice';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';

const registerSchema = z.object({
  organizationName: z.string().trim().min(2, 'Organization name is required'),
  name: z.string().min(2, 'Full name is required'),
  email: z.string().email('Valid email is required'),
  phone: z.string().optional(),
  password: z.string().min(6, 'Minimum 6 characters'),
});

type RegisterForm = z.infer<typeof registerSchema>;

export function RegisterPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
  });

  const onSubmit = async (values: RegisterForm) => {
    setErrorMsg(null);
    try {
      const data = await authService.register({
        ...values,
        organizationName: values.organizationName,
      });
      dispatch(setCredentials({
        token: data.token,
        refreshToken: data.refreshToken,
        user: data.user,
      }));
      navigate('/dashboard');
    } catch (err: any) {
      setErrorMsg(err.message || 'Registration failed');
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] p-4">
      <Card className="w-full max-w-md p-6 sm:p-8">
        <div className="mb-5 flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-600 text-white">
            <Bolt className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-[var(--text-primary)]">Create VoltCharge Account</h1>
            <p className="text-xs text-[var(--text-muted)]">
              Register your organization and create its first administrator account.
            </p>
          </div>
        </div>

        {errorMsg && (
          <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
          <Input
            label="Organization Name"
            required
            placeholder="e.g. Horizon Charge Network"
            error={errors.organizationName?.message}
            {...register('organizationName')}
          />
          <Input
            label="Full Name"
            placeholder="Jordan Lee"
            error={errors.name?.message}
            {...register('name')}
          />
          <Input
            label="Email Address"
            type="email"
            placeholder="jordan@company.com"
            error={errors.email?.message}
            {...register('email')}
          />
          <Input
            label="Phone"
            placeholder="+91-9876543210"
            error={errors.phone?.message}
            {...register('phone')}
          />
          <Input
            label="Password"
            type="password"
            placeholder="Minimum 6 characters"
            error={errors.password?.message}
            {...register('password')}
          />
          <Button type="submit" className="w-full" loading={isSubmitting}>
            Create Account
          </Button>
        </form>

        <p className="mt-5 text-center text-xs text-[var(--text-muted)]">
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-teal-600 hover:underline">
            Sign in
          </Link>
        </p>
      </Card>
    </div>
  );
}
