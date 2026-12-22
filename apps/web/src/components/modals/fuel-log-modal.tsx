'use client';

import type { CreateFuelLogInput, UpdateFuelLogInput } from '@jejakodo/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { AlertBanner, Button, Input, Label, Modal } from '@/components/ui/primitives';
import { ApiClientError, fuelApi } from '@/lib/api-client';
import { formatKm, localDatetimeToIso, toLocalDatetimeInputValue } from '@/lib/format';
import type { FuelLogDto, RecordFuelLogResponse, VehicleDto } from '@/lib/types';

type TankMode = 'FULL' | 'PARTIAL' | 'RESERVE';

export function FuelLogModal({
  open,
  onClose,
  vehicle,
  existingLog,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  vehicle: VehicleDto;
  existingLog?: FuelLogDto | null;
  onSuccess?: (result: RecordFuelLogResponse) => void;
}) {
  const queryClient = useQueryClient();
  const isEdit = Boolean(existingLog);

  const [odometer, setOdometer] = useState('');
  const [deriveFromCost, setDeriveFromCost] = useState(false);
  const [liters, setLiters] = useState('');
  const [totalCost, setTotalCost] = useState('');
  const [pricePerLiter, setPricePerLiter] = useState('10000');
  const [tankMode, setTankMode] = useState<TankMode>('FULL');
  const [missedPrevious, setMissedPrevious] = useState(false);
  const [fuelType, setFuelType] = useState('');
  const [loggedAtLocal, setLoggedAtLocal] = useState('');
  const [notes, setNotes] = useState('');
  const [tankWarning, setTankWarning] = useState<{
    message: string;
    liters: number;
    tankCapacity: number;
  } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMessage(null);
    setTankWarning(null);
    if (existingLog) {
      setOdometer(String(existingLog.odometer));
      setDeriveFromCost(false);
      setLiters(String(existingLog.liters));
      setTotalCost(existingLog.totalCost !== null ? String(existingLog.totalCost) : '');
      setPricePerLiter(
        existingLog.pricePerLiter !== null ? String(existingLog.pricePerLiter) : '10000',
      );
      setTankMode(
        existingLog.isReserveMarker ? 'RESERVE' : existingLog.isFull ? 'FULL' : 'PARTIAL',
      );
      setMissedPrevious(existingLog.missedPrevious);
      setFuelType(existingLog.fuelType ?? '');
      setLoggedAtLocal(toLocalDatetimeInputValue(existingLog.loggedAt));
      setNotes(existingLog.notes ?? '');
    } else {
      setOdometer(String(vehicle.currentOdometer));
      setDeriveFromCost(false);
      setLiters('');
      setTotalCost('');
      setPricePerLiter('10000');
      setTankMode('FULL');
      setMissedPrevious(false);
      setFuelType('');
      setLoggedAtLocal(toLocalDatetimeInputValue(new Date()));
      setNotes('');
    }
  }, [open, existingLog, vehicle.currentOdometer]);

  const mutation = useMutation({
    mutationFn: async (confirmWarnings: boolean) => {
      const odoNum = Number(odometer);
      if (!Number.isInteger(odoNum) || odoNum < 0) {
        throw new Error('Odometer wajib berupa bilangan bulat positif.');
      }

      const costNum = totalCost.trim() ? Math.round(Number(totalCost)) : null;
      const pplNum = pricePerLiter.trim() ? Math.round(Number(pricePerLiter)) : null;
      const litersNum = deriveFromCost
        ? costNum && pplNum && pplNum > 0
          ? Math.round((costNum / pplNum) * 100) / 100
          : null
        : liters.trim()
          ? Number(liters.replace(',', '.'))
          : null;

      if (!deriveFromCost && (!litersNum || litersNum <= 0)) {
        throw new Error('Jumlah liter wajib lebih dari 0.');
      }
      if (deriveFromCost && (!costNum || costNum <= 0 || !pplNum || pplNum <= 0)) {
        throw new Error('Total biaya dan harga/liter wajib diisi lebih dari 0.');
      }

      const isFull = tankMode === 'FULL';
      const isReserveMarker = tankMode === 'RESERVE';
      const loggedAtIso = localDatetimeToIso(loggedAtLocal);

      if (isEdit && existingLog) {
        const payload: UpdateFuelLogInput = {
          odometer: odoNum,
          ...(litersNum ? { liters: litersNum } : {}),
          totalCost: costNum,
          pricePerLiter: deriveFromCost ? pplNum : existingLog.pricePerLiter,
          fuelType: fuelType.trim() ? fuelType.trim() : null,
          isFull,
          isReserveMarker,
          missedPrevious,
          ...(loggedAtIso ? { loggedAt: loggedAtIso } : {}),
          notes: notes.trim() ? notes.trim() : null,
          confirmWarnings,
        };
        return fuelApi.update(vehicle.id, existingLog.id, payload);
      }

      const payload: CreateFuelLogInput = {
        odometer: odoNum,
        ...(deriveFromCost
          ? { liters: null, totalCost: costNum, pricePerLiter: pplNum }
          : { liters: litersNum, totalCost: costNum, pricePerLiter: null }),
        fuelType: fuelType.trim() ? fuelType.trim() : null,
        isFull,
        isReserveMarker,
        missedPrevious,
        ...(loggedAtIso ? { loggedAt: loggedAtIso } : {}),
        notes: notes.trim() ? notes.trim() : null,
        confirmWarnings,
      };
      return fuelApi.create(vehicle.id, payload);
    },
    onSuccess: async (result) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['fuel-logs'] }),
        queryClient.invalidateQueries({ queryKey: ['vehicles'] }),
        queryClient.invalidateQueries({ queryKey: ['maintenance-items'] }),
        queryClient.invalidateQueries({ queryKey: ['analytics-fuel-trend'] }),
        queryClient.invalidateQueries({ queryKey: ['analytics-expenses'] }),
      ]);
      onSuccess?.(result);
      onClose();
    },
    onError: (err) => {
      if (err instanceof ApiClientError && err.code === 'TANK_CAPACITY_WARNING') {
        setErrorMessage(null);
        setTankWarning({
          message: err.message,
          liters: Number(err.details?.liters ?? 0),
          tankCapacity: Number(err.details?.tankCapacity ?? vehicle.tankCapacity),
        });
        return;
      }
      setTankWarning(null);
      setErrorMessage(err instanceof Error ? err.message : 'Gagal menyimpan log BBM.');
    },
  });

  const derivedPreview =
    deriveFromCost && Number(totalCost) > 0 && Number(pricePerLiter) > 0
      ? (Number(totalCost) / Number(pricePerLiter)).toFixed(2)
      : null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit Catatan BBM' : 'Catat Pengisian BBM'}
      description={`${vehicle.name} • Odo terakhir ${formatKm(vehicle.currentOdometer)} • Tangki ${vehicle.tankCapacity} L`}
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate(false);
        }}
      >
        {errorMessage && <AlertBanner tone="danger" title="Gagal Menyimpan" description={errorMessage} />}

        {tankWarning && (
          <AlertBanner
            tone="warning"
            title="Peringatan Kapasitas Tangki"
            description={tankWarning.message}
            action={
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  loading={mutation.isPending}
                  onClick={() => mutation.mutate(true)}
                >
                  Ya, Tetap Simpan
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setTankWarning(null)}
                >
                  Ubah Angka Liter
                </Button>
              </div>
            }
          />
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="fuel-odo">Odometer (km) *</Label>
            <Input
              id="fuel-odo"
              type="number"
              min={0}
              required
              value={odometer}
              onChange={(e) => setOdometer(e.target.value)}
              className="mt-1 tabular-nums"
            />
          </div>

          <div>
            <Label htmlFor="fuel-logged-at">Waktu Pengisian (Bisa Backdated)</Label>
            <Input
              id="fuel-logged-at"
              type="datetime-local"
              value={loggedAtLocal}
              onChange={(e) => setLoggedAtLocal(e.target.value)}
              className="mt-1"
            />
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Metode Input Volume BBM
            </span>
            <button
              type="button"
              onClick={() => setDeriveFromCost((prev) => !prev)}
              className="cursor-pointer text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
            >
              {deriveFromCost ? 'Input Liter Langsung' : 'Hitung dari Rupiah / Liter'}
            </button>
          </div>

          {!deriveFromCost ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="fuel-liters">Jumlah Liter *</Label>
                <Input
                  id="fuel-liters"
                  type="number"
                  step="0.01"
                  min={0.01}
                  max={500}
                  required
                  placeholder="cth. 4.2"
                  value={liters}
                  onChange={(e) => setLiters(e.target.value)}
                  className="mt-1 tabular-nums"
                />
              </div>
              <div>
                <Label htmlFor="fuel-cost">Total Biaya (Rp, Opsional)</Label>
                <Input
                  id="fuel-cost"
                  type="number"
                  min={0}
                  placeholder="cth. 55000"
                  value={totalCost}
                  onChange={(e) => setTotalCost(e.target.value)}
                  className="mt-1 tabular-nums"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="fuel-cost-derive">Total Bayar (Rp) *</Label>
                  <Input
                    id="fuel-cost-derive"
                    type="number"
                    min={1}
                    required
                    placeholder="cth. 50000"
                    value={totalCost}
                    onChange={(e) => setTotalCost(e.target.value)}
                    className="mt-1 tabular-nums"
                  />
                </div>
                <div>
                  <Label htmlFor="fuel-ppl">Harga per Liter (Rp) *</Label>
                  <Input
                    id="fuel-ppl"
                    type="number"
                    min={1}
                    required
                    placeholder="cth. 10000"
                    value={pricePerLiter}
                    onChange={(e) => setPricePerLiter(e.target.value)}
                    className="mt-1 tabular-nums"
                  />
                </div>
              </div>
              {derivedPreview && (
                <p className="text-xs font-medium text-emerald-700 tabular-nums dark:text-emerald-400">
                  Estimasi volume: <strong>{derivedPreview} L</strong>
                </p>
              )}
            </div>
          )}
        </div>

        <div>
          <Label>Status Pengisian Tangki</Label>
          <div className="mt-1.5 grid grid-cols-3 gap-2">
            {(
              [
                { key: 'FULL', label: 'Full Tank' },
                { key: 'PARTIAL', label: 'Partial' },
                { key: 'RESERVE', label: 'Reserve (E)' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setTankMode(opt.key)}
                className={`h-9 cursor-pointer rounded-lg border text-xs font-semibold transition-colors ${
                  tankMode === opt.key
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Full Tank diperlukan untuk menghitung konsumsi km/L aktual.
          </p>
        </div>

        <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 p-3 text-xs text-slate-700 dark:border-slate-800 dark:text-slate-300">
          <input
            type="checkbox"
            checked={missedPrevious}
            onChange={(e) => setMissedPrevious(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-emerald-600"
          />
          <span>
            <strong className="block font-semibold text-slate-900 dark:text-slate-100">
              Lupa mencatat pengisian sebelumnya
            </strong>
            Memutus rantai sementara agar km/L tidak menjadi terlalu boros/tidak akurat.
          </span>
        </label>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="fuel-type">Jenis BBM (Opsional)</Label>
            <Input
              id="fuel-type"
              maxLength={40}
              placeholder="cth. Pertamax / Shell Super"
              value={fuelType}
              onChange={(e) => setFuelType(e.target.value)}
              className="mt-1"
            />
          </div>
          <div>
            <Label htmlFor="fuel-notes">Catatan (Opsional)</Label>
            <Input
              id="fuel-notes"
              maxLength={255}
              placeholder="cth. SPBU Kemang"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
          <Button type="button" variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" loading={mutation.isPending}>
            {isEdit ? 'Simpan Perubahan' : 'Simpan Catatan BBM'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
