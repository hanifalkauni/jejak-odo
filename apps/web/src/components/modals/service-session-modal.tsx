'use client';

import { OIL_BASE_TYPES, type OilBaseType } from '@jejakodo/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { AlertBanner, Button, Input, Label, Modal, Select } from '@/components/ui/primitives';
import { maintenanceApi } from '@/lib/api-client';
import {
  formatKm,
  formatRupiah,
  localDatetimeToIso,
  oilBaseTypeLabel,
  toLocalDatetimeInputValue,
} from '@/lib/format';
import type {
  MaintenanceItemDto,
  RecordServiceSessionResponse,
  VehicleDto,
} from '@/lib/types';

interface ItemDraft {
  checked: boolean;
  cost: string;
  brandOrSpec: string;
  oilBaseType: OilBaseType;
  updateIntervalToPreset: boolean;
}

export function ServiceSessionModal({
  open,
  onClose,
  vehicle,
  items,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  vehicle: VehicleDto;
  items: MaintenanceItemDto[];
  onSuccess?: (result: RecordServiceSessionResponse) => void;
}) {
  const queryClient = useQueryClient();

  const [odometer, setOdometer] = useState('');
  const [servicedAtLocal, setServicedAtLocal] = useState('');
  const [workshopName, setWorkshopName] = useState('');
  const [laborCost, setLaborCost] = useState('0');
  const [notes, setNotes] = useState('');
  const [drafts, setDrafts] = useState<Record<string, ItemDraft>>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMessage(null);
    setOdometer(String(vehicle.currentOdometer));
    setServicedAtLocal(toLocalDatetimeInputValue(new Date()));
    setWorkshopName('');
    setLaborCost('0');
    setNotes('');
    const nextDrafts: Record<string, ItemDraft> = {};
    for (const item of items) {
      nextDrafts[item.id] = {
        checked: false,
        cost: '',
        brandOrSpec: '',
        oilBaseType: item.currentOilBaseType ?? 'SEMI_SYNTHETIC',
        updateIntervalToPreset: true,
      };
    }
    setDrafts(nextDrafts);
  }, [open, vehicle.currentOdometer, items]);

  const activeItems = items.filter((i) => i.isActive);
  const selectedEntries = activeItems.filter((i) => drafts[i.id]?.checked);
  const partsTotal = selectedEntries.reduce((sum, item) => {
    const val = Number(drafts[item.id]?.cost || 0);
    return sum + (Number.isFinite(val) && val > 0 ? Math.round(val) : 0);
  }, 0);
  const laborNum = Number(laborCost || 0) > 0 ? Math.round(Number(laborCost)) : 0;
  const grandTotal = laborNum + partsTotal;

  const updateDraft = (itemId: string, patch: Partial<ItemDraft>) => {
    setDrafts((prev) => ({
      ...prev,
      [itemId]: { ...prev[itemId]!, ...patch },
    }));
  };

  const mutation = useMutation({
    mutationFn: async () => {
      if (selectedEntries.length === 0) {
        throw new Error('Pilih minimal 1 komponen yang dikerjakan di bengkel.');
      }
      const odoNum = Number(odometer);
      if (!Number.isInteger(odoNum) || odoNum < 0) {
        throw new Error('Odometer wajib berupa bilangan bulat >= 0.');
      }

      const servicedAtIso = localDatetimeToIso(servicedAtLocal);
      return maintenanceApi.createSession(vehicle.id, {
        odometer: odoNum,
        ...(servicedAtIso ? { servicedAt: servicedAtIso } : {}),
        workshopName: workshopName.trim() ? workshopName.trim() : null,
        laborCost: laborNum,
        notes: notes.trim() ? notes.trim() : null,
        items: selectedEntries.map((item) => {
          const d = drafts[item.id]!;
          return {
            maintenanceItemId: item.id,
            cost: d.cost.trim() ? Math.round(Number(d.cost)) : null,
            oilBaseType: item.category === 'OIL' ? d.oilBaseType : null,
            brandOrSpec: d.brandOrSpec.trim() ? d.brandOrSpec.trim() : null,
            updateIntervalToPreset: item.category === 'OIL' ? d.updateIntervalToPreset : true,
          };
        }),
      });
    },
    onSuccess: async (res) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['maintenance-items'] }),
        queryClient.invalidateQueries({ queryKey: ['maintenance-logs'] }),
        queryClient.invalidateQueries({ queryKey: ['service-sessions'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['vehicles'] }),
        queryClient.invalidateQueries({ queryKey: ['analytics-expenses'] }),
      ]);
      onSuccess?.(res);
      onClose();
    },
    onError: (err) => {
      setErrorMessage(err instanceof Error ? err.message : 'Gagal menyimpan nota servis.');
    },
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Catat Nota Servis Bengkel"
      description={`${vehicle.name} • Gabungkan beberapa komponen + biaya jasa dalam 1 kunjungan (Odo ${formatKm(vehicle.currentOdometer)})`}
      maxWidthClass="max-w-2xl"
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

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="ss-odo">Odometer Saat Servis (km) *</Label>
            <Input
              id="ss-odo"
              type="number"
              min={0}
              required
              value={odometer}
              onChange={(e) => setOdometer(e.target.value)}
              className="mt-1 tabular-nums"
            />
          </div>
          <div>
            <Label htmlFor="ss-date">Tanggal &amp; Jam</Label>
            <Input
              id="ss-date"
              type="datetime-local"
              value={servicedAtLocal}
              onChange={(e) => setServicedAtLocal(e.target.value)}
              className="mt-1"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="ss-workshop">Nama Bengkel (Opsional)</Label>
            <Input
              id="ss-workshop"
              maxLength={100}
              placeholder="cth. AHASS / Bengkel Resmi"
              value={workshopName}
              onChange={(e) => setWorkshopName(e.target.value)}
              className="mt-1"
            />
          </div>
          <div>
            <Label htmlFor="ss-labor">Biaya Jasa / Ongkos Pasang (Rp)</Label>
            <Input
              id="ss-labor"
              type="number"
              min={0}
              value={laborCost}
              onChange={(e) => setLaborCost(e.target.value)}
              className="mt-1 tabular-nums"
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label>Pilih Komponen yang Dikerjakan ({selectedEntries.length} dipilih)</Label>
          <div className="max-h-72 space-y-2 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
            {activeItems.map((item) => {
              const d = drafts[item.id];
              if (!d) return null;
              return (
                <div
                  key={item.id}
                  className={`rounded-lg border p-3 transition-colors ${
                    d.checked
                      ? 'border-emerald-500 bg-white dark:border-emerald-600 dark:bg-slate-900'
                      : 'border-slate-200 bg-white/70 dark:border-slate-800 dark:bg-slate-900/50'
                  }`}
                >
                  <label className="flex cursor-pointer items-center justify-between gap-2">
                    <span className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={d.checked}
                        onChange={(e) => updateDraft(item.id, { checked: e.target.checked })}
                        className="h-4 w-4 accent-emerald-600"
                      />
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {item.name}
                      </span>
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {item.actionType === 'REPLACE' ? 'Ganti' : 'Servis'}
                    </span>
                  </label>

                  {d.checked && (
                    <div className="mt-3 grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2 dark:border-slate-800">
                      <div>
                        <Label htmlFor={`ss-cost-${item.id}`}>Biaya Part (Rp)</Label>
                        <Input
                          id={`ss-cost-${item.id}`}
                          type="number"
                          min={0}
                          placeholder="cth. 65000"
                          value={d.cost}
                          onChange={(e) => updateDraft(item.id, { cost: e.target.value })}
                          className="mt-1 tabular-nums"
                        />
                      </div>
                      <div>
                        <Label htmlFor={`ss-brand-${item.id}`}>Merek / Spek</Label>
                        <Input
                          id={`ss-brand-${item.id}`}
                          maxLength={100}
                          placeholder="Opsional"
                          value={d.brandOrSpec}
                          onChange={(e) => updateDraft(item.id, { brandOrSpec: e.target.value })}
                          className="mt-1"
                        />
                      </div>
                      {item.category === 'OIL' && (
                        <div className="sm:col-span-2">
                          <Label htmlFor={`ss-oil-${item.id}`}>Jenis Base Oil</Label>
                          <Select
                            id={`ss-oil-${item.id}`}
                            value={d.oilBaseType}
                            onChange={(e) =>
                              updateDraft(item.id, {
                                oilBaseType: e.target.value as OilBaseType,
                              })
                            }
                            className="mt-1"
                          >
                            {OIL_BASE_TYPES.map((t) => (
                              <option key={t} value={t}>
                                {oilBaseTypeLabel(t)}
                              </option>
                            ))}
                          </Select>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div>
          <Label htmlFor="ss-notes">Catatan Nota (Opsional)</Label>
          <Input
            id="ss-notes"
            maxLength={255}
            placeholder="cth. Servis rutin 25.000 km"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="mt-1"
          />
        </div>

        <div className="flex flex-col justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 sm:flex-row sm:items-center dark:border-emerald-800/70 dark:bg-emerald-950/40">
          <div className="text-xs text-emerald-950 dark:text-emerald-200">
            <span className="block opacity-80">
              Spare parts: {formatRupiah(partsTotal)} • Jasa: {formatRupiah(laborNum)}
            </span>
            <strong className="text-sm tabular-nums">
              Total Nota: {formatRupiah(grandTotal)}
            </strong>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Batal
            </Button>
            <Button type="submit" loading={mutation.isPending}>
              Simpan Nota Servis
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
