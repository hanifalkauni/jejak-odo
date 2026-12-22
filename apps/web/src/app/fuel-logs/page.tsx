'use client';

import { FUEL_CALCULATION_STATUSES, type FuelCalculationStatus } from '@jejakodo/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Fuel, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { FuelLogModal } from '@/components/modals/fuel-log-modal';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Label,
  Modal,
  Select,
  Spinner,
} from '@/components/ui/primitives';
import { fuelApi } from '@/lib/api-client';
import {
  formatDateTimeId,
  formatKm,
  formatKmpl,
  formatLiters,
  formatRupiah,
  fuelStatusMeta,
} from '@/lib/format';
import type { FuelLogDto, VehicleDto } from '@/lib/types';

function FuelLogsContent({ activeVehicle }: { activeVehicle: VehicleDto }) {
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<FuelCalculationStatus | ''>('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingLog, setEditingLog] = useState<FuelLogDto | null>(null);
  const [deletingLog, setDeletingLog] = useState<FuelLogDto | null>(null);
  const [anomalyLogId, setAnomalyLogId] = useState<string | null>(null);
  const [flashMessage, setFlashMessage] = useState<string | null>(null);

  const fuelQuery = useQuery({
    queryKey: [
      'fuel-logs',
      activeVehicle.id,
      { page, status: statusFilter || undefined, from: fromDate || undefined, to: toDate || undefined },
    ],
    queryFn: () =>
      fuelApi.list(activeVehicle.id, {
        page,
        limit: 15,
        status: statusFilter || undefined,
        from: fromDate || undefined,
        to: toDate || undefined,
      }),
  });

  const deleteMutation = useMutation({
    mutationFn: (logId: string) => fuelApi.delete(activeVehicle.id, logId),
    onSuccess: async (res) => {
      setDeletingLog(null);
      setFlashMessage(
        `Catatan BBM dihapus. Odometer motor dihitung ulang menjadi ${formatKm(res.newCurrentOdometer)}.`,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['fuel-logs'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['vehicles'] }),
        queryClient.invalidateQueries({ queryKey: ['maintenance-items'] }),
        queryClient.invalidateQueries({ queryKey: ['analytics-fuel-trend'] }),
        queryClient.invalidateQueries({ queryKey: ['analytics-expenses'] }),
      ]);
    },
  });

  const markMissedMutation = useMutation({
    mutationFn: (logId: string) =>
      fuelApi.update(activeVehicle.id, logId, { missedPrevious: true, confirmWarnings: true }),
    onSuccess: async () => {
      setAnomalyLogId(null);
      setFlashMessage('Catatan ditandai sebagai Lupa Catat Sebelumnya.');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['fuel-logs'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['analytics-fuel-trend'] }),
        queryClient.invalidateQueries({ queryKey: ['analytics-expenses'] }),
      ]);
    },
  });

  const logs = fuelQuery.data?.items ?? [];
  const meta = fuelQuery.data?.meta;
  const totalPages = meta ? Math.max(1, Math.ceil(meta.total / meta.limit)) : 1;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Riwayat Pengisian BBM
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {activeVehicle.name} • Mendukung entri backdated &amp; rekalkulasi rantai otomatis
          </p>
        </div>
        <Button
          onClick={() => {
            setEditingLog(null);
            setModalOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          <span>+ Catat Bensin</span>
        </Button>
      </div>

      {flashMessage && (
        <AlertBanner
          tone="success"
          title="Sukses"
          description={flashMessage}
          onDismiss={() => setFlashMessage(null)}
        />
      )}

      {anomalyLogId && (
        <AlertBanner
          tone="warning"
          title="Anomali Konsumsi BBM Terdeteksi"
          description="Konsumsi km/L melebihi ambang normal Anda. Apakah Anda lupa mencatat pengisian sebelumnya?"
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
                Tutup
              </Button>
            </div>
          }
        />
      )}

      {/* Filter */}
      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <div>
            <Label htmlFor="fl-status">Status Kalkulasi</Label>
            <Select
              id="fl-status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as FuelCalculationStatus | '');
                setPage(1);
              }}
              className="mt-1"
            >
              <option value="">Semua Status</option>
              {FUEL_CALCULATION_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {fuelStatusMeta(s).label}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="fl-from">Dari Tanggal</Label>
            <Input
              id="fl-from"
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPage(1);
              }}
              className="mt-1"
            />
          </div>
          <div>
            <Label htmlFor="fl-to">Sampai Tanggal</Label>
            <Input
              id="fl-to"
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPage(1);
              }}
              className="mt-1"
            />
          </div>
          <div className="flex items-end">
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={() => {
                setStatusFilter('');
                setFromDate('');
                setToDate('');
                setPage(1);
              }}
            >
              Reset Filter
            </Button>
          </div>
        </div>
      </Card>

      {fuelQuery.isLoading ? (
        <Spinner label="Memuat riwayat BBM..." />
      ) : logs.length === 0 ? (
        <EmptyState
          icon={<Fuel className="h-5 w-5" />}
          title="Belum ada catatan BBM"
          description="Catat pengisian bensin pertama Anda untuk mulai melacak konsumsi km/L motor ini."
          action={
            <Button
              onClick={() => {
                setEditingLog(null);
                setModalOpen(true);
              }}
            >
              Catat Bensin Sekarang
            </Button>
          }
        />
      ) : (
        <>
          {/* Mobile Card List */}
          <div className="space-y-3 md:hidden">
            {logs.map((log) => {
              const statusMeta = fuelStatusMeta(log.calculationStatus);
              return (
                <Card key={log.id} className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-slate-900 tabular-nums dark:text-slate-100">
                        {formatKm(log.odometer)} • {formatLiters(log.liters)}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {formatDateTimeId(log.loggedAt)}
                      </p>
                    </div>
                    <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-slate-500 dark:text-slate-400">Konsumsi: </span>
                      <strong className="tabular-nums text-slate-800 dark:text-slate-200">
                        {formatKmpl(log.kmPerLiter)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400">Biaya: </span>
                      <strong className="tabular-nums text-slate-800 dark:text-slate-200">
                        {formatRupiah(log.totalCost)}
                      </strong>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                    <div className="flex flex-wrap gap-1">
                      <Badge tone="neutral">{log.isFull ? 'Full' : log.isReserveMarker ? 'Reserve E' : 'Partial'}</Badge>
                      {log.missedPrevious && <Badge tone="warning">Lupa Catat</Badge>}
                      <Badge tone="info">{log.source}</Badge>
                    </div>
                    <div className="flex gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setEditingLog(log);
                          setModalOpen(true);
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setDeletingLog(log)}>
                        <Trash2 className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
                      </Button>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Desktop Table */}
          <Card className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Tanggal</th>
                  <th className="px-4 py-3 text-right">Odometer</th>
                  <th className="px-4 py-3 text-right">Liter</th>
                  <th className="px-4 py-3 text-right">Biaya</th>
                  <th className="px-4 py-3">Tipe</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Konsumsi</th>
                  <th className="px-4 py-3">Sumber</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {logs.map((log) => {
                  const statusMeta = fuelStatusMeta(log.calculationStatus);
                  return (
                    <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                        {formatDateTimeId(log.loggedAt)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                        {formatKm(log.odometer)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-800 dark:text-slate-200">
                        {formatLiters(log.liters)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-800 dark:text-slate-200">
                        {formatRupiah(log.totalCost)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          <Badge tone="neutral">
                            {log.isFull ? 'Full' : log.isReserveMarker ? 'Reserve' : 'Partial'}
                          </Badge>
                          {log.missedPrevious && <Badge tone="warning">Terlewat</Badge>}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                        {formatKmpl(log.kmPerLiter)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone="info">{log.source}</Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setEditingLog(log);
                              setModalOpen(true);
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setDeletingLog(log)}>
                            <Trash2 className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>

          {/* Pagination */}
          {meta && totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <span>
                Halaman {page} dari {totalPages} ({meta.total} catatan)
              </span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Sebelumnya
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Berikutnya
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      <FuelLogModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingLog(null);
        }}
        vehicle={activeVehicle}
        existingLog={editingLog}
        onSuccess={(res) => {
          setFlashMessage(
            editingLog
              ? `Catatan BBM odo ${formatKm(res.fuelLog.odometer)} diperbarui.`
              : `Catatan BBM odo ${formatKm(res.fuelLog.odometer)} tersimpan.`,
          );
          if (res.warnings.includes('CONSUMPTION_ANOMALY')) {
            setAnomalyLogId(res.fuelLog.id);
          }
        }}
      />

      <Modal
        open={Boolean(deletingLog)}
        onClose={() => setDeletingLog(null)}
        title="Hapus Catatan BBM?"
        description="Rantai perhitungan km/L dan odometer motor akan otomatis direkalkulasi."
        maxWidthClass="max-w-md"
      >
        {deletingLog && (
          <div className="space-y-4">
            <p className="text-xs text-slate-700 dark:text-slate-300">
              Anda akan menghapus log BBM pada <strong>{formatKm(deletingLog.odometer)}</strong> (
              <strong>{formatLiters(deletingLog.liters)}</strong>) tanggal{' '}
              {formatDateTimeId(deletingLog.loggedAt)}.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDeletingLog(null)}>
                Batal
              </Button>
              <Button
                variant="danger"
                loading={deleteMutation.isPending}
                onClick={() => deleteMutation.mutate(deletingLog.id)}
              >
                Ya, Hapus Log
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export default function FuelLogsPage() {
  return (
    <AppShell>
      {({ activeVehicle }) =>
        activeVehicle ? <FuelLogsContent activeVehicle={activeVehicle} /> : null
      }
    </AppShell>
  );
}
