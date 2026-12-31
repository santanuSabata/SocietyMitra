import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  Users,
  CarFront,
  ReceiptIndianRupee,
  AlertTriangle,
  Wrench,
  ShieldCheck,
  Wallet,
  ArrowUpRight,
  ScanLine,
  TrendingUp,
  Megaphone,
  Sparkles,
} from 'lucide-react';
import { api, formatDateTime, formatINR, getApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { KpiCard } from '../../components/KpiCard';
import { StatusBadge } from '../../components/StatusBadge';

interface Overview {
  societyName: string;
  seeded?: boolean;
  totalSocieties?: number;
  kpis: {
    totalUnits: number;
    occupiedUnits: number;
    totalResidents: number;
    totalVehicles: number;
    visitorsInside: number;
    staffInside: number;
    openTickets: number;
    overstayAlerts: number;
    totalParkingSlots: number;
    occupiedParkingSlots: number;
    availableParkingSlots: number;
    totalCollected: number;
    totalExpenses: number;
    netBalance: number;
    pendingDues: number;
    overdueDues: number;
    collectionRate: number;
  };
  recentNotices: { id: number; title: string; priority: string; category: string; createdAt: string }[];
  recentEvents: { id: number; gateName: string; action: string; summary: string; createdAt: string }[];
}

function CollectionDonut({ rate }: { rate: number }) {
  const clamped = Math.max(0, Math.min(100, rate));
  const radius = 48;
  const circumference = 2 * Math.PI * radius;
  const dash = (clamped / 100) * circumference;

  return (
    <div className="relative w-32 h-32 shrink-0">
      <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          strokeWidth="12"
          className="stroke-slate-200 dark:stroke-slate-800"
        />
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          strokeWidth="12"
          strokeLinecap="round"
          stroke="url(#donutGrad)"
          strokeDasharray={`${dash} ${circumference}`}
          className="transition-all duration-700"
        />
        <defs>
          <linearGradient id="donutGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#10b981" />
            <stop offset="100%" stopColor="#0d9488" />
          </linearGradient>
        </defs>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-display text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums leading-none">
          {clamped}%
        </span>
        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mt-1">
          Collected
        </span>
      </div>
    </div>
  );
}

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

export function AdminDashboard() {
  const { user } = useAuth();
  const [data, setData] = useState<Overview | null>(null);
  const [seeding, setSeeding] = useState(false);
  const { notify } = useToast();

  const loadOverview = () => {
    api
      .get<Overview>('/dashboard/overview')
      .then((res) => setData(res.data))
      .catch((err) => notify(getApiError(err), 'error'));
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const handleLoadSampleData = async () => {
    setSeeding(true);
    try {
      if (data?.seeded === false) {
        await api.post<{ seeded: boolean; count: number }>('/workspace/seed');
        notify('Loaded 10 societies with 600 flats each (6,000 total flats)!');
      } else {
        const res = await api.post<{ seeded: boolean; societies: number; totalFlats: number }>(
          '/workspace/seed-10-societies'
        );
        notify(`Loaded ${res.data.societies} societies (${res.data.totalFlats.toLocaleString('en-IN')} total flats)!`);
      }
      loadOverview();
    } catch (err) {
      notify(getApiError(err, 'Failed to load sample data'), 'error');
    } finally {
      setSeeding(false);
    }
  };

  if (!data) {
    return (
      <div className="space-y-4">
        <div className="h-32 rounded-3xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-2xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const { kpis } = data;
  const occRate = kpis.totalUnits > 0 ? Math.round((kpis.occupiedUnits / kpis.totalUnits) * 100) : 0;
  const parkRate =
    kpis.totalParkingSlots > 0
      ? Math.round((kpis.occupiedParkingSlots / kpis.totalParkingSlots) * 100)
      : 0;
  const maxFin = Math.max(kpis.totalCollected, kpis.totalExpenses, kpis.pendingDues, 1);

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Executive Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-emerald-950 to-teal-900 text-white p-5 sm:p-7 shadow-lg">
        <div className="absolute -right-16 -top-16 w-64 h-64 rounded-full bg-emerald-500/20 blur-3xl pointer-events-none" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 backdrop-blur text-[11px] font-semibold text-emerald-200">
              <Sparkles className="w-3 h-3" />
              {data.societyName} • Live Command Center
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold mt-2.5 tracking-tight">
              {getGreeting()}, {user?.name?.split(' ')[0] || 'Admin'}
            </h1>
            <p className="text-xs sm:text-sm text-emerald-100/80 mt-1">
              {kpis.visitorsInside} visitors & {kpis.staffInside} staff inside right now • {kpis.openTickets} open helpdesk tickets
            </p>
          </div>
          <div className="flex flex-wrap gap-2 w-full sm:w-auto">
            <Link
              to="/billing"
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs sm:text-sm font-bold shadow-sm transition-colors"
            >
              Generate Bills <ArrowUpRight className="w-4 h-4" />
            </Link>
            <Link
              to="/car-gate"
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 backdrop-blur border border-white/15 text-white text-xs sm:text-sm font-semibold transition-colors"
            >
              <ScanLine className="w-4 h-4" /> Car QR Gate
            </Link>
          </div>
        </div>
      </div>

      {/* Explicit Sample Data Setup / 10-Society Loader */}
      {(data.seeded === false || kpis.totalUnits < 600 || (data.totalSocieties || 0) < 10) && (
        <div className="saas-card p-5 border-emerald-300/70 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              {data.seeded === false
                ? 'Your society workspace is ready'
                : 'Load 10 sample societies (600 flats each)'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-0.5">
              Populate 10 housing societies with 600 flats each (6,000 managed flats across Towers A–F) along with sample payments, bills, parking, notices & helpdesk.
            </p>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={handleLoadSampleData}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-bold shadow-sm transition-colors"
          >
            <Sparkles className="w-4 h-4" />
            {seeding ? 'Loading Societies...' : 'Load 10 Societies (600 Flats Each)'}
          </button>
        </div>
      )}

      {/* Primary KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <KpiCard
          title="Occupancy"
          value={`${kpis.occupiedUnits} / ${kpis.totalUnits}`}
          trend={`${occRate}%`}
          subtitle={
            data.totalSocieties && data.totalSocieties > 1
              ? `${data.totalSocieties} societies • ${kpis.totalResidents} residents`
              : `${kpis.totalResidents} residents`
          }
          icon={Building2}
          tone="emerald"
        />
        <KpiCard
          title="Collections"
          value={formatINR(kpis.totalCollected)}
          trend={`${kpis.collectionRate}%`}
          subtitle="Bills settled"
          icon={TrendingUp}
          tone="sky"
        />
        <KpiCard
          title="Pending Dues"
          value={formatINR(kpis.pendingDues)}
          subtitle={`${formatINR(kpis.overdueDues)} overdue`}
          icon={ReceiptIndianRupee}
          tone="amber"
        />
        <KpiCard
          title="Net Balance"
          value={formatINR(kpis.netBalance)}
          subtitle={`Exp: ${formatINR(kpis.totalExpenses)}`}
          icon={Wallet}
          tone="indigo"
        />
      </div>

      {/* SaaS Visual Analytics Row */}
      <div className="grid gap-4 sm:gap-5 lg:grid-cols-3">
        {/* Collection Health Donut */}
        <section className="saas-card p-5 flex items-center gap-5">
          <CollectionDonut rate={kpis.collectionRate} />
          <div className="flex-1 min-w-0 space-y-2.5">
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Billing Health
              </h2>
              <p className="text-[11px] text-slate-500">Current cycle snapshot</p>
            </div>
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" /> Paid
                </span>
                <span className="font-bold tabular-nums">{formatINR(kpis.totalCollected)}</span>
              </div>
              <div className="flex justify-between">
                <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span className="w-2 h-2 rounded-full bg-amber-500" /> Pending
                </span>
                <span className="font-bold tabular-nums">
                  {formatINR(Math.max(0, kpis.pendingDues - kpis.overdueDues))}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span className="w-2 h-2 rounded-full bg-rose-500" /> Overdue
                </span>
                <span className="font-bold tabular-nums text-rose-600 dark:text-rose-400">
                  {formatINR(kpis.overdueDues)}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Cashflow Bars */}
        <section className="saas-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Cashflow Overview
              </h2>
              <p className="text-[11px] text-slate-500">Income vs Expenses vs Dues</p>
            </div>
            <Link to="/accounting" className="text-[11px] font-semibold text-emerald-600 hover:underline">
              Ledger →
            </Link>
          </div>
          <div className="space-y-3 text-xs">
            {[
              { label: 'Collected Income', val: kpis.totalCollected, cls: 'bg-gradient-to-r from-emerald-500 to-teal-500' },
              { label: 'Pending Dues', val: kpis.pendingDues, cls: 'bg-gradient-to-r from-amber-400 to-orange-500' },
              { label: 'Society Expenses', val: kpis.totalExpenses, cls: 'bg-gradient-to-r from-rose-500 to-pink-500' },
            ].map((row) => (
              <div key={row.label} className="space-y-1">
                <div className="flex justify-between">
                  <span className="font-medium text-slate-600 dark:text-slate-300">{row.label}</span>
                  <span className="font-bold tabular-nums">{formatINR(row.val)}</span>
                </div>
                <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-700 ${row.cls}`}
                    style={{ width: `${Math.max(4, Math.round((row.val / maxFin) * 100))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Live Operations Pulse */}
        <section className="saas-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Facility Pulse
              </h2>
              <p className="text-[11px] text-slate-500">Flats, parking & SLA load</p>
            </div>
            <Link to="/parking" className="text-[11px] font-semibold text-emerald-600 hover:underline">
              Map →
            </Link>
          </div>
          <div className="space-y-3 text-xs">
            <div className="space-y-1">
              <div className="flex justify-between">
                <span className="font-medium text-slate-600 dark:text-slate-300">Flat Occupancy</span>
                <span className="font-bold tabular-nums">{occRate}%</span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div className="h-full rounded-full bg-emerald-500" style={{ width: `${occRate}%` }} />
              </div>
            </div>
            <div className="space-y-1">
              <div className="flex justify-between">
                <span className="font-medium text-slate-600 dark:text-slate-300">Parking Utilization</span>
                <span className="font-bold tabular-nums">{parkRate}% ({kpis.availableParkingSlots} free)</span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div className="h-full rounded-full bg-sky-500" style={{ width: `${parkRate}%` }} />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 pt-1">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2 text-center">
                <p className="font-display font-bold text-sm text-emerald-600 tabular-nums">{kpis.totalVehicles}</p>
                <p className="text-[10px] text-slate-500">Vehicles</p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2 text-center">
                <p className="font-display font-bold text-sm text-amber-600 tabular-nums">{kpis.overstayAlerts}</p>
                <p className="text-[10px] text-slate-500">Overstays</p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2 text-center">
                <p className="font-display font-bold text-sm text-sky-600 tabular-nums">{kpis.openTickets}</p>
                <p className="text-[10px] text-slate-500">Tickets</p>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Operations KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <KpiCard
          title="Visitors Inside"
          value={kpis.visitorsInside}
          subtitle={`${kpis.staffInside} staff inside`}
          icon={Users}
          tone="emerald"
        />
        <KpiCard
          title="Parking Bays"
          value={`${kpis.availableParkingSlots} Free`}
          subtitle={`${kpis.occupiedParkingSlots}/${kpis.totalParkingSlots} occupied`}
          icon={CarFront}
          tone="sky"
        />
        <KpiCard
          title="Overstay Alerts"
          value={kpis.overstayAlerts}
          subtitle="Visitor bays > 2 hrs"
          icon={AlertTriangle}
          tone={kpis.overstayAlerts > 0 ? 'rose' : 'slate'}
        />
        <KpiCard
          title="Open Helpdesk"
          value={kpis.openTickets}
          subtitle="Active tickets"
          icon={Wrench}
          tone="amber"
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Recent Gate Events */}
        <section className="saas-card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-600" />
              Live Gate Activity
            </h2>
            <Link to="/visitors" className="text-xs font-semibold text-emerald-600 hover:underline">
              View all →
            </Link>
          </div>
          <div className="space-y-3">
            {data.recentEvents.map((ev) => (
              <div
                key={ev.id}
                className="flex items-start justify-between gap-3 pb-3 border-b last:border-0 last:pb-0 border-slate-100 dark:border-slate-800"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {ev.summary}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {ev.gateName} • {formatDateTime(ev.createdAt)}
                  </p>
                </div>
                <StatusBadge
                  status={ev.action === 'alert' ? 'overdue' : ev.action === 'denied' ? 'denied' : 'active'}
                  label={ev.action}
                />
              </div>
            ))}
          </div>
        </section>

        {/* Recent Notices */}
        <section className="saas-card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Megaphone className="w-5 h-5 text-emerald-600" />
              Recent Notices
            </h2>
            <Link to="/notices" className="text-xs font-semibold text-emerald-600 hover:underline">
              Notice board →
            </Link>
          </div>
          <div className="space-y-3">
            {data.recentNotices.map((n) => (
              <div
                key={n.id}
                className="flex items-start justify-between gap-3 pb-3 border-b last:border-0 last:pb-0 border-slate-100 dark:border-slate-800"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {n.title}
                  </p>
                  <p className="text-xs text-slate-500 capitalize mt-0.5">
                    {n.category} • {formatDateTime(n.createdAt)}
                  </p>
                </div>
                <StatusBadge status={n.priority} />
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
