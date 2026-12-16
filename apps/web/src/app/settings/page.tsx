'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, ExternalLink, LogOut, RefreshCw, Unlink } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { useAuth } from '@/components/providers/app-providers';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  Input,
  Label,
  Modal,
  Select,
  Spinner,
} from '@/components/ui/primitives';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { profileApi } from '@/lib/api-client';
import { formatDateTimeId } from '@/lib/format';
import type { TelegramLinkTokenDto } from '@/lib/types';

const TIMEZONES = [
  { value: 'Asia/Jakarta', label: 'WIB (Asia/Jakarta)' },
  { value: 'Asia/Makassar', label: 'WITA (Asia/Makassar)' },
  { value: 'Asia/Jayapura', label: 'WIT (Asia/Jayapura)' },
];

function SettingsContent() {
  const { user, setUser, logout } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [name, setName] = useState(user?.name ?? '');
  const [timezone, setTimezone] = useState(user?.timezone ?? 'Asia/Jakarta');
  const [reminderHour, setReminderHour] = useState(String(user?.reminderHour ?? 8));
  const [anomalyMinKmpl, setAnomalyMinKmpl] = useState(String(user?.anomalyMinKmpl ?? 8));
  const [anomalyMaxKmpl, setAnomalyMaxKmpl] = useState(String(user?.anomalyMaxKmpl ?? 100));

  const [profileFeedback, setProfileFeedback] = useState<{
    tone: 'success' | 'danger';
    message: string;
  } | null>(null);

  const [linkToken, setLinkToken] = useState<TelegramLinkTokenDto | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [unlinkOpen, setUnlinkOpen] = useState(false);

  useEffect(() => {
    if (!user) return;
    setName(user.name);
    setTimezone(user.timezone);
    setReminderHour(String(user.reminderHour ?? 8));
    setAnomalyMinKmpl(String(user.anomalyMinKmpl ?? 8));
    setAnomalyMaxKmpl(String(user.anomalyMaxKmpl ?? 100));
  }, [user]);

  const tgStatusQuery = useQuery({
    queryKey: ['telegram-status'],
    queryFn: () => profileApi.getTelegramStatus(),
    enabled: Boolean(user),
  });

  const updateProfileMutation = useMutation({
    mutationFn: () =>
      profileApi.updateMe({
        name: name.trim(),
        timezone,
        reminderHour: Number(reminderHour),
        anomalyMinKmpl: Number(anomalyMinKmpl),
        anomalyMaxKmpl: Number(anomalyMaxKmpl),
      }),
    onSuccess: (updated) => {
      setUser(updated);
      setProfileFeedback({ tone: 'success', message: 'Preferensi profil berhasil disimpan.' });
    },
    onError: (err) => {
      setProfileFeedback({
        tone: 'danger',
        message: err instanceof Error ? err.message : 'Gagal memperbarui profil.',
      });
    },
  });

  const generateLinkMutation = useMutation({
    mutationFn: () => profileApi.createTelegramLinkToken(),
    onSuccess: (data) => {
      setLinkToken(data);
    },
  });

  const unlinkMutation = useMutation({
    mutationFn: () => profileApi.unlinkTelegram(),
    onSuccess: async () => {
      setUnlinkOpen(false);
      setLinkToken(null);
      await queryClient.invalidateQueries({ queryKey: ['telegram-status'] });
      if (user) {
        setUser({ ...user, telegramLinked: false, telegramUsername: null });
      }
    },
  });

  const tgStatus = tgStatusQuery.data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          Pengaturan Akun &amp; Integrasi
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Atur preferensi pengingat, ambang deteksi anomali BBM, tampilan tema, dan tautan Bot Telegram.
        </p>
      </div>

      {/* Tema Tampilan */}
      <Card className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center sm:p-6">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Tampilan Tema</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Pilih mode Terang, Gelap, atau ikuti pengaturan perangkat Anda secara otomatis.
          </p>
        </div>
        <ThemeToggle variant="segmented" />
      </Card>

      {/* Profil */}
      <Card className="p-5 sm:p-6">
        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
          Profil &amp; Preferensi
        </h2>
        <form
          className="mt-4 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setProfileFeedback(null);
            updateProfileMutation.mutate();
          }}
        >
          {profileFeedback && (
            <AlertBanner
              tone={profileFeedback.tone}
              title={profileFeedback.tone === 'success' ? 'Tersimpan' : 'Gagal'}
              description={profileFeedback.message}
              onDismiss={() => setProfileFeedback(null)}
            />
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="set-name">Nama Lengkap</Label>
              <Input
                id="set-name"
                required
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="set-email">Email</Label>
              <Input id="set-email" disabled value={user?.email ?? ''} className="mt-1" />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="set-tz">Zona Waktu</Label>
              <Select
                id="set-tz"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="mt-1"
              >
                {TIMEZONES.map((tz) => (
                  <option key={tz.value} value={tz.value}>
                    {tz.label}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="set-hour">Jam Pengingat Harian (0–23)</Label>
              <Input
                id="set-hour"
                type="number"
                min={0}
                max={23}
                required
                value={reminderHour}
                onChange={(e) => setReminderHour(e.target.value)}
                className="mt-1 tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="set-min-kmpl">Batas Bawah Anomali (km/L)</Label>
              <Input
                id="set-min-kmpl"
                type="number"
                min={1}
                max={200}
                required
                value={anomalyMinKmpl}
                onChange={(e) => setAnomalyMinKmpl(e.target.value)}
                className="mt-1 tabular-nums"
              />
            </div>
            <div>
              <Label htmlFor="set-max-kmpl">Batas Atas Anomali (km/L)</Label>
              <Input
                id="set-max-kmpl"
                type="number"
                min={2}
                max={500}
                required
                value={anomalyMaxKmpl}
                onChange={(e) => setAnomalyMaxKmpl(e.target.value)}
                className="mt-1 tabular-nums"
              />
            </div>
          </div>

          <div className="flex justify-end border-t border-slate-100 pt-4 dark:border-slate-800">
            <Button type="submit" loading={updateProfileMutation.isPending}>
              Simpan Perubahan Profil
            </Button>
          </div>
        </form>
      </Card>

      {/* Telegram Linking */}
      <Card className="space-y-4 p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Integrasi Bot Telegram
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Input cepat langsung dari SPBU via /bensin dan notifikasi pengingat servis.
            </p>
          </div>
          {tgStatusQuery.isLoading ? (
            <Badge tone="neutral">Memuat...</Badge>
          ) : tgStatus?.linked ? (
            <Badge tone="success">Terhubung</Badge>
          ) : (
            <Badge tone="neutral">Belum Terhubung</Badge>
          )}
        </div>

        {tgStatusQuery.isLoading ? (
          <Spinner label="Memeriksa status Telegram..." />
        ) : tgStatus?.linked ? (
          <div className="flex flex-col justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 sm:flex-row sm:items-center dark:border-emerald-800/80 dark:bg-emerald-950/50">
            <div className="text-xs text-emerald-950 dark:text-emerald-200">
              <p className="font-semibold">
                Terhubung ke{' '}
                {tgStatus.telegramUsername
                  ? `@${tgStatus.telegramUsername}`
                  : `Chat ID ${tgStatus.telegramChatIdMasked ?? ''}`}
              </p>
              <p className="mt-0.5 opacity-80">
                Kirim perintah <code>/bensin</code>, <code>/oli</code>, <code>/status</code>, atau{' '}
                <code>/motor</code> langsung di Telegram.
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={() => setUnlinkOpen(true)}>
              <Unlink className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
              <span>Putuskan Tautan</span>
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                onClick={() => generateLinkMutation.mutate()}
                loading={generateLinkMutation.isPending}
              >
                Generate Kode &amp; Deep Link Telegram
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => tgStatusQuery.refetch()}
                loading={tgStatusQuery.isFetching}
              >
                <RefreshCw className="h-4 w-4" />
                <span>Refresh Status</span>
              </Button>
            </div>

            {linkToken && (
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
                      <span>Buka Telegram</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
                <p className="text-[11px] text-emerald-900 dark:text-emerald-300">
                  Berlaku hingga {formatDateTimeId(linkToken.expiresAt)} (10 menit).
                </p>
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Logout Card (terutama untuk viewport mobile) */}
      <Card className="flex items-center justify-between p-5 md:hidden">
        <div>
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Sesi Akun</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">{user?.email}</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={async () => {
            await logout();
            router.replace('/login');
          }}
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Keluar</span>
        </Button>
      </Card>

      <Modal
        open={unlinkOpen}
        onClose={() => setUnlinkOpen(false)}
        title="Putuskan Tautan Telegram?"
        description="Bot Telegram tidak akan bisa mencatat BBM atau menerima pengingat sebelum ditautkan kembali."
        maxWidthClass="max-w-md"
      >
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setUnlinkOpen(false)}>
            Batal
          </Button>
          <Button
            variant="danger"
            loading={unlinkMutation.isPending}
            onClick={() => unlinkMutation.mutate()}
          >
            Ya, Putuskan Tautan
          </Button>
        </div>
      </Modal>
    </div>
  );
}

export default function SettingsPage() {
  return <AppShell requireVehicle={false}>{() => <SettingsContent />}</AppShell>;
}
