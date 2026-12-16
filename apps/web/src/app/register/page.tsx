'use client';

import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '@/components/providers/app-providers';
import { AlertBanner, Button, Card, Input, Label, Select, Spinner } from '@/components/ui/primitives';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { ApiClientError } from '@/lib/api-client';

const TIMEZONES = [
  { value: 'Asia/Jakarta', label: 'WIB (Asia/Jakarta)' },
  { value: 'Asia/Makassar', label: 'WITA (Asia/Makassar)' },
  { value: 'Asia/Jayapura', label: 'WIT (Asia/Jayapura)' },
];

export default function RegisterPage() {
  const { user, isHydrating, register } = useAuth();
  const router = useRouter();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [timezone, setTimezone] = useState('Asia/Jakarta');
  const [errorState, setErrorState] = useState<{
    title: string;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!isHydrating && user) {
      router.replace('/dashboard');
    }
  }, [isHydrating, user, router]);

  const mutation = useMutation({
    mutationFn: () =>
      register({
        name: name.trim(),
        email: email.trim().toLowerCase(),
        password,
        timezone,
      }),
    onSuccess: () => {
      router.replace('/onboarding');
    },
    onError: (err) => {
      if (err instanceof ApiClientError && err.code === 'REGISTRATION_DISABLED') {
        setErrorState({
          title: 'Registrasi Ditutup',
          message:
            'Registrasi akun baru saat ini dinonaktifkan pada instance ini. Hubungi administrator atau masuk dengan akun yang sudah terdaftar.',
        });
        return;
      }
      setErrorState({
        title: 'Registrasi Gagal',
        message: err instanceof Error ? err.message : 'Gagal membuat akun baru.',
      });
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
          Buat akun pribadi untuk mulai melacak motor
        </p>
      </div>

      <Card className="p-6">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setErrorState(null);
            mutation.mutate();
          }}
        >
          {errorState && (
            <AlertBanner
              tone="danger"
              title={errorState.title}
              description={errorState.message}
            />
          )}

          <div>
            <Label htmlFor="reg-name">Nama Lengkap</Label>
            <Input
              id="reg-name"
              required
              maxLength={80}
              placeholder="cth. Budi Santoso"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1"
            />
          </div>

          <div>
            <Label htmlFor="reg-email">Email</Label>
            <Input
              id="reg-email"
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
            <Label htmlFor="reg-password">Password</Label>
            <Input
              id="reg-password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              placeholder="Minimal 8 karakter"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1"
            />
          </div>

          <div>
            <Label htmlFor="reg-tz">Zona Waktu</Label>
            <Select
              id="reg-tz"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="mt-1"
            >
              {TIMEZONES.map((tz) => (
                <option key={tz.value} value={tz.value}>
                  {tz.label}
                </option>
              ))}
            </Select>
          </div>

          <Button type="submit" size="lg" className="w-full" loading={mutation.isPending}>
            Daftar Sekarang
          </Button>
        </form>

        <p className="mt-5 text-center text-xs text-slate-600 dark:text-slate-400">
          Sudah punya akun?{' '}
          <Link
            href="/login"
            className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
          >
            Masuk di sini
          </Link>
        </p>
      </Card>
    </main>
  );
}
