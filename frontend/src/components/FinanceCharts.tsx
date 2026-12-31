import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, PieChart as PieChartIcon, TrendingUp } from 'lucide-react';
import { formatINR } from '../api/client';
import { useTheme } from '../context/ThemeContext';

export interface FinanceInvoice {
  id: number;
  billingMonth: number;
  billingYear: number;
  totalAmount: string | number;
  status: string;
}

export interface FinancePayment {
  id: number;
  amount: string | number;
  paidAt?: string | null;
}

export interface FinanceExpense {
  id: number;
  category: string;
  amount: string | number;
  expenseDate?: string | null;
}

interface MonthlyPoint {
  key: string;
  label: string;
  billed: number;
  collected: number;
  pending: number;
  expenses: number;
}

interface CategorySlice {
  name: string;
  key: string;
  value: number;
  share: number;
  color: string;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const CATEGORY_COLORS = [
  '#059669',
  '#0284c7',
  '#d97706',
  '#e11d48',
  '#4f46e5',
  '#0d9488',
  '#7c3aed',
  '#64748b',
];

const CATEGORY_LABELS: Record<string, string> = {
  security: 'Security',
  housekeeping: 'Housekeeping',
  lift: 'Lift Maintenance',
  electricity: 'Electricity',
  water: 'Water Supply',
  repairs: 'Repairs',
  landscaping: 'Landscaping',
  admin: 'Administration',
  other: 'Other',
};

function formatCompactINR(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 10000000) return `₹${(value / 10000000).toFixed(1)}Cr`;
  if (abs >= 100000) return `₹${(value / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `₹${(value / 1000).toFixed(abs % 1000 === 0 ? 0 : 1)}K`;
  return `₹${Math.round(value)}`;
}

function monthKeyFromDate(raw?: string | null): { key: string; label: string } | null {
  if (!raw) return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  return {
    key: `${y}-${String(m).padStart(2, '0')}`,
    label: `${MONTH_NAMES[m - 1]} ${String(y).slice(-2)}`,
  };
}

function formatCategory(raw: string): string {
  const k = (raw || 'other').toLowerCase().trim();
  return CATEGORY_LABELS[k] || k.charAt(0).toUpperCase() + k.slice(1).replace(/_/g, ' ');
}

interface ChartTooltipPayloadItem {
  name?: string;
  value?: number;
  color?: string;
}

function FinancialTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: ChartTooltipPayloadItem[];
  label?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 shadow-lg text-xs">
      {label && (
        <p className="font-semibold text-slate-900 dark:text-white mb-1.5 pb-1 border-b border-slate-100 dark:border-slate-800">
          {label}
        </p>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={`${entry.name || idx}`} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span
                className="w-2.5 h-2.5 rounded-sm shrink-0"
                style={{ backgroundColor: entry.color || '#059669' }}
              />
              {entry.name}
            </span>
            <span className="font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {formatINR(Number(entry.value || 0))}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function ExpenseTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: { payload?: CategorySlice }[];
}) {
  const item = payload?.[0]?.payload;
  if (!active || !item) return null;
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 shadow-lg text-xs">
      <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
        <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: item.color }} />
        {item.name}
      </p>
      <p className="mt-1 font-mono tabular-nums text-slate-700 dark:text-slate-200">
        {formatINR(item.value)} · {item.share.toFixed(1)}%
      </p>
    </div>
  );
}

export function FinanceAnalyticsPanel({
  invoices,
  payments,
  expenses,
  loading = false,
  title = 'Collection Trends & Expense Breakdown',
}: {
  invoices: FinanceInvoice[];
  payments: FinancePayment[];
  expenses: FinanceExpense[];
  loading?: boolean;
  title?: string;
}) {
  const { theme } = useTheme();
  const [chartView, setChartView] = useState<'bar' | 'area'>('bar');

  const isDark = theme === 'dark';
  const gridColor = isDark ? '#1e293b' : '#e2e8f0';
  const tickColor = isDark ? '#94a3b8' : '#64748b';

  const monthlyData = useMemo<MonthlyPoint[]>(() => {
    const map = new Map<string, MonthlyPoint>();
    const ensure = (key: string, label: string) => {
      let row = map.get(key);
      if (!row) {
        row = { key, label, billed: 0, collected: 0, pending: 0, expenses: 0 };
        map.set(key, row);
      }
      return row;
    };

    for (const inv of invoices) {
      const m = Number(inv.billingMonth || 0);
      const y = Number(inv.billingYear || 0);
      if (m < 1 || m > 12 || y < 2000) continue;
      const key = `${y}-${String(m).padStart(2, '0')}`;
      const label = `${MONTH_NAMES[m - 1]} ${String(y).slice(-2)}`;
      const row = ensure(key, label);
      const amt = Number(inv.totalAmount || 0);
      row.billed += amt;
      if (inv.status === 'paid') {
        row.collected += amt;
      } else {
        row.pending += amt;
      }
    }

    // If payments exist in a month not covered by paid invoices, capture them without double-counting
    const paymentByMonth = new Map<string, { label: string; amount: number }>();
    for (const pay of payments) {
      const mk = monthKeyFromDate(pay.paidAt);
      if (!mk) continue;
      const existing = paymentByMonth.get(mk.key);
      if (existing) {
        existing.amount += Number(pay.amount || 0);
      } else {
        paymentByMonth.set(mk.key, { label: mk.label, amount: Number(pay.amount || 0) });
      }
    }
    for (const [key, val] of paymentByMonth.entries()) {
      const row = ensure(key, val.label);
      if (val.amount > row.collected) {
        row.collected = val.amount;
      }
    }

    for (const ex of expenses) {
      const mk = monthKeyFromDate(ex.expenseDate);
      if (!mk) continue;
      const row = ensure(mk.key, mk.label);
      row.expenses += Number(ex.amount || 0);
    }

    return Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key));
  }, [invoices, payments, expenses]);

  const { expenseSlices, totalExpenses } = useMemo<{
    expenseSlices: CategorySlice[];
    totalExpenses: number;
  }>(() => {
    const totals = new Map<string, number>();
    let grand = 0;
    for (const ex of expenses) {
      const amt = Number(ex.amount || 0);
      if (amt <= 0) continue;
      const key = (ex.category || 'other').toLowerCase().trim();
      totals.set(key, (totals.get(key) || 0) + amt);
      grand += amt;
    }
    const sorted = Array.from(totals.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([key, value], idx) => ({
        key,
        name: formatCategory(key),
        value,
        share: grand > 0 ? (value / grand) * 100 : 0,
        color: CATEGORY_COLORS[idx % CATEGORY_COLORS.length],
      }));
    return { expenseSlices: sorted, totalExpenses: grand };
  }, [expenses]);

  const totals = useMemo(() => {
    let billed = 0;
    let collected = 0;
    let pending = 0;
    for (const row of monthlyData) {
      billed += row.billed;
      collected += row.collected;
      pending += row.pending;
    }
    const rate = billed > 0 ? Math.round((collected / billed) * 100) : 0;
    return { billed, collected, pending, rate };
  }, [monthlyData]);

  if (loading) {
    return (
      <div className="grid gap-4 lg:grid-cols-5">
        <div className="lg:col-span-3 h-[360px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-800/50 animate-pulse" />
        <div className="lg:col-span-2 h-[360px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-800/50 animate-pulse" />
      </div>
    );
  }

  return (
    <section aria-label={title} className="grid gap-4 lg:grid-cols-5">
      {/* Monthly Maintenance Collection Trends */}
      <div className="lg:col-span-3 saas-card p-5 flex flex-col min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-600 shrink-0" />
              Monthly Maintenance Collection Trend
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
              Billed {formatINR(totals.billed)} · Collected {formatINR(totals.collected)} ({totals.rate}%) · Pending {formatINR(totals.pending)}
            </p>
          </div>
          <div
            role="group"
            aria-label="Chart display mode"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 shrink-0"
          >
            <button
              type="button"
              onClick={() => setChartView('bar')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                chartView === 'bar'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              Bars
            </button>
            <button
              type="button"
              onClick={() => setChartView('area')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                chartView === 'area'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              Trend
            </button>
          </div>
        </div>

        {monthlyData.length === 0 ? (
          <div className="flex-1 min-h-[260px] flex flex-col items-center justify-center text-center px-4">
            <BarChart3 className="w-8 h-8 text-slate-300 dark:text-slate-700 mb-2" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              No billing or expense history yet
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Generate monthly invoices or log expenses to view trends over time.
            </p>
          </div>
        ) : (
          <div className="w-full h-[260px] min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              {chartView === 'bar' ? (
                <BarChart data={monthlyData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: tickColor, fontSize: 12 }}
                    axisLine={{ stroke: gridColor }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={formatCompactINR}
                    tick={{ fill: tickColor, fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    width={58}
                  />
                  <Tooltip content={<FinancialTooltip />} cursor={{ fill: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.04)' }} />
                  <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                  <Bar dataKey="billed" name="Billed" fill="#0284c7" radius={[6, 6, 0, 0]} maxBarSize={38} />
                  <Bar dataKey="collected" name="Collected" fill="#059669" radius={[6, 6, 0, 0]} maxBarSize={38} />
                  <Bar dataKey="pending" name="Pending" fill="#d97706" radius={[6, 6, 0, 0]} maxBarSize={38} />
                  <Bar dataKey="expenses" name="Expenses" fill="#e11d48" radius={[6, 6, 0, 0]} maxBarSize={38} />
                </BarChart>
              ) : (
                <AreaChart data={monthlyData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="finCollectedGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#059669" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#059669" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="finBilledGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0284c7" stopOpacity={0.2} />
                      <stop offset="95%" stopColor="#0284c7" stopOpacity={0.01} />
                    </linearGradient>
                    <linearGradient id="finExpenseGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#e11d48" stopOpacity={0.18} />
                      <stop offset="95%" stopColor="#e11d48" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: tickColor, fontSize: 12 }}
                    axisLine={{ stroke: gridColor }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={formatCompactINR}
                    tick={{ fill: tickColor, fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    width={58}
                  />
                  <Tooltip content={<FinancialTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                  <Area
                    type="monotone"
                    dataKey="billed"
                    name="Billed"
                    stroke="#0284c7"
                    strokeWidth={2}
                    fill="url(#finBilledGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="collected"
                    name="Collected"
                    stroke="#059669"
                    strokeWidth={2.5}
                    fill="url(#finCollectedGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="expenses"
                    name="Expenses"
                    stroke="#e11d48"
                    strokeWidth={2}
                    fill="url(#finExpenseGrad)"
                  />
                </AreaChart>
              )}
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Expense Category Breakdown */}
      <div className="lg:col-span-2 saas-card p-5 flex flex-col min-w-0">
        <div className="mb-4">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <PieChartIcon className="w-4 h-4 text-rose-600 shrink-0" />
            Expense Breakdown
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            {expenseSlices.length} {expenseSlices.length === 1 ? 'category' : 'categories'} · Total {formatINR(totalExpenses)}
          </p>
        </div>

        {expenseSlices.length === 0 ? (
          <div className="flex-1 min-h-[260px] flex flex-col items-center justify-center text-center px-4">
            <PieChartIcon className="w-8 h-8 text-slate-300 dark:text-slate-700 mb-2" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              No expenses recorded yet
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Log expense vouchers to see spending by category.
            </p>
          </div>
        ) : (
          <div className="flex-1 flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-4 min-w-0">
            <div className="relative w-full max-w-[200px] h-[200px] shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={expenseSlices}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={56}
                    outerRadius={84}
                    paddingAngle={2}
                    strokeWidth={0}
                  >
                    {expenseSlices.map((slice) => (
                      <Cell key={slice.key} fill={slice.color} />
                    ))}
                  </Pie>
                  <Tooltip content={<ExpenseTooltip />} />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-2">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Total Spend
                </span>
                <span className="font-display text-sm font-extrabold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                  {formatCompactINR(totalExpenses)}
                </span>
              </div>
            </div>

            <div className="w-full flex-1 min-w-0 divide-y divide-slate-100 dark:divide-slate-800">
              {expenseSlices.map((slice) => (
                <div key={slice.key} className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: slice.color }}
                      aria-hidden="true"
                    />
                    <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
                      {slice.name}
                    </span>
                  </div>
                  <div className="text-right shrink-0 tabular-nums font-mono">
                    <span className="font-bold text-slate-900 dark:text-white">
                      {formatINR(slice.value)}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400 ml-1.5">
                      {slice.share.toFixed(0)}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
