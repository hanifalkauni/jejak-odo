'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  Bike,
  Fuel,
  Gauge,
  LogOut,
  Settings,
  Wrench,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { useAuth } from '@/components/providers/app-providers';
import { cn, Spinner } from '@/components/ui/primitives';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { vehicleApi } from '@/lib/api-client';
import { formatKm } from '@/lib/format';
import type { VehicleDto } from '@/lib/types';

const NAV_ITEMS = [
  { href: '/dashboard', label: 'Dashboard', shortLabel: 'Ringkas', icon: Gauge },
  { href: '/fuel-logs', label: 'Riwayat BBM', shortLabel: 'BBM', icon: Fuel },
  { href: '/maintenance', label: 'Oli & Servis', shortLabel: 'Servis', icon: Wrench },
  { href: '/analytics', label: 'Analitik & TCO', shortLabel: 'Analitik', icon: BarChart3 },
  { href: '/garage', label: 'Garasi Motor', shortLabel: 'Garasi', icon: Bike },
  { href: '/settings', label: 'Pengaturan', shortLabel: 'Atur', icon: Settings },
] as const;

export function AppShell({
  children,
  requireVehicle = true,
}: {
  children: (ctx: {
    vehicles: VehicleDto[];
    activeVehicle: VehicleDto | null;
  }) => ReactNode;
  requireVehicle?: boolean;
}) {
  const { user, isHydrating, logout, setUser } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!isHydrating && !user) {
      router.replace('/login');
    }
  }, [isHydrating, user, router]);

  const vehiclesQuery = useQuery({
    queryKey: ['vehicles', { includeArchived: false }],
    queryFn: () => vehicleApi.list(false),
    enabled: Boolean(user),
  });

  const switchDefaultMutation = useMutation({
    mutationFn: (vehicleId: string) => vehicleApi.setDefault(vehicleId),
    onSuccess: async (updatedVehicle) => {
      if (user) {
        setUser({ ...user, defaultVehicleId: updatedVehicle.id });
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['vehicles'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['fuel-logs'] }),
        queryClient.invalidateQueries({ queryKey: ['maintenance-items'] }),
        queryClient.invalidateQueries({ queryKey: ['maintenance-logs'] }),
        queryClient.invalidateQueries({ queryKey: ['analytics-fuel-trend'] }),
        queryClient.invalidateQueries({ queryKey: ['analytics-expenses'] }),
      ]);
    },
  });

  if (isHydrating || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner label="Memeriksa sesi akun..." />
      </div>
    );
  }

  const vehicles = vehiclesQuery.data ?? [];
  const activeVehicle =
    vehicles.find((v) => v.id === user.defaultVehicleId) ??
    vehicles.find((v) => v.isDefault) ??
    vehicles[0] ??
    null;

  if (requireVehicle && vehiclesQuery.isFetched && vehicles.length === 0) {
    return (
      <div className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center gap-4 px-6 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400">
          <Bike className="h-6 w-6" />
        </div>
        <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
          Belum Ada Motor di Garasi
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Tambahkan motor pertama Anda untuk mulai mencatat konsumsi BBM dan jadwal ganti oli.
        </p>
        <Link
          href="/onboarding"
          className="inline-flex h-10 items-center justify-center rounded-lg bg-emerald-600 px-5 text-sm font-medium text-white hover:bg-emerald-700"
        >
          Mulai Tambah Motor
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-20 transition-colors md:flex md:pb-0 dark:bg-slate-950">
      {/* Sidebar Desktop */}
      <aside className="hidden md:sticky md:top-0 md:flex md:h-screen md:w-64 md:shrink-0 md:flex-col md:border-r md:border-slate-200 md:bg-white dark:md:border-slate-800 dark:md:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <Link href="/dashboard" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-sm font-bold text-white">
              JO
            </span>
            <div>
              <span className="block text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100">
                JejakOdo
              </span>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                Telemetry Motor
              </span>
            </div>
          </Link>
          <ThemeToggle variant="icon" />
        </div>

        {/* Vehicle Switcher Sidebar */}
        {vehicles.length > 0 && (
          <div className="border-b border-slate-100 px-4 py-3 dark:border-slate-800">
            <label
              htmlFor="desktop-vehicle-switcher"
              className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500"
            >
              Motor Aktif
            </label>
            <select
              id="desktop-vehicle-switcher"
              value={activeVehicle?.id ?? ''}
              disabled={switchDefaultMutation.isPending}
              onChange={(e) => {
                if (e.target.value) switchDefaultMutation.mutate(e.target.value);
              }}
              className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-800 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({formatKm(v.currentOdometer)})
                </option>
              ))}
            </select>
          </div>
        )}

        <nav className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                  active
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-slate-100 p-4 dark:border-slate-800">
          <div className="mb-3 truncate">
            <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
              {user.name}
            </p>
            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={async () => {
              await logout();
              router.replace('/login');
            }}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Keluar</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Mobile Header */}
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur-xs md:hidden dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex items-center justify-between gap-2">
            <Link href="/dashboard" className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-md bg-emerald-600 text-xs font-bold text-white">
                JO
              </span>
              <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                JejakOdo
              </span>
            </Link>

            <div className="flex items-center gap-2">
              {vehicles.length > 0 && (
                <select
                  aria-label="Pilih Motor Aktif"
                  value={activeVehicle?.id ?? ''}
                  disabled={switchDefaultMutation.isPending}
                  onChange={(e) => {
                    if (e.target.value) switchDefaultMutation.mutate(e.target.value);
                  }}
                  className="h-8 max-w-[165px] truncate rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs font-semibold text-slate-800 focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} • {formatKm(v.currentOdometer)}
                    </option>
                  ))}
                </select>
              )}
              <ThemeToggle variant="icon" />
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-5 sm:px-6 sm:py-7">
          {vehiclesQuery.isLoading ? (
            <Spinner label="Memuat data garasi..." />
          ) : (
            children({ vehicles, activeVehicle })
          )}
        </main>
      </div>

      {/* Bottom Tab Nav Mobile */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t border-slate-200 bg-white/95 backdrop-blur-xs md:hidden dark:border-slate-800 dark:bg-slate-900/95">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium',
                active
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400',
              )}
            >
              <Icon className="h-4 w-4" />
              <span>{item.shortLabel}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
