'use client';

import {
  COOLING_TYPES,
  OIL_BASE_TYPES,
  VEHICLE_TYPES,
  type CoolingType,
  type CreateVehicleInput,
  type OilBaseType,
  type UpdateVehicleInput,
  type VehicleType,
} from '@jejakodo/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { AlertBanner, Button, Input, Label, Modal, Select } from '@/components/ui/primitives';
import { vehicleApi } from '@/lib/api-client';
import { coolingTypeLabel, oilBaseTypeLabel, vehicleTypeLabel } from '@/lib/format';
import type { VehicleDto } from '@/lib/types';

export function VehicleFormModal({
  open,
  onClose,
  existingVehicle,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  existingVehicle?: VehicleDto | null;
  onCreated?: (vehicle: VehicleDto) => void;
}) {
  const queryClient = useQueryClient();
  const isEdit = Boolean(existingVehicle);
  const currentYear = new Date().getFullYear();

  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState(String(currentYear));
  const [plateNumber, setPlateNumber] = useState('');
  const [type, setType] = useState<VehicleType>('MATIC');
  const [coolingType, setCoolingType] = useState<CoolingType>('LIQUID_COOLED');
  const [tankCapacity, setTankCapacity] = useState('5.5');
  const [initialOdometer, setInitialOdometer] = useState('0');

  // Opsional oli awal saat tambah motor
  const [includeInitialOil, setIncludeInitialOil] = useState(false);
  const [oilOdometer, setOilOdometer] = useState('');
  const [oilDate, setOilDate] = useState('');
  const [oilBaseType, setOilBaseType] = useState<OilBaseType>('SEMI_SYNTHETIC');
  const [oilBrand, setOilBrand] = useState('');

  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMessage(null);
    if (existingVehicle) {
      setName(existingVehicle.name);
      setBrand(existingVehicle.brand);
      setModel(existingVehicle.model);
      setYear(String(existingVehicle.year));
      setPlateNumber(existingVehicle.plateNumber ?? '');
      setType(existingVehicle.type);
      setCoolingType(existingVehicle.coolingType);
      setTankCapacity(String(existingVehicle.tankCapacity));
      setInitialOdometer(String(existingVehicle.initialOdometer));
      setIncludeInitialOil(false);
    } else {
      setName('');
      setBrand('');
      setModel('');
      setYear(String(currentYear));
      setPlateNumber('');
      setType('MATIC');
      setCoolingType('LIQUID_COOLED');
      setTankCapacity('5.5');
      setInitialOdometer('0');
      setIncludeInitialOil(false);
      setOilOdometer('0');
      setOilDate(new Date().toISOString().slice(0, 10));
      setOilBaseType('SEMI_SYNTHETIC');
      setOilBrand('');
    }
  }, [open, existingVehicle, currentYear]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (isEdit && existingVehicle) {
        const payload: UpdateVehicleInput = {
          name: name.trim(),
          brand: brand.trim(),
          model: model.trim(),
          year: Number(year),
          plateNumber: plateNumber.trim() ? plateNumber.trim() : null,
          coolingType,
          tankCapacity: Number(tankCapacity),
        };
        const updated = await vehicleApi.update(existingVehicle.id, payload);
        return { vehicle: updated, isNew: false };
      }

      const payload: CreateVehicleInput = {
        name: name.trim(),
        brand: brand.trim(),
        model: model.trim(),
        year: Number(year),
        plateNumber: plateNumber.trim() ? plateNumber.trim() : null,
        type,
        coolingType,
        tankCapacity: Number(tankCapacity),
        initialOdometer: Number(initialOdometer),
        initialOilChange: includeInitialOil
          ? {
              odometer: Number(oilOdometer),
              servicedAt: oilDate,
              oilBaseType,
              brandOrSpec: oilBrand.trim() ? oilBrand.trim() : null,
            }
          : null,
      };
      const created = await vehicleApi.create(payload);
      return { vehicle: created.vehicle, isNew: true };
    },
    onSuccess: async (res) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['vehicles'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['maintenance-items'] }),
      ]);
      if (res.isNew) onCreated?.(res.vehicle);
      onClose();
    },
    onError: (err) => {
      setErrorMessage(err instanceof Error ? err.message : 'Gagal menyimpan data motor.');
    },
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit Data Motor' : 'Tambah Motor Baru'}
      description="Komponen perawatan standar (Oli Mesin, Busi, Filter, dll.) otomatis disiapkan."
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate();
        }}
      >
        {errorMessage && <AlertBanner tone="danger" title="Gagal Menyimpan" description={errorMessage} />}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="veh-name">Nama Panggilan Motor *</Label>
            <Input
              id="veh-name"
              required
              maxLength={60}
              placeholder="cth. Vario Harian"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1"
            />
          </div>
          <div>
            <Label htmlFor="veh-plate">Nomor Polisi (Opsional)</Label>
            <Input
              id="veh-plate"
              maxLength={15}
              placeholder="cth. B 1234 XYZ"
              value={plateNumber}
              onChange={(e) => setPlateNumber(e.target.value)}
              className="mt-1 uppercase"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <Label htmlFor="veh-brand">Merek *</Label>
            <Input
              id="veh-brand"
              required
              maxLength={40}
              placeholder="Honda"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              className="mt-1"
            />
          </div>
          <div>
            <Label htmlFor="veh-model">Model *</Label>
            <Input
              id="veh-model"
              required
              maxLength={60}
              placeholder="Vario 160"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="mt-1"
            />
          </div>
          <div>
            <Label htmlFor="veh-year">Tahun *</Label>
            <Input
              id="veh-year"
              type="number"
              min={1970}
              max={currentYear + 1}
              required
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className="mt-1 tabular-nums"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="veh-type">Tipe Transmisi *</Label>
            <Select
              id="veh-type"
              disabled={isEdit}
              value={type}
              onChange={(e) => setType(e.target.value as VehicleType)}
              className="mt-1"
            >
              {VEHICLE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {vehicleTypeLabel(t)}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="veh-cooling">Sistem Pendingin *</Label>
            <Select
              id="veh-cooling"
              value={coolingType}
              onChange={(e) => setCoolingType(e.target.value as CoolingType)}
              className="mt-1"
            >
              {COOLING_TYPES.map((c) => (
                <option key={c} value={c}>
                  {coolingTypeLabel(c)}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="veh-tank">Kapasitas Tangki (Liter) *</Label>
            <Input
              id="veh-tank"
              type="number"
              step="0.1"
              min={0.5}
              max={100}
              required
              value={tankCapacity}
              onChange={(e) => setTankCapacity(e.target.value)}
              className="mt-1 tabular-nums"
            />
          </div>
          <div>
            <Label htmlFor="veh-odo">Odometer Awal (km) *</Label>
            <Input
              id="veh-odo"
              type="number"
              min={0}
              required
              disabled={isEdit}
              value={initialOdometer}
              onChange={(e) => {
                setInitialOdometer(e.target.value);
                if (!includeInitialOil) setOilOdometer(e.target.value);
              }}
              className="mt-1 tabular-nums"
            />
          </div>
        </div>

        {!isEdit && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <input
                type="checkbox"
                checked={includeInitialOil}
                onChange={(e) => setIncludeInitialOil(e.target.checked)}
                className="h-4 w-4 accent-emerald-600"
              />
              <span>Saya ingat kapan terakhir ganti oli mesin (opsional)</span>
            </label>

            {includeInitialOil && (
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="init-oil-odo">Odo Ganti Oli Terakhir</Label>
                  <Input
                    id="init-oil-odo"
                    type="number"
                    min={0}
                    required
                    value={oilOdometer}
                    onChange={(e) => setOilOdometer(e.target.value)}
                    className="mt-1 tabular-nums"
                  />
                </div>
                <div>
                  <Label htmlFor="init-oil-date">Tanggal Ganti Oli</Label>
                  <Input
                    id="init-oil-date"
                    type="date"
                    required
                    value={oilDate}
                    onChange={(e) => setOilDate(e.target.value)}
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label htmlFor="init-oil-type">Jenis Oli</Label>
                  <Select
                    id="init-oil-type"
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
                <div>
                  <Label htmlFor="init-oil-brand">Merek Oli (Opsional)</Label>
                  <Input
                    id="init-oil-brand"
                    maxLength={100}
                    placeholder="cth. AHM MPX2"
                    value={oilBrand}
                    onChange={(e) => setOilBrand(e.target.value)}
                    className="mt-1"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
          <Button type="button" variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" loading={mutation.isPending}>
            {isEdit ? 'Simpan Perubahan' : 'Tambahkan Motor'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
