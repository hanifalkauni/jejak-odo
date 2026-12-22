'use client';

import { MAINTENANCE_ACTION_TYPES, type MaintenanceActionType } from '@jejakodo/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, BellOff, Pencil, Plus, ReceiptText, Trash2, Wrench } from 'lucide-react';
import { useState } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { CustomItemModal } from '@/components/modals/custom-item-modal';
import { OilChangeModal } from '@/components/modals/oil-change-modal';
import { ServiceSessionModal } from '@/components/modals/service-session-modal';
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

  const [tab, setTab] = useState<'items' | 'sessions' | 'logs'>('items');
  const [includeInactive, setIncludeInactive] = useState(false);
  const [logPage, setLogPage] = useState(1);

  const [logModalOpen, setLogModalOpen] = useState(false);
  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [customItemModalOpen, setCustomItemModalOpen] = useState(false);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [editingItem, setEditingItem] = useState<MaintenanceItemDto | null>(null);
  const [deletingLog, setDeletingLog] = useState<MaintenanceLogDto | null>(null);

  const [editName, setEditName] = useState('');
  const [editActionType, setEditActionType] = useState<MaintenanceActionType>('REPLACE');
  const [intervalKm, setIntervalKm] = useState('');
  const [intervalMonths, setIntervalMonths] = useState('');
  const [intervalOilCycles, setIntervalOilCycles] = useState('');
  const [warningKmOverride, setWarningKmOverride] = useState('');
  const [warningDaysOverride, setWarningDaysOverride] = useState('');
  const [isCustomLocked, setIsCustomLocked] = useState(false);
  const [editIsActive, setEditIsActive] = useState(true);

  const [flashMessage, setFlashMessage] = useState<string | null>(null);

  const itemsQuery = useQuery({
    queryKey: ['maintenance-items', activeVehicle.id, { includeInactive }],
    queryFn: () => maintenanceApi.listItems(activeVehicle.id, includeInactive),
  });

  const sessionsQuery = useQuery({
    queryKey: ['service-sessions', activeVehicle.id],
    queryFn: () => maintenanceApi.listSessions(activeVehicle.id),
  });

  const logsQuery = useQuery({
    queryKey: ['maintenance-logs', activeVehicle.id, { page: logPage }],
    queryFn: () => maintenanceApi.listLogs(activeVehicle.id, { page: logPage, limit: 15 }),
  });

  const updateItemMutation = useMutation({
    mutationFn: async () => {
      if (!editingItem) return;
      await maintenanceApi.updateItem(activeVehicle.id, editingItem.id, {
        name: editName.trim(),
        actionType: editActionType,
        intervalKm: intervalKm.trim() ? Number(intervalKm) : null,
        intervalMonths: intervalMonths.trim() ? Number(intervalMonths) : null,
        intervalOilCycles: intervalOilCycles.trim() ? Number(intervalOilCycles) : null,
        warningKmOverride: warningKmOverride.trim() ? Number(warningKmOverride) : null,
        warningDaysOverride: warningDaysOverride.trim() ? Number(warningDaysOverride) : null,
        isCustomIntervalLocked: isCustomLocked,
        isActive: editIsActive,
      });
    },
    onSuccess: async () => {
      setEditingItem(null);
      setFlashMessage('Pengaturan komponen perawatan berhasil diperbarui.');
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
        queryClient.invalidateQueries({ queryKey: ['service-sessions'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['vehicles'] }),
        queryClient.invalidateQueries({ queryKey: ['analytics-expenses'] }),
      ]);
    },
  });

  const snoozeMutation = useMutation({
    mutationFn: ({ itemId, days }: { itemId: string; days: number }) =>
      days > 0
        ? maintenanceApi.snoozeItem(activeVehicle.id, itemId, days)
        : maintenanceApi.unsnoozeItem(activeVehicle.id, itemId),
    onSuccess: async (updated) => {
      setFlashMessage(
        updated.isSnoozed && updated.snoozedUntil
          ? `Pengingat "${updated.name}" ditunda hingga ${formatDateId(updated.snoozedUntil)}.`
          : `Pengingat "${updated.name}" kembali aktif.`,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['maintenance-items'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
    },
  });

  const items = itemsQuery.data ?? [];
  const sessions = sessionsQuery.data ?? [];
  const itemNameMap = new Map(items.map((i) => [i.id, i.name]));
  const logs = logsQuery.data?.items ?? [];
  const meta = logsQuery.data?.meta;
  const totalPages = meta ? Math.max(1, Math.ceil(meta.total / meta.limit)) : 1;

  const openEditItem = (item: MaintenanceItemDto) => {
    setEditingItem(item);
    setEditName(item.name);
    setEditActionType(item.actionType);
    setIntervalKm(item.intervalKm !== null ? String(item.intervalKm) : '');
    setIntervalMonths(item.intervalMonths !== null ? String(item.intervalMonths) : '');
    setIntervalOilCycles(item.intervalOilCycles !== null ? String(item.intervalOilCycles) : '');
    setWarningKmOverride(item.warningKmOverride !== null ? String(item.warningKmOverride) : '');
    setWarningDaysOverride(
      item.warningDaysOverride !== null ? String(item.warningDaysOverride) : '',
    );
    setIsCustomLocked(item.isCustomIntervalLocked);
    setEditIsActive(item.isActive);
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

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setCustomItemModalOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            <span>Komponen Kustom</span>
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setSessionModalOpen(true)}>
            <ReceiptText className="h-3.5 w-3.5" />
            <span>Nota Servis</span>
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setSelectedItemId(null);
              setLogModalOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Catat 1 Item</span>
          </Button>
        </div>
      </div>

      {flashMessage && (
        <AlertBanner
          tone="success"
          title="Sukses"
          description={flashMessage}
          onDismiss={() => setFlashMessage(null)}
        />
      )}

      {/* Tabs + Show Inactive */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
        <div className="flex flex-wrap gap-2">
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
            onClick={() => setTab('sessions')}
            className={`cursor-pointer rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              tab === 'sessions'
                ? 'bg-emerald-600 text-white'
                : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            Nota Bengkel ({sessions.length})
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
            Semua Log
          </button>
        </div>

        {tab === 'items' && (
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={includeInactive}
              onChange={(e) => setIncludeInactive(e.target.checked)}
              className="h-4 w-4 accent-emerald-600"
            />
            <span>Tampilkan nonaktif</span>
          </label>
        )}
      </div>

      {tab === 'items' ? (
        itemsQuery.isLoading ? (
          <Spinner label="Memuat daftar komponen..." />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Wrench className="h-5 w-5" />}
            title="Belum ada komponen perawatan"
            description="Tambahkan komponen kustom untuk mulai melacak jadwal servis motor ini."
            action={
              <Button onClick={() => setCustomItemModalOpen(true)}>+ Komponen Kustom</Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {items.map((item) => {
              const statusMeta = healthStatusMeta(item.healthStatus);
              return (
                <Card
                  key={item.id}
                  className={`flex flex-col justify-between p-4 ${!item.isActive ? 'opacity-65' : ''}`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            {item.name}
                          </h2>
                          {item.isCustom && <Badge tone="info">Kustom</Badge>}
                          {item.isSnoozed && item.snoozedUntil && (
                            <Badge tone="neutral">
                              Snooze s/d {formatDateId(item.snoozedUntil)}
                            </Badge>
                          )}
                          {!item.isActive && <Badge tone="neutral">Nonaktif</Badge>}
                        </div>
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
                    {item.isActive && item.isSnoozed ? (
                      <Button
                        size="sm"
                        variant="outline"
                        loading={
                          snoozeMutation.isPending &&
                          snoozeMutation.variables?.itemId === item.id
                        }
                        onClick={() => snoozeMutation.mutate({ itemId: item.id, days: 0 })}
                      >
                        <Bell className="h-3.5 w-3.5" />
                        <span>Batalkan Snooze</span>
                      </Button>
                    ) : (
                      item.isActive &&
                      (item.healthStatus === 'WARNING' ||
                        item.healthStatus === 'DUE' ||
                        item.healthStatus === 'OVERDUE') && (
                        <Button
                          size="sm"
                          variant="outline"
                          loading={
                            snoozeMutation.isPending &&
                            snoozeMutation.variables?.itemId === item.id
                          }
                          onClick={() => snoozeMutation.mutate({ itemId: item.id, days: 7 })}
                        >
                          <BellOff className="h-3.5 w-3.5" />
                          <span>Snooze 7 Hari</span>
                        </Button>
                      )
                    )}
                    <Button size="sm" variant="outline" onClick={() => openEditItem(item)}>
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Atur</span>
                    </Button>
                    {item.isActive && (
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
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )
      ) : tab === 'sessions' ? (
        sessionsQuery.isLoading ? (
          <Spinner label="Memuat nota bengkel..." />
        ) : sessions.length === 0 ? (
          <EmptyState
            icon={<ReceiptText className="h-5 w-5" />}
            title="Belum ada nota servis bengkel"
            description="Catat kunjungan bengkel multi-komponen (misalnya Oli Mesin + Filter Oli + Busi + biaya jasa) dalam satu nota."
            action={
              <Button onClick={() => setSessionModalOpen(true)}>+ Catat Nota Servis</Button>
            }
          />
        ) : (
          <div className="space-y-3">
            {sessions.map((session) => (
              <Card key={session.id} className="space-y-3 p-4">
                <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {session.workshopName || 'Kunjungan Bengkel'}
                    </h3>
                    <p className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                      Odo <strong className="text-slate-800 dark:text-slate-200">{formatKm(session.odometer)}</strong> •{' '}
                      {formatDateTimeId(session.servicedAt)}
                    </p>
                  </div>
                  <div className="text-left sm:text-right">
                    <p className="text-sm font-bold text-slate-900 tabular-nums dark:text-slate-100">
                      {formatRupiah(session.totalCost)}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                      Jasa: {formatRupiah(session.laborCost)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {session.logs.map((log) => (
                    <Badge key={log.id} tone="success">
                      {log.itemName}
                      {log.cost !== null ? ` (${formatRupiah(log.cost)})` : ''}
                    </Badge>
                  ))}
                </div>

                {session.notes && (
                  <p className="text-xs text-slate-600 dark:text-slate-400">{session.notes}</p>
                )}
              </Card>
            ))}
          </div>
        )
      ) : logsQuery.isLoading ? (
        <Spinner label="Memuat riwayat servis..." />
      ) : logs.length === 0 ? (
        <EmptyState
          icon={<Wrench className="h-5 w-5" />}
          title="Belum ada riwayat perawatan"
          description="Mulai catat ganti oli atau servis komponen untuk melacak jadwal perawatan motor Anda."
          action={<Button onClick={() => setLogModalOpen(true)}>Catat Servis Pertama</Button>}
        />
      ) : (
        <div className="space-y-3">
          {logs.map((log) => (
            <Card
              key={log.id}
              className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {itemNameMap.get(log.maintenanceItemId) ?? 'Komponen Perawatan'}
                  </h3>
                  <Badge tone="info">{log.source}</Badge>
                  {log.serviceSessionId && <Badge tone="warning">Nota Bengkel</Badge>}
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
        items={items.filter((i) => i.isActive)}
        defaultItemId={selectedItemId}
        onSuccess={(res) => {
          setFlashMessage(
            `Catatan "${res.item.name}" pada odo ${formatKm(res.log.odometer)} berhasil disimpan.`,
          );
        }}
      />

      <ServiceSessionModal
        open={sessionModalOpen}
        onClose={() => setSessionModalOpen(false)}
        vehicle={activeVehicle}
        items={items}
        onSuccess={(res) => {
          setFlashMessage(
            `Nota servis (${res.session.logs.length} komponen) pada odo ${formatKm(res.session.odometer)} berhasil disimpan.`,
          );
        }}
      />

      <CustomItemModal
        open={customItemModalOpen}
        onClose={() => setCustomItemModalOpen(false)}
        vehicle={activeVehicle}
        onCreated={(created) => {
          setFlashMessage(`Komponen kustom "${created.name}" berhasil ditambahkan.`);
        }}
      />

      <Modal
        open={Boolean(editingItem)}
        onClose={() => setEditingItem(null)}
        title={`Atur Komponen — ${editingItem?.name ?? ''}`}
        description="Ubah nama, jenis tindakan, interval, atau nonaktifkan (mute) komponen."
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            updateItemMutation.mutate();
          }}
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="edit-item-name">Nama Komponen</Label>
              <Input
                id="edit-item-name"
                required
                maxLength={80}
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="edit-item-action">Jenis Tindakan</Label>
              <Select
                id="edit-item-action"
                value={editActionType}
                onChange={(e) => setEditActionType(e.target.value as MaintenanceActionType)}
                className="mt-1"
              >
                {MAINTENANCE_ACTION_TYPES.map((a) => (
                  <option key={a} value={a}>
                    {a === 'REPLACE' ? 'Ganti (REPLACE)' : 'Servis / Cek (SERVICE)'}
                  </option>
                ))}
              </Select>
            </div>
          </div>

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

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="warn-km">Override Warning (km)</Label>
              <Input
                id="warn-km"
                type="number"
                min={1}
                placeholder="Default otomatis"
                value={warningKmOverride}
                onChange={(e) => setWarningKmOverride(e.target.value)}
                className="mt-1 tabular-nums"
              />
            </div>
            <div>
              <Label htmlFor="warn-days">Override Warning (hari)</Label>
              <Input
                id="warn-days"
                type="number"
                min={1}
                placeholder="Default otomatis"
                value={warningDaysOverride}
                onChange={(e) => setWarningDaysOverride(e.target.value)}
                className="mt-1 tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={isCustomLocked}
                onChange={(e) => setIsCustomLocked(e.target.checked)}
                className="h-4 w-4 accent-emerald-600"
              />
              <span>Kunci interval custom agar tidak tertimpa preset otomatis saat ganti oli</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={editIsActive}
                onChange={(e) => setEditIsActive(e.target.checked)}
                className="h-4 w-4 accent-emerald-600"
              />
              <span>Aktifkan pengingat komponen ini (hapus centang untuk mute)</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <Button type="button" variant="outline" onClick={() => setEditingItem(null)}>
              Batal
            </Button>
            <Button type="submit" loading={updateItemMutation.isPending}>
              Simpan Perubahan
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
