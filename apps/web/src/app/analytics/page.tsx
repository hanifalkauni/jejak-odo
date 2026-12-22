'use client';

import type { FuelTrendRange } from '@jejakodo/shared';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, Fuel, Gauge, TrendingUp, Wrench } from 'lucide-react';
import { useState } from 'react';
import {
  FuelTrendChart,
  MonthlyExpensesChart,
  formatMonthShort,
} from '@/components/charts/analytics-charts';
import { AppShell } from '@/components/layout/app-shell';
import { AlertBanner, Badge, Card, EmptyState, Spinner } from '@/components/ui/primitives';
import { analyticsApi } from '@/lib/api-client';
import { formatKm, formatKmpl, formatRupiah } from '@/lib/format';
import type { VehicleDto } from '@/lib/types';

const RANGE_OPTIONS: ReadonlyArray<{ value: FuelTrendRange; label: string }> = [
  { value: '30d', label: '30 Hari' },
  { value: '90d', label: '90 Hari' },
  { value: '1y', label: '1 Tahun' },
  { value: 'all', label: 'Semua' },
];

const MONTH_OPTIONS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 3, label: '3 Bln' },
  { value: 6, label: '6 Bln' },
  { value: 12, label: '12 Bln' },
];

function AnalyticsContent({ activeVehicle }: { activeVehicle: VehicleDto }) {
  const [range, setRange] = useState<FuelTrendRange>('90d');
  const [months, setMonths] = useState<number>(6);

  const trendQuery = useQuery({
    queryKey: ['analytics-fuel-trend', activeVehicle.id, range],
    queryFn: () => analyticsApi.getFuelTrend(activeVehicle.id, range),
  });

  const expensesQuery = useQuery({
    queryKey: ['analytics-expenses', activeVehicle.id, months],
    queryFn: () => analyticsApi.getExpenses(activeVehicle.id, months),
  });

  const trend = trendQuery.data;
  const expenses = expensesQuery.data;
  const tco = expenses?.tco;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          Analitik &amp; Total Biaya Kepemilikan (TCO)
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {activeVehicle.name} • Odo {formatKm(activeVehicle.currentOdometer)}
          {activeVehicle.odometerOffset > 0
            ? ` (Total efektif ${formatKm(activeVehicle.effectiveCurrentOdo)})`
            : ''}
        </p>
      </div>

      {(trendQuery.isError || expensesQuery.isError) && (
        <AlertBanner
          tone="danger"
          title="Gagal memuat data analitik"
          description="Pastikan koneksi Anda stabil lalu muat ulang halaman."
        />
      )}

      {/* TCO KPI Grid */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Total TCO Motor</span>
            <BarChart3 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="mt-2 text-lg font-bold text-slate-900 tabular-nums dark:text-slate-100">
            {expensesQuery.isLoading ? '—' : formatRupiah(tco?.totalCost ?? 0)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Akumulasi BBM + servis + jasa
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Total Biaya BBM</span>
            <Fuel className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="mt-2 text-lg font-bold text-slate-900 tabular-nums dark:text-slate-100">
            {expensesQuery.isLoading ? '—' : formatRupiah(tco?.fuelCost ?? 0)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {(tco?.totalLiters ?? 0).toLocaleString('id-ID', { maximumFractionDigits: 2 })} L tercatat
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Total Servis &amp; Part</span>
            <Wrench className="h-4 w-4 text-sky-600 dark:text-sky-400" />
          </div>
          <p className="mt-2 text-lg font-bold text-slate-900 tabular-nums dark:text-slate-100">
            {expensesQuery.isLoading ? '—' : formatRupiah(tco?.maintenanceCost ?? 0)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Termasuk biaya jasa nota bengkel
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Biaya per KM (TCO)</span>
            <Gauge className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="mt-2 text-lg font-bold text-slate-900 tabular-nums dark:text-slate-100">
            {expensesQuery.isLoading
              ? '—'
              : tco?.costPerKm !== null && tco?.costPerKm !== undefined
                ? `${formatRupiah(tco.costPerKm)}/km`
                : '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            Jarak tercatat: {formatKm(tco?.totalTrackedDistanceKm ?? 0)}
          </p>
        </Card>
      </div>

      {/* Fuel Efficiency Trend Card */}
      <Card className="p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
              <TrendingUp className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>Tren Efisiensi BBM (km/L)</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Seri <strong className="text-emerald-700 dark:text-emerald-400">Aktual</strong>{' '}
              (Full-to-Full) dipisahkan dari{' '}
              <strong className="text-amber-700 dark:text-amber-400">Estimasi</strong> (E-to-E).
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setRange(opt.value)}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  range === opt.value
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {trend && (
          <div className="mt-4 flex flex-wrap gap-2">
            <Badge tone="success">
              Rata-rata Aktual: {formatKmpl(trend.summary.actualAvgKmpl)} ({trend.summary.actualCount} log)
            </Badge>
            {trend.summary.actualMinKmpl !== null && trend.summary.actualMaxKmpl !== null && (
              <Badge tone="neutral">
                Rentang Aktual: {formatKmpl(trend.summary.actualMinKmpl)} –{' '}
                {formatKmpl(trend.summary.actualMaxKmpl)}
              </Badge>
            )}
            {trend.summary.avgCostPerKm !== null && (
              <Badge tone="info">BBM/km Aktual: {formatRupiah(trend.summary.avgCostPerKm)}/km</Badge>
            )}
            {trend.summary.estimatedCount > 0 && (
              <Badge tone="warning">
                Rata-rata Estimasi: {formatKmpl(trend.summary.estimatedAvgKmpl)} (
                {trend.summary.estimatedCount} log)
              </Badge>
            )}
          </div>
        )}

        <div className="mt-5">
          {trendQuery.isLoading ? (
            <Spinner label="Memuat grafik efisiensi BBM..." />
          ) : !trend || trend.points.length === 0 ? (
            <EmptyState
              icon={<TrendingUp className="h-5 w-5" />}
              title="Belum ada titik efisiensi pada rentang ini"
              description="Catat minimal dua pengisian Full Tank (atau Reserve E-to-E) untuk melihat tren km/L."
            />
          ) : (
            <FuelTrendChart points={trend.points} />
          )}
        </div>
      </Card>

      {/* Monthly Expenses Card */}
      <Card className="p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
              <BarChart3 className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              <span>Pengeluaran Bulanan (BBM vs Servis)</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Total biaya operasional bulanan berdasarkan zona waktu akun Anda.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {MONTH_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setMonths(opt.value)}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  months === opt.value
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5">
          {expensesQuery.isLoading ? (
            <Spinner label="Memuat grafik pengeluaran bulanan..." />
          ) : !expenses ? (
            <EmptyState
              icon={<BarChart3 className="h-5 w-5" />}
              title="Belum ada data pengeluaran"
              description="Catat pengisian BBM atau servis untuk melihat grafik pengeluaran bulanan."
            />
          ) : (
            <>
              <MonthlyExpensesChart monthly={expenses.monthly} />

              <div className="mt-5 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full min-w-[460px] text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Bulan</th>
                      <th className="px-3 py-2 text-right font-semibold">Liter BBM</th>
                      <th className="px-3 py-2 text-right font-semibold">Biaya BBM</th>
                      <th className="px-3 py-2 text-right font-semibold">Servis &amp; Part</th>
                      <th className="px-3 py-2 text-right font-semibold">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums dark:divide-slate-800">
                    {[...expenses.monthly].reverse().map((row) => (
                      <tr key={row.month} className="text-slate-700 dark:text-slate-300">
                        <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                          {formatMonthShort(row.month)}
                        </td>
                        <td className="px-3 py-2 text-right">
                          {row.fuelLiters.toLocaleString('id-ID', { maximumFractionDigits: 2 })} L
                        </td>
                        <td className="px-3 py-2 text-right">{formatRupiah(row.fuelCost)}</td>
                        <td className="px-3 py-2 text-right">
                          {formatRupiah(row.maintenanceCost)}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-slate-900 dark:text-slate-100">
                          {formatRupiah(row.totalCost)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}

export default function AnalyticsPage() {
  return (
    <AppShell>
      {({ activeVehicle }) =>
        activeVehicle ? <AnalyticsContent activeVehicle={activeVehicle} /> : null
      }
    </AppShell>
  );
}
