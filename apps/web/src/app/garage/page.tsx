'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ArchiveRestore, Bike, CheckCircle2, Gauge, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { OdometerResetModal } from '@/components/modals/odometer-reset-modal';
import { VehicleFormModal } from '@/components/modals/vehicle-form-modal';
import { useAuth } from '@/components/providers/app-providers';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  EmptyState,
  Modal,
  Spinner,
} from '@/components/ui/primitives';
import { vehicleApi } from '@/lib/api-client';
import {
  coolingTypeLabel,
  formatKm,
  healthStatusMeta,
  vehicleTypeLabel,
} from '@/lib/format';
import type { VehicleDto } from '@/lib/types';

function GarageContent() {
  const { user, setUser } = useAuth();
  const queryClient = useQueryClient();

  const [includeArchived, setIncludeArchived] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<VehicleDto | null>(null);
  const [resetVehicle, setResetVehicle] = useState<VehicleDto | null>(null);
  const [deletingVehicle, setDeletingVehicle] = useState<VehicleDto | null>(null);
  const [flashMessage, setFlashMessage] = useState<string | null>(null);

  const vehiclesQuery = useQuery({
    queryKey: ['vehicles', { includeArchived }],
    queryFn: () => vehicleApi.list(includeArchived),
  });

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['vehicles'] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
    ]);
  };

  const setDefaultMutation = useMutation({
    mutationFn: (vehicleId: string) => vehicleApi.setDefault(vehicleId),
    onSuccess: async (updated) => {
      if (user) setUser({ ...user, defaultVehicleId: updated.id });
      setFlashMessage(`"${updated.name}" sekarang menjadi motor aktif default (Web & Telegram).`);
      await invalidateAll();
    },
  });

  const archiveMutation = useMutation({
    mutationFn: ({ id, archived }: { id: string; archived: boolean }) =>
      vehicleApi.archive(id, archived),
    onSuccess: async (updated) => {
      setFlashMessage(
        updated.isArchived
          ? `"${updated.name}" berhasil diarsipkan.`
          : `"${updated.name}" dipulihkan ke garasi aktif.`,
      );
      await invalidateAll();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => vehicleApi.delete(id),
    onSuccess: async () => {
      const deletedName = deletingVehicle?.name ?? 'Motor';
      setDeletingVehicle(null);
      setFlashMessage(`"${deletedName}" beserta seluruh log BBM dan servisnya telah dihapus.`);
      await invalidateAll();
    },
  });

  const vehicles = vehiclesQuery.data ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Garasi Motor</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Kelola banyak motor; motor aktif default otomatis dipakai oleh Bot Telegram.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
              className="h-4 w-4 accent-emerald-600"
            />
            <span>Tampilkan arsip</span>
          </label>
          <Button
            onClick={() => {
              setEditingVehicle(null);
              setFormOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            <span>+ Tambah Motor</span>
          </Button>
        </div>
      </div>

      {flashMessage && (
        <AlertBanner
          tone="success"
          title="Garasi Diperbarui"
          description={flashMessage}
          onDismiss={() => setFlashMessage(null)}
        />
      )}

      {vehiclesQuery.isLoading ? (
        <Spinner label="Memuat daftar motor..." />
      ) : vehicles.length === 0 ? (
        <EmptyState
          icon={<Bike className="h-5 w-5" />}
          title="Belum ada motor terdaftar"
          description="Tambahkan sepeda motor pertama Anda untuk mulai melacak BBM dan jadwal perawatan."
          action={
            <Button
              onClick={() => {
                setEditingVehicle(null);
                setFormOpen(true);
              }}
            >
              + Tambah Motor Pertama
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {vehicles.map((v) => {
            const healthMeta = v.worstHealthStatus
              ? healthStatusMeta(v.worstHealthStatus)
              : null;

            return (
              <Card
                key={v.id}
                className={`flex flex-col justify-between p-5 ${
                  v.isArchived ? 'bg-slate-50/80 opacity-80 dark:bg-slate-900/50' : ''
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                          {v.name}
                        </h2>
                        {v.isDefault && <Badge tone="success">Aktif Default</Badge>}
                        {v.isArchived && <Badge tone="neutral">Diarsipkan</Badge>}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                        {v.brand} {v.model} ({v.year})
                        {v.plateNumber ? ` • ${v.plateNumber}` : ''}
                      </p>
                    </div>
                    {healthMeta && !v.isArchived && (
                      <Badge tone={healthMeta.tone}>{healthMeta.label}</Badge>
                    )}
                  </div>

                  <dl className="mt-4 grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800/60">
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">Odometer</dt>
                      <dd className="font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                        {formatKm(v.currentOdometer)}
                      </dd>
                      {v.odometerOffset > 0 && (
                        <dd className="text-[11px] font-medium text-emerald-700 tabular-nums dark:text-emerald-400">
                          Total efektif: {formatKm(v.effectiveCurrentOdo)}
                        </dd>
                      )}
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">Tangki</dt>
                      <dd className="font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                        {v.tankCapacity} L
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">Transmisi</dt>
                      <dd className="font-medium text-slate-800 dark:text-slate-200">
                        {vehicleTypeLabel(v.type)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">Pendingin</dt>
                      <dd className="font-medium text-slate-800 dark:text-slate-200">
                        {coolingTypeLabel(v.coolingType)}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  {!v.isDefault && !v.isArchived && (
                    <Button
                      size="sm"
                      variant="primary"
                      loading={setDefaultMutation.isPending}
                      onClick={() => setDefaultMutation.mutate(v.id)}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Jadikan Aktif</span>
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditingVehicle(v);
                      setFormOpen(true);
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Edit</span>
                  </Button>
                  {!v.isArchived && (
                    <Button size="sm" variant="outline" onClick={() => setResetVehicle(v)}>
                      <Gauge className="h-3.5 w-3.5" />
                      <span>Ganti Spido</span>
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    loading={archiveMutation.isPending}
                    onClick={() => archiveMutation.mutate({ id: v.id, archived: !v.isArchived })}
                  >
                    {v.isArchived ? (
                      <>
                        <ArchiveRestore className="h-3.5 w-3.5" />
                        <span>Pulihkan</span>
                      </>
                    ) : (
                      <>
                        <Archive className="h-3.5 w-3.5" />
                        <span>Arsipkan</span>
                      </>
                    )}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setDeletingVehicle(v)}>
                    <Trash2 className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <VehicleFormModal
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingVehicle(null);
        }}
        existingVehicle={editingVehicle}
        onCreated={(v) => {
          setFlashMessage(`Motor "${v.name}" berhasil ditambahkan ke garasi.`);
        }}
      />

      {resetVehicle && (
        <OdometerResetModal
          open={Boolean(resetVehicle)}
          onClose={() => setResetVehicle(null)}
          vehicle={resetVehicle}
          onSuccess={(res) => {
            setFlashMessage(
              `Penggantian spidometer tercatat. Odo layar: ${formatKm(res.vehicle.currentOdometer)} • Total efektif: ${formatKm(res.vehicle.effectiveCurrentOdo)}.`,
            );
          }}
        />
      )}

      <Modal
        open={Boolean(deletingVehicle)}
        onClose={() => setDeletingVehicle(null)}
        title="Hapus Motor Permanen?"
        description="Tindakan ini tidak dapat dibatalkan."
        maxWidthClass="max-w-md"
      >
        {deletingVehicle && (
          <div className="space-y-4">
            <p className="text-xs text-slate-700 dark:text-slate-300">
              Semua catatan BBM dan riwayat servis untuk motor{' '}
              <strong>{deletingVehicle.name}</strong> akan ikut terhapus permanen. Gunakan fitur{' '}
              <em>Arsipkan</em> jika Anda hanya ingin menonaktifkan motor sementara.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDeletingVehicle(null)}>
                Batal
              </Button>
              <Button
                variant="danger"
                loading={deleteMutation.isPending}
                onClick={() => deleteMutation.mutate(deletingVehicle.id)}
              >
                Hapus Permanen
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export default function GaragePage() {
  return <AppShell requireVehicle={false}>{() => <GarageContent />}</AppShell>;
}
