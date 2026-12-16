'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme, type ThemeMode } from '@/components/providers/theme-provider';
import { cn } from '@/components/ui/primitives';

export function ThemeToggle({
  variant = 'icon',
  className,
}: {
  variant?: 'icon' | 'segmented';
  className?: string;
}) {
  const { theme, resolvedTheme, mounted, setTheme, toggleLightDark } = useTheme();

  if (variant === 'segmented') {
    const options: ReadonlyArray<{ mode: ThemeMode; label: string; icon: typeof Sun }> = [
      { mode: 'light', label: 'Terang', icon: Sun },
      { mode: 'dark', label: 'Gelap', icon: Moon },
      { mode: 'system', label: 'Sistem', icon: Monitor },
    ];

    return (
      <div
        role="group"
        aria-label="Pilih tema tampilan"
        className={cn(
          'inline-grid grid-cols-3 rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-950',
          className,
        )}
      >
        {options.map((opt) => {
          const Icon = opt.icon;
          const active = mounted && theme === opt.mode;
          return (
            <button
              key={opt.mode}
              type="button"
              onClick={() => setTheme(opt.mode)}
              className={cn(
                'inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors',
                active
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100',
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  const isDark = mounted && resolvedTheme === 'dark';

  return (
    <button
      type="button"
      onClick={toggleLightDark}
      aria-label={isDark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
      title={isDark ? 'Mode Terang' : 'Mode Gelap'}
      className={cn(
        'inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100',
        className,
      )}
    >
      {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}
