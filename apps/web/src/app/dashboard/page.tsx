'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Fuel, Plus, Wrench } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { FuelLogModal } from '@/components/modals/fuel-log-modal';
import { OilChangeModal } from '@/components/modals/oil-change-modal';
import { AlertBanner, Badge, Button, Card, Spinner } from '@/components/ui/primitives';
import { dashboardApi, fuelApi, maintenanceApi } from '@/lib/api-client';
import {
  formatDateId,
  formatKm,
  formatKmpl,
  formatLiters,
  formatRemainingDetail,
  formatRupiah,
  healthStatusMeta,
  oilBaseTypeLabel,
} from '@/lib/format';
import type { VehicleDto } from '@/lib/types';

function DashboardContent({ activeVehicle }: { activeVehicle: VehicleDto }) {
  const queryClient = useQueryClient();
  const [fuelModalOpen, setFuelModalOpen] = useState(false);
  const [oilModalOpen, setOilModalOpen] = useState(false);
  const [anomalyLogId, setAnomalyLogId] = useState<string | null>(null);
  const [flashSuccess, setFlashSuccess] = useState<string | null>(null);

  const dashboardQuery = useQuery({
    queryKey: ['dashboard', activeVehicle.id],
    queryFn: () => dashboardApi.get(activeVehicle.id),
  });

  const itemsQuery = useQuery({
    queryKey: ['maintenance-items', activeVehicle.id, { includeInactive: false }],
    queryFn: () => maintenanceApi.listItems(activeVehicle.id, false),
  });

  const markMissedMutation = useMutation({
    mutationFn: (logId: string) =>
      fuelApi.update(activeVehicle.id, logId, {
        missedPrevious: true,
        confirmWarnings: true,
      }),
    onSuccess: async () => {
      setAnomalyLogId(null);
      setFlashSuccess('Catatan ditandai sebagai Lupa Catat Sebelumnya. Konsumsi dihitung ulang.');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['dashboard', activeVehicle.id] }),
        queryClient.invalidateQueries({ queryKey: ['fuel-logs', activeVehicle.id] }),
        queryClient.invalidateQueries({ queryKey: ['analytics-fuel-trend'] }),
        queryClient.invalidateQueries({ queryKey: ['analytics-expenses'] }),
      ]);
    },
  });

  const dashboard = dashboardQuery.data;
  const items = itemsQuery.data ?? [];
  const oilItem =
    items.find((i) => i.category === 'OIL' && i.name.toLowerCase().includes('mesin')) ??
    items.find((i) => i.category === 'OIL') ??
    null;

  let oilProgressPct = 0;
  if (oilItem && oilItem.intervalKm && oilItem.kmTraveled !== null) {
    oilProgressPct = Math.min(100, Math.max(0, Math.round((oilItem.kmTraveled / oilItem.intervalKm) * 100)));
  }

  const oilHealth = oilItem ? healthStatusMeta(oilItem.healthStatus) : null;

  return (
    <div className="space-y-6">
      {/* Header + Quick CTA */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            Dashboard Telemetry
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {activeVehicle.name}
          </h1>
          <p className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {activeVehicle.brand} {activeVehicle.model} ({activeVehicle.year})
            {activeVehicle.plateNumber ? ` • ${activeVehicle.plateNumber}` : ''} • Odo{' '}
            <strong className="text-slate-700 dark:text-slate-200">
              {formatKm(activeVehicle.currentOdometer)}
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setFuelModalOpen(true)}>
            <Fuel className="h-4 w-4" />
            <span>+ Catat Bensin</span>
          </Button>
          <Button variant="outline" onClick={() => setOilModalOpen(true)}>
            <Wrench className="h-4 w-4" />
            <span>+ Ganti Oli</span>
          </Button>
        </div>
      </div>

      {flashSuccess && (
        <AlertBanner
          tone="success"
          title="Berhasil"
          description={flashSuccess}
          onDismiss={() => setFlashSuccess(null)}
        />
      )}

      {anomalyLogId && (
        <AlertBanner
          tone="warning"
          title="Anomali Konsumsi BBM Terdeteksi"
          description="Angka km/L dari catatan baru berada di luar ambang normal. Jika sebelumnya Anda lupa mencatat pengisian BBM, tandai catatan ini agar statistik tetap akurat."
          action={
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                loading={markMissedMutation.isPending}
                onClick={() => markMissedMutation.mutate(anomalyLogId)}
              >
                Tandai Lupa Catat Sebelumnya
              </Button>
              <Button size="sm" variant="outline" onClick={() => setAnomalyLogId(null)}>
                Abaikan
              </Button>
            </div>
          }
        />
      )}

      {dashboardQuery.isLoading ? (
        <Spinner label="Menghitung statistik dashboard..." />
      ) : dashboard ? (
        <>
          {/* 4 KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Rata-rata Aktual BBM
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
                {formatKmpl(dashboard.fuelMetrics.actual.overallAvgKmpl)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                30 hari terakhir: {formatKmpl(dashboard.fuelMetrics.actual.last30DaysAvgKmpl)}
              </p>
              {dashboard.fuelMetrics.estimated.overallAvgKmpl !== null && (
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 pt-2 dark:border-slate-800">
                  <Badge tone="orange">Estimasi (E-to-E)</Badge>
                  <span className="text-xs font-semibold text-orange-700 tabular-nums dark:text-orange-300">
                    {formatKmpl(dashboard.fuelMetrics.estimated.overallAvgKmpl)}
                  </span>
                </div>
              )}
            </Card>

            <Card className="p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Pengisian Full Terakhir
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
                {formatKmpl(dashboard.fuelMetrics.actual.lastFillKmpl)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                Biaya/km rata-rata: {formatRupiah(dashboard.fuelMetrics.actual.avgCostPerKm)}/km
              </p>
            </Card>

            <Card className="p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Pengeluaran Bulan {dashboard.monthlySummary.month}
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
                {formatRupiah(dashboard.monthlySummary.totalSpend)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                BBM {formatRupiah(dashboard.monthlySummary.totalFuelCost)} • Servis{' '}
                {formatRupiah(dashboard.monthlySummary.totalMaintenanceCost)}
              </p>
            </Card>

            <Card className="p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Total BBM Bulan Ini
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
                {formatLiters(dashboard.monthlySummary.totalFuelLiters)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                Odo efektif: {formatKm(dashboard.vehicle.effectiveCurrentOdo)}
              </p>
            </Card>
          </div>

          {/* Oli Mesin + Alert Komponen */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
            <Card className="flex flex-col justify-between p-5 lg:col-span-3">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      Kesehatan Oli Utama
                    </p>
                    <h2 className="mt-0.5 text-lg font-bold text-slate-900 dark:text-slate-100">
                      {oilItem ? oilItem.name : 'Oli Mesin'}
                    </h2>
                  </div>
                  {oilHealth && <Badge tone={oilHealth.tone}>{oilHealth.label}</Badge>}
                </div>

                {oilItem ? (
                  <div className="mt-4 space-y-3">
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className={`h-full rounded-full transition-all ${
                          oilItem.healthStatus === 'OVERDUE' || oilItem.healthStatus === 'DUE'
                            ? 'bg-rose-600'
                            : oilItem.healthStatus === 'WARNING'
                              ? 'bg-amber-500'
                              : 'bg-emerald-600'
                        }`}
                        style={{ width: `${oilProgressPct}%` }}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">Jenis Oli</p>
                        <p className="font-semibold text-slate-800 dark:text-slate-200">
                          {oilBaseTypeLabel(oilItem.currentOilBaseType)}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">Jatuh Tempo Odo</p>
                        <p className="font-semibold text-slate-800 tabular-nums dark:text-slate-200">
                          {formatKm(oilItem.nextDueOdo)}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">Jatuh Tempo Tanggal</p>
                        <p className="font-semibold text-slate-800 dark:text-slate-200">
                          {formatDateId(oilItem.nextDueDate)}
                        </p>
                      </div>
                    </div>

                    <p className="text-xs font-medium text-slate-600 tabular-nums dark:text-slate-300">
                      Status:{' '}
                      <strong>
                        {formatRemainingDetail(oilItem.kmRemaining, oilItem.daysRemaining)}
                      </strong>
                    </p>
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                    Data komponen oli mesin belum tersedia.
                  </p>
                )}
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                <Link
                  href="/maintenance"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  <span>Kelola semua komponen</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Button size="sm" onClick={() => setOilModalOpen(true)}>
                  <Plus className="h-3.5 w-3.5" />
                  <span>Catat Ganti Oli</span>
                </Button>
              </div>
            </Card>

            <Card className="flex flex-col justify-between p-5 lg:col-span-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Komponen Perlu Perhatian
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Urutan prioritas perawatan berdasarkan km dan waktu.
                </p>

                <div className="mt-4 space-y-2.5">
                  {dashboard.topMaintenanceAlerts.length === 0 ? (
                    <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                      Semua komponen terjadwal dalam kondisi aman atau belum diinisialisasi.
                    </p>
                  ) : (
                    dashboard.topMaintenanceAlerts.map((alert) => {
                      const meta = healthStatusMeta(alert.status);
                      return (
                        <div
                          key={alert.maintenanceItemId}
                          className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-800/60"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {alert.name}
                            </p>
                            <p className="truncate text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                              {formatRemainingDetail(alert.kmRemaining, alert.daysRemaining)}
                            </p>
                          </div>
                          <Badge tone={meta.tone}>{meta.label}</Badge>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
                <Link
                  href="/fuel-logs"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-emerald-700 dark:text-slate-300 dark:hover:text-emerald-400"
                >
                  <span>Lihat riwayat lengkap BBM</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </Card>
          </div>
        </>
      ) : null}

      <FuelLogModal
        open={fuelModalOpen}
        onClose={() => setFuelModalOpen(false)}
        vehicle={activeVehicle}
        onSuccess={(res) => {
          setFlashSuccess(`Catatan BBM odo ${formatKm(res.fuelLog.odometer)} berhasil disimpan.`);
          if (res.warnings.includes('CONSUMPTION_ANOMALY')) {
            setAnomalyLogId(res.fuelLog.id);
          } else {
            setAnomalyLogId(null);
          }
        }}
      />

      <OilChangeModal
        open={oilModalOpen}
        onClose={() => setOilModalOpen(false)}
        vehicle={activeVehicle}
        items={items}
        defaultItemId={oilItem?.id}
        onSuccess={(res) => {
          setFlashSuccess(
            `Perawatan "${res.item.name}" pada odo ${formatKm(res.log.odometer)} berhasil disimpan.`,
          );
        }}
      />
    </div>
  );
}

export default function DashboardPage() {
  return (
    <AppShell>
      {({ activeVehicle }) =>
        activeVehicle ? <DashboardContent activeVehicle={activeVehicle} /> : null
      }
    </AppShell>
  );
}
