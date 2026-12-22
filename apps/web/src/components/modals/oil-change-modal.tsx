'use client';

import { OIL_BASE_TYPES, type CreateMaintenanceLogInput, type OilBaseType } from '@jejakodo/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { AlertBanner, Button, Input, Label, Modal, Select } from '@/components/ui/primitives';
import { maintenanceApi } from '@/lib/api-client';
import {
  formatKm,
  localDatetimeToIso,
  oilBaseTypeLabel,
  toLocalDatetimeInputValue,
} from '@/lib/format';
import type {
  MaintenanceItemDto,
  RecordMaintenanceLogResponse,
  VehicleDto,
} from '@/lib/types';

export function OilChangeModal({
  open,
  onClose,
  vehicle,
  items,
  defaultItemId,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  vehicle: VehicleDto;
  items: MaintenanceItemDto[];
  defaultItemId?: string | null;
  onSuccess?: (result: RecordMaintenanceLogResponse) => void;
}) {
  const queryClient = useQueryClient();

  const [itemId, setItemId] = useState('');
  const [odometer, setOdometer] = useState('');
  const [servicedAtLocal, setServicedAtLocal] = useState('');
  const [oilBaseType, setOilBaseType] = useState<OilBaseType>('SEMI_SYNTHETIC');
  const [updateIntervalToPreset, setUpdateIntervalToPreset] = useState(true);
  const [brandOrSpec, setBrandOrSpec] = useState('');
  const [cost, setCost] = useState('');
  const [notes, setNotes] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMessage(null);
    const oilDefault =
      items.find((i) => i.id === defaultItemId) ??
      items.find((i) => i.category === 'OIL' && i.name.toLowerCase().includes('mesin')) ??
      items.find((i) => i.category === 'OIL') ??
      items[0];
    setItemId(oilDefault?.id ?? '');
    setOdometer(String(vehicle.currentOdometer));
    setServicedAtLocal(toLocalDatetimeInputValue(new Date()));
    setOilBaseType(oilDefault?.currentOilBaseType ?? 'SEMI_SYNTHETIC');
    setUpdateIntervalToPreset(true);
    setBrandOrSpec('');
    setCost('');
    setNotes('');
  }, [open, defaultItemId, items, vehicle.currentOdometer]);

  const selectedItem = items.find((i) => i.id === itemId);
  const isOilCategory = selectedItem?.category === 'OIL';

  const mutation = useMutation({
    mutationFn: async () => {
      if (!itemId) {
        throw new Error('Pilih komponen perawatan terlebih dahulu.');
      }
      const odoNum = Number(odometer);
      if (!Number.isInteger(odoNum) || odoNum < 0) {
        throw new Error('Odometer wajib berupa bilangan bulat >= 0.');
      }
      const costNum = cost.trim() ? Math.round(Number(cost)) : null;
      const servicedAtIso = localDatetimeToIso(servicedAtLocal);

      const payload: CreateMaintenanceLogInput = {
        maintenanceItemId: itemId,
        odometer: odoNum,
        ...(servicedAtIso ? { servicedAt: servicedAtIso } : {}),
        cost: costNum,
        oilBaseType: isOilCategory ? oilBaseType : null,
        brandOrSpec: brandOrSpec.trim() ? brandOrSpec.trim() : null,
        updateIntervalToPreset: isOilCategory ? updateIntervalToPreset : true,
        notes: notes.trim() ? notes.trim() : null,
      };
      return maintenanceApi.createLog(vehicle.id, payload);
    },
    onSuccess: async (result) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['maintenance-items'] }),
        queryClient.invalidateQueries({ queryKey: ['maintenance-logs'] }),
        queryClient.invalidateQueries({ queryKey: ['vehicles'] }),
        queryClient.invalidateQueries({ queryKey: ['analytics-expenses'] }),
      ]);
      onSuccess?.(result);
      onClose();
    },
    onError: (err) => {
      setErrorMessage(err instanceof Error ? err.message : 'Gagal mencatat servis.');
    },
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isOilCategory ? 'Catat Ganti Oli / Servis' : 'Catat Perawatan Komponen'}
      description={`${vehicle.name} • Odo terakhir ${formatKm(vehicle.currentOdometer)}`}
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate();
        }}
      >
        {errorMessage && <AlertBanner tone="danger" title="Gagal Menyimpan" description={errorMessage} />}

        <div>
          <Label htmlFor="maint-item">Komponen Perawatan *</Label>
          <Select
            id="maint-item"
            value={itemId}
            onChange={(e) => setItemId(e.target.value)}
            className="mt-1"
          >
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} ({item.actionType === 'REPLACE' ? 'Ganti' : 'Servis'})
              </option>
            ))}
          </Select>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="maint-odo">Odometer Saat Servis (km) *</Label>
            <Input
              id="maint-odo"
              type="number"
              min={0}
              required
              value={odometer}
              onChange={(e) => setOdometer(e.target.value)}
              className="mt-1 tabular-nums"
            />
          </div>
          <div>
            <Label htmlFor="maint-date">Tanggal &amp; Jam Servis</Label>
            <Input
              id="maint-date"
              type="datetime-local"
              value={servicedAtLocal}
              onChange={(e) => setServicedAtLocal(e.target.value)}
              className="mt-1"
            />
          </div>
        </div>

        {isOilCategory && (
          <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60">
            <div>
              <Label htmlFor="oil-base-type">Jenis Base Oil</Label>
              <Select
                id="oil-base-type"
                value={oilBaseType}
                onChange={(e) => setOilBaseType(e.target.value as OilBaseType)}
                className="mt-1"
              >
                {OIL_BASE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {oilBaseTypeLabel(t)}
                  </option>
                ))}
              </Select>
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={updateIntervalToPreset}
                onChange={(e) => setUpdateIntervalToPreset(e.target.checked)}
                className="h-4 w-4 accent-emerald-600"
              />
              <span>Sesuaikan interval otomatis mengikuti preset jenis oli di atas</span>
            </label>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="maint-brand">Merek / Spesifikasi (Opsional)</Label>
            <Input
              id="maint-brand"
              maxLength={100}
              placeholder="cth. Motul Scooter LE 10W-30"
              value={brandOrSpec}
              onChange={(e) => setBrandOrSpec(e.target.value)}
              className="mt-1"
            />
          </div>
          <div>
            <Label htmlFor="maint-cost">Biaya (Rp, Opsional)</Label>
            <Input
              id="maint-cost"
              type="number"
              min={0}
              placeholder="cth. 65000"
              value={cost}
              onChange={(e) => setCost(e.target.value)}
              className="mt-1 tabular-nums"
            />
          </div>
        </div>

        <div>
          <Label htmlFor="maint-notes">Catatan (Opsional)</Label>
          <Input
            id="maint-notes"
            maxLength={255}
            placeholder="cth. Bengkel AHASS"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="mt-1"
          />
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
          <Button type="button" variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" loading={mutation.isPending}>
            Simpan Log Perawatan
          </Button>
        </div>
      </form>
    </Modal>
  );
}
