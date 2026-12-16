'use client';

import { ArrowRight, Bike, Fuel, MessageSquare, Wrench } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useAuth } from '@/components/providers/app-providers';
import { Card, Spinner } from '@/components/ui/primitives';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { vehicleApi } from '@/lib/api-client';

export default function HomePage() {
  const { user, isHydrating } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (isHydrating || !user) return;
    let active = true;
    vehicleApi
      .list(false)
      .then((vehicles) => {
        if (!active) return;
        router.replace(vehicles.length === 0 ? '/onboarding' : '/dashboard');
      })
      .catch(() => {
        if (active) router.replace('/dashboard');
      });
    return () => {
      active = false;
    };
  }, [isHydrating, user, router]);

  if (isHydrating || user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner label="Memuat JejakOdo..." />
      </div>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-center px-5 py-12">
      <div className="flex flex-col gap-8">
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-300">
              <span className="h-2 w-2 rounded-full bg-emerald-600 dark:bg-emerald-400" />
              JejakOdo • Catatan BBM &amp; Perawatan Motor
            </div>
            <ThemeToggle variant="icon" />
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl dark:text-slate-100">
            Pantau konsumsi bensin &amp; jadwal servis motor tanpa ribet.
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
            Catat isi bensin langsung dari SPBU lewat Bot Telegram{' '}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-800 dark:bg-slate-800 dark:text-slate-200">
              /bensin 25400 4.2
            </code>{' '}
            atau dashboard web. Hitung km/L aktual otomatis termasuk pengisian partial &amp; deteksi lupa catat.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              href="/login"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700"
            >
              <span>Masuk ke Akun</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/register"
              className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Daftar Akun Baru
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: Fuel,
              title: 'Full-to-Full & Partial',
              desc: 'Akumulasi liter eceran otomatis terselesaikan pada isi penuh berikutnya.',
            },
            {
              icon: Wrench,
              title: 'Oli Dual-Trigger',
              desc: 'Pengingat berbasis jarak (km) dan waktu (bulan) mana yang lebih dulu tercapai.',
            },
            {
              icon: MessageSquare,
              title: 'Telegram Bot Cepat',
              desc: 'Kirim /bensin, /oli, /status, atau /undo dalam hitungan detik dari HP.',
            },
            {
              icon: Bike,
              title: 'Multi-Motor Sinkron',
              desc: 'Kelola lebih dari satu motor dengan motor aktif tersinkronisasi Web & Bot.',
            },
          ].map((feat) => {
            const Icon = feat.icon;
            return (
              <Card key={feat.title} className="p-4">
                <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
                  <Icon className="h-4 w-4" />
                </div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {feat.title}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {feat.desc}
                </p>
              </Card>
            );
          })}
        </div>
      </div>
    </main>
  );
}
