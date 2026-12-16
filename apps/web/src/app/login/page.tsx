'use client';

import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '@/components/providers/app-providers';
import { AlertBanner, Button, Card, Input, Label, Spinner } from '@/components/ui/primitives';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { vehicleApi } from '@/lib/api-client';

export default function LoginPage() {
  const { user, isHydrating, login } = useAuth();
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isHydrating && user) {
      router.replace('/dashboard');
    }
  }, [isHydrating, user, router]);

  const mutation = useMutation({
    mutationFn: async () => {
      await login({ email: email.trim().toLowerCase(), password });
      const vehicles = await vehicleApi.list(false);
      return vehicles;
    },
    onSuccess: (vehicles) => {
      router.replace(vehicles.length === 0 ? '/onboarding' : '/dashboard');
    },
    onError: (err) => {
      setErrorMessage(err instanceof Error ? err.message : 'Gagal masuk ke akun.');
    },
  });

  if (isHydrating || user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner label="Memeriksa sesi..." />
      </div>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-5 py-10">
      <div className="mb-4 flex justify-end">
        <ThemeToggle variant="icon" />
      </div>
      <div className="mb-6 text-center">
        <Link href="/" className="inline-flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-sm font-bold text-white">
            JO
          </span>
          <span className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            JejakOdo
          </span>
        </Link>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          Masuk untuk mengelola catatan motor Anda
        </p>
      </div>

      <Card className="p-6">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setErrorMessage(null);
            mutation.mutate();
          }}
        >
          {errorMessage && <AlertBanner tone="danger" title="Login Gagal" description={errorMessage} />}

          <div>
            <Label htmlFor="login-email">Email</Label>
            <Input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              placeholder="nama@contoh.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1"
            />
          </div>

          <div>
            <Label htmlFor="login-password">Password</Label>
            <Input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              placeholder="Minimal 8 karakter"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1"
            />
          </div>

          <Button type="submit" size="lg" className="w-full" loading={mutation.isPending}>
            Masuk
          </Button>
        </form>

        <p className="mt-5 text-center text-xs text-slate-600 dark:text-slate-400">
          Belum punya akun?{' '}
          <Link
            href="/register"
            className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
          >
            Daftar di sini
          </Link>
        </p>
      </Card>
    </main>
  );
}
