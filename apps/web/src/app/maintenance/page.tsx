'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2, Wrench } from 'lucide-react';
import { useState } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { OilChangeModal } from '@/components/modals/oil-change-modal';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Label,
  Modal,
  Spinner,
} from '@/components/ui/primitives';
import { maintenanceApi } from '@/lib/api-client';
import {
  formatDateId,
  formatDateTimeId,
  formatKm,
  formatRemainingDetail,
  formatRupiah,
  healthStatusMeta,
  oilBaseTypeLabel,
} from '@/lib/format';
import type { MaintenanceItemDto, MaintenanceLogDto, VehicleDto } from '@/lib/types';

function MaintenanceContent({ activeVehicle }: { activeVehicle: VehicleDto }) {
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<'items' | 'logs'>('items');
  const [logPage, setLogPage] = useState(1);

  const [logModalOpen, setLogModalOpen] = useState(false);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [editingItem, setEditingItem] = useState<MaintenanceItemDto | null>(null);
  const [deletingLog, setDeletingLog] = useState<MaintenanceLogDto | null>(null);

  const [intervalKm, setIntervalKm] = useState('');
  const [intervalMonths, setIntervalMonths] = useState('');
  const [intervalOilCycles, setIntervalOilCycles] = useState('');
  const [isCustomLocked, setIsCustomLocked] = useState(false);

  const [flashMessage, setFlashMessage] = useState<string | null>(null);

  const itemsQuery = useQuery({
    queryKey: ['maintenance-items', activeVehicle.id, { includeInactive: false }],
    queryFn: () => maintenanceApi.listItems(activeVehicle.id, false),
  });

  const logsQuery = useQuery({
    queryKey: ['maintenance-logs', activeVehicle.id, { page: logPage }],
    queryFn: () => maintenanceApi.listLogs(activeVehicle.id, { page: logPage, limit: 15 }),
  });

  const updateItemMutation = useMutation({
    mutationFn: async () => {
      if (!editingItem) return;
      await maintenanceApi.updateItem(activeVehicle.id, editingItem.id, {
        intervalKm: intervalKm.trim() ? Number(intervalKm) : null,
        intervalMonths: intervalMonths.trim() ? Number(intervalMonths) : null,
        intervalOilCycles: intervalOilCycles.trim() ? Number(intervalOilCycles) : null,
        isCustomIntervalLocked: isCustomLocked,
      });
    },
    onSuccess: async () => {
      setEditingItem(null);
      setFlashMessage('Interval komponen perawatan berhasil diperbarui.');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['maintenance-items'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
    },
  });

  const deleteLogMutation = useMutation({
    mutationFn: (logId: string) => maintenanceApi.deleteLog(activeVehicle.id, logId),
    onSuccess: async (res) => {
      setDeletingLog(null);
      setFlashMessage(
        `Log servis dihapus & jadwal komponen dihitung ulang. Odo motor kini ${formatKm(res.newCurrentOdometer)}.`,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['maintenance-items'] }),
        queryClient.invalidateQueries({ queryKey: ['maintenance-logs'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['vehicles'] }),
      ]);
    },
  });

  const items = itemsQuery.data ?? [];
  const itemNameMap = new Map(items.map((i) => [i.id, i.name]));
  const logs = logsQuery.data?.items ?? [];
  const meta = logsQuery.data?.meta;
  const totalPages = meta ? Math.max(1, Math.ceil(meta.total / meta.limit)) : 1;

  const openEditItem = (item: MaintenanceItemDto) => {
    setEditingItem(item);
    setIntervalKm(item.intervalKm !== null ? String(item.intervalKm) : '');
    setIntervalMonths(item.intervalMonths !== null ? String(item.intervalMonths) : '');
    setIntervalOilCycles(item.intervalOilCycles !== null ? String(item.intervalOilCycles) : '');
    setIsCustomLocked(item.isCustomIntervalLocked);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Oli &amp; Perawatan Komponen
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {activeVehicle.name} • Odo {formatKm(activeVehicle.currentOdometer)}
          </p>
        </div>
        <Button
          onClick={() => {
            setSelectedItemId(null);
            setLogModalOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          <span>+ Catat Servis / Ganti Oli</span>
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

      {/* Tabs */}
      <div className="flex gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setTab('items')}
          className={`cursor-pointer rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
            tab === 'items'
              ? 'bg-emerald-600 text-white'
              : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          Komponen &amp; Jadwal ({items.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('logs')}
          className={`cursor-pointer rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
            tab === 'logs'
              ? 'bg-emerald-600 text-white'
              : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          Riwayat Servis
        </button>
      </div>

      {tab === 'items' ? (
        itemsQuery.isLoading ? (
          <Spinner label="Memuat daftar komponen..." />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Wrench className="h-5 w-5" />}
            title="Belum ada komponen perawatan"
            description="Komponen standar seharusnya otomatis dibuat saat menambah motor."
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {items.map((item) => {
              const statusMeta = healthStatusMeta(item.healthStatus);
              return (
                <Card key={item.id} className="flex flex-col justify-between p-4">
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {item.name}
                        </h2>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {item.actionType === 'REPLACE' ? 'Penggantian' : 'Pengecekan / Servis'}
                          {item.category === 'OIL' && item.currentOilBaseType
                            ? ` • ${oilBaseTypeLabel(item.currentOilBaseType)}`
                            : ''}
                        </p>
                      </div>
                      <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                    </div>

                    <div className="mt-3 space-y-1.5 rounded-lg bg-slate-50 p-3 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                      <p className="tabular-nums">
                        Terakhir:{' '}
                        <strong className="text-slate-800 dark:text-slate-100">
                          {item.lastServiceOdo !== null
                            ? `${formatKm(item.lastServiceOdo)} (${formatDateId(item.lastServiceDate)})`
                            : 'Belum pernah dicatat'}
                        </strong>
                      </p>
                      <p className="tabular-nums">
                        Jadwal berikutnya:{' '}
                        <strong className="text-slate-800 dark:text-slate-100">
                          {item.nextDueOdo !== null || item.nextDueDate !== null
                            ? `${item.nextDueOdo !== null ? formatKm(item.nextDueOdo) : '—'} / ${formatDateId(item.nextDueDate)}`
                            : 'Menunggu catatan awal'}
                        </strong>
                      </p>
                      <p className="tabular-nums">
                        Interval:{' '}
                        <span>
                          {item.intervalKm ? `${formatKm(item.intervalKm)}` : ''}
                          {item.intervalKm && item.intervalMonths ? ' atau ' : ''}
                          {item.intervalMonths ? `${item.intervalMonths} bln` : ''}
                          {item.intervalOilCycles
                            ? ` (${item.oilCyclesSinceLast}/${item.intervalOilCycles} ganti oli)`
                            : ''}
                        </span>
                      </p>
                      {item.healthStatus !== 'UNINITIALIZED' && (
                        <p className="font-medium text-slate-800 tabular-nums dark:text-slate-100">
                          Sisa: {formatRemainingDetail(item.kmRemaining, item.daysRemaining)}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
                    <Button size="sm" variant="outline" onClick={() => openEditItem(item)}>
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Atur Interval</span>
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => {
                        setSelectedItemId(item.id);
                        setLogModalOpen(true);
                      }}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Catat {item.actionType === 'REPLACE' ? 'Ganti' : 'Servis'}</span>
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        )
      ) : logsQuery.isLoading ? (
        <Spinner label="Memuat riwayat servis..." />
      ) : logs.length === 0 ? (
        <EmptyState
          icon={<Wrench className="h-5 w-5" />}
          title="Belum ada riwayat perawatan"
          description="Mulai catat ganti oli atau servis komponen untuk melacak jadwal perawatan motor Anda."
          action={
            <Button onClick={() => setLogModalOpen(true)}>Catat Servis Pertama</Button>
          }
        />
      ) : (
        <div className="space-y-3">
          {logs.map((log) => (
            <Card key={log.id} className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {itemNameMap.get(log.maintenanceItemId) ?? 'Komponen Perawatan'}
                  </h3>
                  <Badge tone="info">{log.source}</Badge>
                  {log.oilBaseType && (
                    <Badge tone="neutral">{oilBaseTypeLabel(log.oilBaseType)}</Badge>
                  )}
                </div>
                <p className="text-xs text-slate-600 tabular-nums dark:text-slate-300">
                  Odo <strong>{formatKm(log.odometer)}</strong> • {formatDateTimeId(log.servicedAt)}
                  {log.cost !== null ? ` • ${formatRupiah(log.cost)}` : ''}
                </p>
                {(log.brandOrSpec || log.notes) && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {[log.brandOrSpec, log.notes].filter(Boolean).join(' — ')}
                  </p>
                )}
              </div>

              <Button size="sm" variant="outline" onClick={() => setDeletingLog(log)}>
                <Trash2 className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
                <span>Hapus</span>
              </Button>
            </Card>
          ))}

          {meta && totalPages > 1 && (
            <div className="flex items-center justify-between pt-2 text-xs text-slate-600 dark:text-slate-400">
              <span>
                Halaman {logPage} dari {totalPages}
              </span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={logPage <= 1}
                  onClick={() => setLogPage((p) => Math.max(1, p - 1))}
                >
                  Sebelumnya
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={logPage >= totalPages}
                  onClick={() => setLogPage((p) => p + 1)}
                >
                  Berikutnya
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      <OilChangeModal
        open={logModalOpen}
        onClose={() => setLogModalOpen(false)}
        vehicle={activeVehicle}
        items={items}
        defaultItemId={selectedItemId}
        onSuccess={(res) => {
          setFlashMessage(
            `Catatan "${res.item.name}" pada odo ${formatKm(res.log.odometer)} berhasil disimpan.`,
          );
        }}
      />

      <Modal
        open={Boolean(editingItem)}
        onClose={() => setEditingItem(null)}
        title={`Atur Interval — ${editingItem?.name ?? ''}`}
        description="Kosongkan field jika tidak menggunakan pemicu tersebut."
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            updateItemMutation.mutate();
          }}
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="int-km">Interval Jarak (km)</Label>
              <Input
                id="int-km"
                type="number"
                min={1}
                value={intervalKm}
                onChange={(e) => setIntervalKm(e.target.value)}
                className="mt-1 tabular-nums"
              />
            </div>
            <div>
              <Label htmlFor="int-mo">Interval Waktu (bulan)</Label>
              <Input
                id="int-mo"
                type="number"
                min={1}
                value={intervalMonths}
                onChange={(e) => setIntervalMonths(e.target.value)}
                className="mt-1 tabular-nums"
              />
            </div>
            <div>
              <Label htmlFor="int-cycles">Siklus Ganti Oli</Label>
              <Input
                id="int-cycles"
                type="number"
                min={1}
                value={intervalOilCycles}
                onChange={(e) => setIntervalOilCycles(e.target.value)}
                className="mt-1 tabular-nums"
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={isCustomLocked}
              onChange={(e) => setIsCustomLocked(e.target.checked)}
              className="h-4 w-4 accent-emerald-600"
            />
            <span>Kunci interval custom agar tidak tertimpa preset otomatis saat ganti jenis oli</span>
          </label>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <Button type="button" variant="outline" onClick={() => setEditingItem(null)}>
              Batal
            </Button>
            <Button type="submit" loading={updateItemMutation.isPending}>
              Simpan Interval
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(deletingLog)}
        onClose={() => setDeletingLog(null)}
        title="Hapus Log Perawatan?"
        description="Status kesehatan dan jadwal servis berikutnya akan dikembalikan ke log sebelumnya."
        maxWidthClass="max-w-md"
      >
        {deletingLog && (
          <div className="space-y-4">
            <p className="text-xs text-slate-700 dark:text-slate-300">
              Hapus catatan servis{' '}
              <strong>{itemNameMap.get(deletingLog.maintenanceItemId) ?? 'Komponen'}</strong> pada{' '}
              <strong>{formatKm(deletingLog.odometer)}</strong>?
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDeletingLog(null)}>
                Batal
              </Button>
              <Button
                variant="danger"
                loading={deleteLogMutation.isPending}
                onClick={() => deleteLogMutation.mutate(deletingLog.id)}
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

export default function MaintenancePage() {
  return (
    <AppShell>
      {({ activeVehicle }) =>
        activeVehicle ? <MaintenanceContent activeVehicle={activeVehicle} /> : null
      }
    </AppShell>
  );
}
