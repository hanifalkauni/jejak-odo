'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { AlertBanner, Button, Input, Label, Modal } from '@/components/ui/primitives';
import { vehicleApi } from '@/lib/api-client';
import {
  formatDateTimeId,
  formatKm,
  localDatetimeToIso,
  toLocalDatetimeInputValue,
} from '@/lib/format';
import type { RecordOdometerResetResponse, VehicleDto } from '@/lib/types';

export function OdometerResetModal({
  open,
  onClose,
  vehicle,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  vehicle: VehicleDto;
  onSuccess?: (result: RecordOdometerResetResponse) => void;
}) {
  const queryClient = useQueryClient();

  const [previousOdometer, setPreviousOdometer] = useState('');
  const [newOdometer, setNewOdometer] = useState('0');
  const [resetAtLocal, setResetAtLocal] = useState('');
  const [notes, setNotes] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMessage(null);
    setPreviousOdometer(String(vehicle.currentOdometer));
    setNewOdometer('0');
    setResetAtLocal(toLocalDatetimeInputValue(new Date()));
    setNotes('');
  }, [open, vehicle.currentOdometer]);

  const resetsQuery = useQuery({
    queryKey: ['odometer-resets', vehicle.id],
    queryFn: () => vehicleApi.listOdometerResets(vehicle.id),
    enabled: open,
  });

  const prevNum = Number(previousOdometer);
  const newNum = Number(newOdometer);
  const previewOffsetAdded =
    Number.isFinite(prevNum) && Number.isFinite(newNum) && prevNum >= vehicle.currentOdometer && newNum >= 0
      ? Math.max(0, prevNum - newNum)
      : 0;
  const previewTotalOffset = vehicle.odometerOffset + previewOffsetAdded;
  const previewEffective =
    Number.isFinite(newNum) && newNum >= 0 ? previewTotalOffset + newNum : vehicle.effectiveCurrentOdo;

  const mutation = useMutation({
    mutationFn: async () => {
      if (!Number.isInteger(prevNum) || prevNum < vehicle.currentOdometer) {
        throw new Error(
          `Odometer akhir spidometer lama minimal ${formatKm(vehicle.currentOdometer)}.`,
        );
      }
      if (!Number.isInteger(newNum) || newNum < 0) {
        throw new Error('Odometer awal spidometer baru wajib >= 0.');
      }
      const resetAtIso = localDatetimeToIso(resetAtLocal);
      return vehicleApi.recordOdometerReset(vehicle.id, {
        previousOdometer: prevNum,
        newOdometer: newNum,
        ...(resetAtIso ? { resetAt: resetAtIso } : {}),
        notes: notes.trim() ? notes.trim() : null,
      });
    },
    onSuccess: async (res) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['vehicles'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['maintenance-items'] }),
        queryClient.invalidateQueries({ queryKey: ['odometer-resets'] }),
        queryClient.invalidateQueries({ queryKey: ['analytics-fuel-trend'] }),
        queryClient.invalidateQueries({ queryKey: ['analytics-expenses'] }),
      ]);
      onSuccess?.(res);
      onClose();
    },
    onError: (err) => {
      setErrorMessage(err instanceof Error ? err.message : 'Gagal mencatat penggantian spidometer.');
    },
  });

  const pastResets = resetsQuery.data ?? [];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Ganti Spidometer / Reset Odometer — ${vehicle.name}`}
      description="Offset historis disimpan agar jadwal servis & total jarak tempuh tetap akurat."
    >
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-center text-xs dark:border-slate-800 dark:bg-slate-800/60">
          <div>
            <p className="text-slate-500 dark:text-slate-400">Odo Layar</p>
            <p className="font-bold text-slate-900 tabular-nums dark:text-slate-100">
              {formatKm(vehicle.currentOdometer)}
            </p>
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-400">Offset</p>
            <p className="font-bold text-slate-900 tabular-nums dark:text-slate-100">
              {formatKm(vehicle.odometerOffset)}
            </p>
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-400">Total Efektif</p>
            <p className="font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
              {formatKm(vehicle.effectiveCurrentOdo)}
            </p>
          </div>
        </div>

        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setErrorMessage(null);
            mutation.mutate();
          }}
        >
          {errorMessage && (
            <AlertBanner tone="danger" title="Gagal Menyimpan" description={errorMessage} />
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="or-prev">Odometer Akhir Spido Lama (km) *</Label>
              <Input
                id="or-prev"
                type="number"
                min={vehicle.currentOdometer}
                required
                value={previousOdometer}
                onChange={(e) => setPreviousOdometer(e.target.value)}
                className="mt-1 tabular-nums"
              />
            </div>
            <div>
              <Label htmlFor="or-new">Odometer Awal Spido Baru (km) *</Label>
              <Input
                id="or-new"
                type="number"
                min={0}
                required
                value={newOdometer}
                onChange={(e) => setNewOdometer(e.target.value)}
                className="mt-1 tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="or-date">Waktu Penggantian</Label>
              <Input
                id="or-date"
                type="datetime-local"
                value={resetAtLocal}
                onChange={(e) => setResetAtLocal(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="or-notes">Catatan (Opsional)</Label>
              <Input
                id="or-notes"
                maxLength={255}
                placeholder="cth. Ganti panel digital OEM"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="mt-1"
              />
            </div>
          </div>

          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-950 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200">
            <p className="tabular-nums">
              Pratinjau: offset baru menjadi <strong>{formatKm(previewTotalOffset)}</strong> •
              Total jarak efektif terjaga di <strong>{formatKm(previewEffective)}</strong>.
            </p>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <Button type="button" variant="outline" onClick={onClose}>
              Batal
            </Button>
            <Button type="submit" loading={mutation.isPending}>
              Simpan Ganti Spidometer
            </Button>
          </div>
        </form>

        {pastResets.length > 0 && (
          <div className="space-y-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Riwayat Ganti Spidometer ({pastResets.length})
            </p>
            <div className="max-h-36 space-y-1.5 overflow-y-auto">
              {pastResets.map((r) => (
                <div
                  key={r.id}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300"
                >
                  <p className="font-semibold text-slate-800 tabular-nums dark:text-slate-100">
                    {formatKm(r.previousOdometer)} → {formatKm(r.newOdometer)} (offset +
                    {formatKm(r.offsetAdded)})
                  </p>
                  <p>
                    {formatDateTimeId(r.resetAt)}
                    {r.notes ? ` • ${r.notes}` : ''}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
