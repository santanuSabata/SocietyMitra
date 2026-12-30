import { LucideIcon } from 'lucide-react';

interface KpiCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: LucideIcon;
  tone?: 'emerald' | 'sky' | 'amber' | 'rose' | 'slate' | 'indigo';
  trend?: string;
}

const toneMap: Record<
  NonNullable<KpiCardProps['tone']>,
  { icon: string; bar: string; trend: string }
> = {
  emerald: {
    icon: 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm shadow-emerald-500/30',
    bar: 'bg-emerald-500',
    trend: 'text-emerald-700 bg-emerald-50 dark:bg-emerald-500/15 dark:text-emerald-300',
  },
  sky: {
    icon: 'bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-sm shadow-sky-500/30',
    bar: 'bg-sky-500',
    trend: 'text-sky-700 bg-sky-50 dark:bg-sky-500/15 dark:text-sky-300',
  },
  amber: {
    icon: 'bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-sm shadow-amber-500/30',
    bar: 'bg-amber-500',
    trend: 'text-amber-700 bg-amber-50 dark:bg-amber-500/15 dark:text-amber-300',
  },
  rose: {
    icon: 'bg-gradient-to-br from-rose-500 to-pink-600 text-white shadow-sm shadow-rose-500/30',
    bar: 'bg-rose-500',
    trend: 'text-rose-700 bg-rose-50 dark:bg-rose-500/15 dark:text-rose-300',
  },
  slate: {
    icon: 'bg-gradient-to-br from-slate-600 to-slate-800 text-white shadow-sm',
    bar: 'bg-slate-400',
    trend: 'text-slate-700 bg-slate-100 dark:bg-slate-800 dark:text-slate-300',
  },
  indigo: {
    icon: 'bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm shadow-indigo-500/30',
    bar: 'bg-indigo-500',
    trend: 'text-indigo-700 bg-indigo-50 dark:bg-indigo-500/15 dark:text-indigo-300',
  },
};

export function KpiCard({
  title,
  value,
  subtitle,
  icon: Icon,
  tone = 'emerald',
  trend,
}: KpiCardProps) {
  const styles = toneMap[tone];
  return (
    <div className="saas-card-hover relative overflow-hidden p-4 sm:p-5 group">
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
            {title}
          </p>
          <p className="mt-2 font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums tracking-tight truncate">
            {value}
          </p>
          <div className="mt-1.5 flex items-center gap-2 flex-wrap">
            {trend && (
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${styles.trend}`}>
                {trend}
              </span>
            )}
            {subtitle && (
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                {subtitle}
              </p>
            )}
          </div>
        </div>
        <div
          className={`p-2.5 rounded-xl shrink-0 transition-transform duration-200 group-hover:scale-105 ${styles.icon}`}
        >
          <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
        </div>
      </div>
      <div className={`absolute bottom-0 left-0 right-0 h-[2px] opacity-0 group-hover:opacity-100 transition-opacity ${styles.bar}`} />
    </div>
  );
}
