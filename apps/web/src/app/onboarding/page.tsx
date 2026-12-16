'use client';

import {
  COOLING_TYPES,
  OIL_BASE_TYPES,
  VEHICLE_TYPES,
  type CoolingType,
  type OilBaseType,
  type VehicleType,
} from '@jejakodo/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CheckCircle2, Copy, ExternalLink, RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '@/components/providers/app-providers';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  Input,
  Label,
  Select,
  Spinner,
} from '@/components/ui/primitives';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { profileApi, vehicleApi } from '@/lib/api-client';
import { coolingTypeLabel, formatDateTimeId, oilBaseTypeLabel, vehicleTypeLabel } from '@/lib/format';
import type { TelegramLinkTokenDto } from '@/lib/types';

export default function OnboardingPage() {
  const { user, isHydrating, refreshUser } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [step, setStep] = useState<1 | 2>(1);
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
  const [includeInitialOil, setIncludeInitialOil] = useState(false);
  const [oilOdometer, setOilOdometer] = useState('0');
  const [oilDate, setOilDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [oilBaseType, setOilBaseType] = useState<OilBaseType>('SEMI_SYNTHETIC');
  const [formError, setFormError] = useState<string | null>(null);

  const [linkToken, setLinkToken] = useState<TelegramLinkTokenDto | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (!isHydrating && !user) {
      router.replace('/login');
    }
  }, [isHydrating, user, router]);

  const tgStatusQuery = useQuery({
    queryKey: ['telegram-status'],
    queryFn: () => profileApi.getTelegramStatus(),
    enabled: Boolean(user) && step === 2,
  });

  const createVehicleMutation = useMutation({
    mutationFn: () =>
      vehicleApi.create({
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
            }
          : null,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['vehicles'] });
      await refreshUser();
      setStep(2);
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : 'Gagal menambahkan motor.');
    },
  });

  const generateLinkMutation = useMutation({
    mutationFn: () => profileApi.createTelegramLinkToken(),
    onSuccess: (data) => {
      setLinkToken(data);
    },
  });

  if (isHydrating || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner label="Menyiapkan onboarding..." />
      </div>
    );
  }

  return (
    <main className="mx-auto max-w-2xl px-5 py-10">
      <div className="mb-6 flex items-center justify-between gap-4">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            Langkah {step} dari 2
          </span>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            {step === 1 ? 'Daftarkan Motor Pertama' : 'Hubungkan Bot Telegram'}
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex gap-1.5">
            <span
              className={`h-2 w-8 rounded-full ${step >= 1 ? 'bg-emerald-600' : 'bg-slate-200 dark:bg-slate-700'}`}
            />
            <span
              className={`h-2 w-8 rounded-full ${step >= 2 ? 'bg-emerald-600' : 'bg-slate-200 dark:bg-slate-700'}`}
            />
          </div>
          <ThemeToggle variant="icon" />
        </div>
      </div>

      {step === 1 ? (
        <Card className="p-6">
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              setFormError(null);
              createVehicleMutation.mutate();
            }}
          >
            {formError && <AlertBanner tone="danger" title="Gagal Menyimpan" description={formError} />}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="ob-name">Nama Panggilan Motor *</Label>
                <Input
                  id="ob-name"
                  required
                  placeholder="cth. Vario Harian"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="ob-plate">Plat Nomor (Opsional)</Label>
                <Input
                  id="ob-plate"
                  placeholder="B 1234 XYZ"
                  value={plateNumber}
                  onChange={(e) => setPlateNumber(e.target.value)}
                  className="mt-1 uppercase"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <Label htmlFor="ob-brand">Merek *</Label>
                <Input
                  id="ob-brand"
                  required
                  placeholder="Honda"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="ob-model">Model *</Label>
                <Input
                  id="ob-model"
                  required
                  placeholder="Vario 160"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="ob-year">Tahun *</Label>
                <Input
                  id="ob-year"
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
                <Label htmlFor="ob-type">Tipe Transmisi</Label>
                <Select
                  id="ob-type"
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
                <Label htmlFor="ob-cooling">Sistem Pendingin</Label>
                <Select
                  id="ob-cooling"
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
                <Label htmlFor="ob-tank">Kapasitas Tangki (Liter) *</Label>
                <Input
                  id="ob-tank"
                  type="number"
                  step="0.1"
                  min={0.5}
                  required
                  value={tankCapacity}
                  onChange={(e) => setTankCapacity(e.target.value)}
                  className="mt-1 tabular-nums"
                />
              </div>
              <div>
                <Label htmlFor="ob-odo">Odometer Saat Ini (km) *</Label>
                <Input
                  id="ob-odo"
                  type="number"
                  min={0}
                  required
                  value={initialOdometer}
                  onChange={(e) => {
                    setInitialOdometer(e.target.value);
                    if (!includeInitialOil) setOilOdometer(e.target.value);
                  }}
                  className="mt-1 tabular-nums"
                />
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={includeInitialOil}
                  onChange={(e) => setIncludeInitialOil(e.target.checked)}
                  className="h-4 w-4 accent-emerald-600"
                />
                <span>Catat ganti oli terakhir sekarang (opsional)</span>
              </label>

              {includeInitialOil && (
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <Label htmlFor="ob-oil-odo">Odo Oli Terakhir</Label>
                    <Input
                      id="ob-oil-odo"
                      type="number"
                      min={0}
                      required
                      value={oilOdometer}
                      onChange={(e) => setOilOdometer(e.target.value)}
                      className="mt-1 tabular-nums"
                    />
                  </div>
                  <div>
                    <Label htmlFor="ob-oil-date">Tanggal Ganti Oli</Label>
                    <Input
                      id="ob-oil-date"
                      type="date"
                      required
                      value={oilDate}
                      onChange={(e) => setOilDate(e.target.value)}
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label htmlFor="ob-oil-type">Jenis Oli</Label>
                    <Select
                      id="ob-oil-type"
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
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2">
              <Button type="submit" size="lg" loading={createVehicleMutation.isPending}>
                Simpan Motor &amp; Lanjut
              </Button>
            </div>
          </form>
        </Card>
      ) : (
        <Card className="space-y-5 p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Tautkan Bot Telegram (Opsional)
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                Catat isi bensin dan ganti oli langsung lewat chat Telegram, atau lewati dan atur nanti di Pengaturan.
              </p>
            </div>
            {tgStatusQuery.data?.linked ? (
              <Badge tone="success">Terhubung</Badge>
            ) : (
              <Badge tone="neutral">Belum Terhubung</Badge>
            )}
          </div>

          {tgStatusQuery.data?.linked ? (
            <AlertBanner
              tone="success"
              title="Telegram Berhasil Terhubung!"
              description={`Akun Telegram ${tgStatusQuery.data.telegramUsername ? `@${tgStatusQuery.data.telegramUsername}` : tgStatusQuery.data.telegramChatIdMasked ?? ''} sudah siap menerima perintah /bensin.`}
            />
          ) : (
            <div className="space-y-4">
              {!linkToken ? (
                <Button
                  type="button"
                  onClick={() => generateLinkMutation.mutate()}
                  loading={generateLinkMutation.isPending}
                >
                  Buat Tautan &amp; Kode Telegram
                </Button>
              ) : (
                <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-800/80 dark:bg-emerald-950/50">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium text-emerald-900 dark:text-emerald-300">
                        Kode Tautan 6 Karakter
                      </p>
                      <p className="font-mono text-2xl font-bold tracking-widest text-emerald-950 dark:text-emerald-100">
                        {linkToken.shortCode}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          navigator.clipboard?.writeText(`/link ${linkToken.shortCode}`);
                          setCopiedCode(true);
                          setTimeout(() => setCopiedCode(false), 2000);
                        }}
                      >
                        {copiedCode ? (
                          <>
                            <Check className="h-3.5 w-3.5" /> Disalin
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" /> Salin /link {linkToken.shortCode}
                          </>
                        )}
                      </Button>
                      <a
                        href={linkToken.deepLinkUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-medium text-white hover:bg-emerald-700"
                      >
                        <span>Buka Bot Telegram</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </div>
                  <p className="text-[11px] text-emerald-900 dark:text-emerald-300">
                    Berlaku sampai {formatDateTimeId(linkToken.expiresAt)} (10 menit).
                  </p>
                </div>
              )}

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => tgStatusQuery.refetch()}
                loading={tgStatusQuery.isFetching}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Cek Status Tautan</span>
              </Button>
            </div>
          )}

          <div className="flex items-center justify-between border-t border-slate-100 pt-4 dark:border-slate-800">
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              Motor pertama sudah siap!
            </span>
            <Button type="button" size="lg" onClick={() => router.replace('/dashboard')}>
              Lanjut ke Dashboard
            </Button>
          </div>
        </Card>
      )}
    </main>
  );
}
