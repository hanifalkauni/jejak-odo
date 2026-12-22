'use client';

import {
  MAINTENANCE_ACTION_TYPES,
  MAINTENANCE_CATEGORIES,
  type MaintenanceActionType,
  type MaintenanceCategory,
} from '@jejakodo/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { AlertBanner, Button, Input, Label, Modal, Select } from '@/components/ui/primitives';
import { maintenanceApi } from '@/lib/api-client';
import type { MaintenanceItemDto, VehicleDto } from '@/lib/types';

export function CustomItemModal({
  open,
  onClose,
  vehicle,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  vehicle: VehicleDto;
  onCreated?: (item: MaintenanceItemDto) => void;
}) {
  const queryClient = useQueryClient();

  const [name, setName] = useState('');
  const [category, setCategory] = useState<MaintenanceCategory>('PART');
  const [actionType, setActionType] = useState<MaintenanceActionType>('REPLACE');
  const [intervalKm, setIntervalKm] = useState('');
  const [intervalMonths, setIntervalMonths] = useState('');
  const [intervalOilCycles, setIntervalOilCycles] = useState('');
  const [warningKmOverride, setWarningKmOverride] = useState('');
  const [warningDaysOverride, setWarningDaysOverride] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName('');
    setCategory('PART');
    setActionType('REPLACE');
    setIntervalKm('');
    setIntervalMonths('');
    setIntervalOilCycles('');
    setWarningKmOverride('');
    setWarningDaysOverride('');
    setErrorMessage(null);
  }, [open]);

  const mutation = useMutation({
    mutationFn: async () => {
      const km = intervalKm.trim() ? Number(intervalKm) : null;
      const mo = intervalMonths.trim() ? Number(intervalMonths) : null;
      const cyc = intervalOilCycles.trim() ? Number(intervalOilCycles) : null;
      if (km === null && mo === null && cyc === null) {
        throw new Error('Isi minimal salah satu: Interval KM, Bulan, atau Siklus Ganti Oli.');
      }
      return maintenanceApi.createItem(vehicle.id, {
        name: name.trim(),
        category,
        actionType,
        intervalKm: km,
        intervalMonths: mo,
        intervalOilCycles: cyc,
        warningKmOverride: warningKmOverride.trim() ? Number(warningKmOverride) : null,
        warningDaysOverride: warningDaysOverride.trim() ? Number(warningDaysOverride) : null,
      });
    },
    onSuccess: async (created) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['maintenance-items'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
      onCreated?.(created);
      onClose();
    },
    onError: (err) => {
      setErrorMessage(err instanceof Error ? err.message : 'Gagal menambah komponen kustom.');
    },
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Tambah Komponen Kustom"
      description={`Tambahkan suku cadang atau perawatan khusus untuk ${vehicle.name}.`}
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          setErrorMessage(null);
          mutation.mutate();
        }}
      >
        {errorMessage && <AlertBanner tone="danger" title="Gagal Menyimpan" description={errorMessage} />}

        <div>
          <Label htmlFor="ci-name">Nama Komponen *</Label>
          <Input
            id="ci-name"
            required
            maxLength={80}
            placeholder="cth. Roller CVT / Kampas Rem Depan"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="ci-cat">Kategori</Label>
            <Select
              id="ci-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value as MaintenanceCategory)}
              className="mt-1"
            >
              {MAINTENANCE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c === 'OIL' ? 'Oli' : c === 'PART' ? 'Suku Cadang' : 'Servis Umum'}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="ci-action">Jenis Tindakan</Label>
            <Select
              id="ci-action"
              value={actionType}
              onChange={(e) => setActionType(e.target.value as MaintenanceActionType)}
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

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60">
          <p className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
            Interval Perawatan (isi minimal satu)
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <Label htmlFor="ci-km">Interval KM</Label>
              <Input
                id="ci-km"
                type="number"
                min={1}
                placeholder="cth. 8000"
                value={intervalKm}
                onChange={(e) => setIntervalKm(e.target.value)}
                className="mt-1 tabular-nums"
              />
            </div>
            <div>
              <Label htmlFor="ci-mo">Interval Bulan</Label>
              <Input
                id="ci-mo"
                type="number"
                min={1}
                placeholder="cth. 6"
                value={intervalMonths}
                onChange={(e) => setIntervalMonths(e.target.value)}
                className="mt-1 tabular-nums"
              />
            </div>
            <div>
              <Label htmlFor="ci-cyc">Siklus Ganti Oli</Label>
              <Input
                id="ci-cyc"
                type="number"
                min={1}
                placeholder="cth. 2"
                value={intervalOilCycles}
                onChange={(e) => setIntervalOilCycles(e.target.value)}
                className="mt-1 tabular-nums"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="ci-warn-km">Override Peringatan (KM, Opsional)</Label>
            <Input
              id="ci-warn-km"
              type="number"
              min={1}
              placeholder="Default otomatis"
              value={warningKmOverride}
              onChange={(e) => setWarningKmOverride(e.target.value)}
              className="mt-1 tabular-nums"
            />
          </div>
          <div>
            <Label htmlFor="ci-warn-days">Override Peringatan (Hari, Opsional)</Label>
            <Input
              id="ci-warn-days"
              type="number"
              min={1}
              placeholder="Default otomatis"
              value={warningDaysOverride}
              onChange={(e) => setWarningDaysOverride(e.target.value)}
              className="mt-1 tabular-nums"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
          <Button type="button" variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" loading={mutation.isPending}>
            Simpan Komponen
          </Button>
        </div>
      </form>
    </Modal>
  );
}
