'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatKm, formatKmpl, formatRupiah } from '@/lib/format';
import type { FuelTrendPointDto, MonthlyExpenseBucketDto } from '@/lib/types';

const SHORT_MONTHS_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

export function formatMonthShort(ym: string): string {
  const [y, m] = ym.split('-');
  const idx = Number.parseInt(m ?? '1', 10) - 1;
  const label = SHORT_MONTHS_ID[idx] ?? m;
  return `${label} ${(y ?? '').slice(-2)}`;
}

function formatDateShort(dateIso: string): string {
  const [, m, d] = dateIso.split('-');
  const idx = Number.parseInt(m ?? '1', 10) - 1;
  const monthLabel = SHORT_MONTHS_ID[idx] ?? m;
  return `${Number.parseInt(d ?? '1', 10)} ${monthLabel}`;
}

function formatCompactRupiah(value: number): string {
  if (value >= 1_000_000) {
    const jt = value / 1_000_000;
    return `Rp ${jt.toLocaleString('id-ID', { maximumFractionDigits: 1 })}jt`;
  }
  if (value >= 1_000) {
    return `Rp ${Math.round(value / 1_000)}rb`;
  }
  return `Rp ${value}`;
}

interface FuelChartRow {
  readonly label: string;
  readonly dateLabel: string;
  readonly odometer: number;
  readonly liters: number;
  readonly costPerKm: number | null;
  readonly status: 'CALCULATED' | 'ESTIMATED';
  readonly kmPerLiter: number;
  readonly actualKmpl: number | null;
  readonly estimatedKmpl: number | null;
}

function FuelTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload: FuelChartRow }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]!.payload;
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-lg dark:border-slate-700 dark:bg-slate-900">
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <span className="font-bold text-slate-900 dark:text-slate-100">
          {formatDateShort(row.dateLabel)}
        </span>
        <span
          className={
            row.status === 'CALCULATED'
              ? 'rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
              : 'rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:bg-amber-950/70 dark:text-amber-300'
          }
        >
          {row.status === 'CALCULATED' ? 'AKTUAL' : 'ESTIMASI'}
        </span>
      </div>
      <div className="space-y-0.5 text-slate-600 tabular-nums dark:text-slate-300">
        <p>
          Efisiensi:{' '}
          <strong className="text-slate-900 dark:text-slate-100">
            {formatKmpl(row.kmPerLiter)}
          </strong>
        </p>
        <p>Odometer: {formatKm(row.odometer)}</p>
        <p>Volume: {row.liters.toLocaleString('id-ID', { maximumFractionDigits: 2 })} L</p>
        {row.costPerKm !== null && <p>Biaya/km: {formatRupiah(row.costPerKm)}/km</p>}
      </div>
    </div>
  );
}

export function FuelTrendChart({ points }: { points: FuelTrendPointDto[] }) {
  const rows: FuelChartRow[] = points.map((p) => ({
    label: formatDateShort(p.dateLabel),
    dateLabel: p.dateLabel,
    odometer: p.odometer,
    liters: p.liters,
    costPerKm: p.costPerKm,
    status: p.status,
    kmPerLiter: p.kmPerLiter,
    actualKmpl: p.status === 'CALCULATED' ? p.kmPerLiter : null,
    estimatedKmpl: p.status === 'ESTIMATED' ? p.kmPerLiter : null,
  }));

  const hasActual = rows.some((r) => r.actualKmpl !== null);
  const hasEstimated = rows.some((r) => r.estimatedKmpl !== null);

  return (
    <div className="h-[290px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={rows} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" className="stroke-slate-200 dark:stroke-slate-800" />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: '#64748b' }}
            tickLine={false}
            axisLine={{ stroke: '#94a3b8', strokeOpacity: 0.3 }}
            minTickGap={18}
          />
          <YAxis
            domain={['auto', 'auto']}
            tick={{ fontSize: 11, fill: '#64748b' }}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v: number) => `${v}`}
          />
          <Tooltip content={<FuelTooltip />} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
          {hasActual && (
            <Line
              type="monotone"
              dataKey="actualKmpl"
              name="Aktual (Full-to-Full)"
              stroke="#059669"
              strokeWidth={2.5}
              dot={{ r: 3.5, fill: '#059669' }}
              activeDot={{ r: 5.5 }}
              connectNulls
            />
          )}
          {hasEstimated && (
            <Line
              type="monotone"
              dataKey="estimatedKmpl"
              name="Estimasi (E-to-E)"
              stroke="#d97706"
              strokeWidth={2}
              strokeDasharray="6 4"
              dot={{ r: 3, fill: '#d97706' }}
              activeDot={{ r: 5 }}
              connectNulls
            />
          )}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

interface ExpenseChartRow extends MonthlyExpenseBucketDto {
  readonly label: string;
}

function ExpensesTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload: ExpenseChartRow }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]!.payload;
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-lg dark:border-slate-700 dark:bg-slate-900">
      <p className="mb-1.5 font-bold text-slate-900 dark:text-slate-100">{row.label}</p>
      <div className="space-y-0.5 text-slate-600 tabular-nums dark:text-slate-300">
        <p className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
            BBM
          </span>
          <strong className="text-slate-900 dark:text-slate-100">
            {formatRupiah(row.fuelCost)}
          </strong>
        </p>
        <p className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full bg-sky-500" />
            Servis &amp; Part
          </span>
          <strong className="text-slate-900 dark:text-slate-100">
            {formatRupiah(row.maintenanceCost)}
          </strong>
        </p>
        <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
        <p className="flex items-center justify-between gap-4 font-semibold text-slate-900 dark:text-slate-100">
          <span>Total</span>
          <span>{formatRupiah(row.totalCost)}</span>
        </p>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Volume BBM: {row.fuelLiters.toLocaleString('id-ID', { maximumFractionDigits: 2 })} L
        </p>
      </div>
    </div>
  );
}

export function MonthlyExpensesChart({ monthly }: { monthly: MonthlyExpenseBucketDto[] }) {
  const rows: ExpenseChartRow[] = monthly.map((m) => ({
    ...m,
    label: formatMonthShort(m.month),
  }));

  return (
    <div className="h-[290px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 10, right: 12, left: 4, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" className="stroke-slate-200 dark:stroke-slate-800" />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: '#64748b' }}
            tickLine={false}
            axisLine={{ stroke: '#94a3b8', strokeOpacity: 0.3 }}
          />
          <YAxis
            tick={{ fontSize: 11, fill: '#64748b' }}
            tickLine={false}
            axisLine={false}
            width={62}
            tickFormatter={formatCompactRupiah}
          />
          <Tooltip content={<ExpensesTooltip />} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
          <Bar
            dataKey="fuelCost"
            name="BBM"
            stackId="spend"
            fill="#10b981"
            radius={[0, 0, 0, 0]}
          />
          <Bar
            dataKey="maintenanceCost"
            name="Servis & Part"
            stackId="spend"
            fill="#0ea5e9"
            radius={[4, 4, 0, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
