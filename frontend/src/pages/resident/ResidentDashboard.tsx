import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Home,
  ReceiptIndianRupee,
  QrCode,
  Wrench,
  CarFront,
  CalendarDays,
  ArrowUpRight,
  Sparkles,
  Megaphone,
} from 'lucide-react';
import { api, formatDateTime, formatINR, getApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { KpiCard } from '../../components/KpiCard';
import { StatusBadge } from '../../components/StatusBadge';

interface ResidentOverview {
  societyName: string;
  myFlat?: {
    unit: { flatNumber: string; bhkType: string; areaSqft: number; intercomExt: string | null };
    pendingDues: number;
    openTickets: number;
    vehicleCount: number;
  };
  recentNotices: { id: number; title: string; priority: string; category: string; createdAt: string }[];
}

export function ResidentDashboard() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [data, setData] = useState<ResidentOverview | null>(null);

  useEffect(() => {
    api
      .get<ResidentOverview>('/dashboard/overview')
      .then((res) => setData(res.data))
      .catch((err) => notify(getApiError(err), 'error'));
  }, []);

  if (!data) {
    return (
      <div className="space-y-4">
        <div className="h-36 rounded-3xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-2xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-700 via-teal-800 to-slate-900 text-white p-5 sm:p-7 shadow-lg flex flex-wrap items-center justify-between gap-4">
        <div className="absolute -right-12 -bottom-16 w-60 h-60 rounded-full bg-emerald-400/20 blur-3xl pointer-events-none" />
        <div className="relative">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 backdrop-blur text-[11px] font-semibold text-emerald-200">
            <Sparkles className="w-3 h-3" /> {data.societyName}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold mt-2 tracking-tight">
            Welcome home, {user?.name?.split(' ')[0]}!
          </h1>
          <p className="text-emerald-100/90 text-xs sm:text-sm mt-1">
            {data.myFlat?.unit
              ? `Flat ${data.myFlat.unit.flatNumber} • ${data.myFlat.unit.bhkType} • ${data.myFlat.unit.areaSqft} sq.ft • Intercom ${data.myFlat.unit.intercomExt || '—'}`
              : 'Resident Self-Service Portal'}
          </p>
        </div>
        <div className="relative flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <Link
            to="/scan-gate"
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-white text-emerald-900 font-bold text-sm hover:bg-emerald-50 shadow-md transition-colors whitespace-nowrap"
          >
            <QrCode className="w-4 h-4" />
            Scan Gate QR
          </Link>
          <Link
            to="/pre-approve"
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600/80 hover:bg-emerald-600 text-white border border-white/20 font-bold text-sm shadow-md transition-colors whitespace-nowrap"
          >
            Invite Guest
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <KpiCard
          title="My Pending Dues"
          value={formatINR(data.myFlat?.pendingDues || 0)}
          subtitle="Tap My Bills to pay"
          icon={ReceiptIndianRupee}
          tone={(data.myFlat?.pendingDues || 0) > 0 ? 'amber' : 'emerald'}
        />
        <KpiCard
          title="Open Tickets"
          value={data.myFlat?.openTickets || 0}
          subtitle="Helpdesk complaints"
          icon={Wrench}
          tone="sky"
        />
        <KpiCard
          title="My Vehicles"
          value={data.myFlat?.vehicleCount || 0}
          subtitle="QR sticker linked"
          icon={CarFront}
          tone="indigo"
        />
        <KpiCard
          title="My Unit"
          value={data.myFlat?.unit?.flatNumber || '—'}
          subtitle={data.myFlat?.unit?.bhkType || 'Flat'}
          icon={Home}
          tone="emerald"
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2 saas-card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <Megaphone className="w-5 h-5 text-emerald-600" />
              Latest Society Notices
            </h2>
            <Link to="/notices" className="text-xs font-semibold text-emerald-600 hover:underline">
              View all →
            </Link>
          </div>
          <div className="space-y-3">
            {data.recentNotices.map((n) => (
              <div
                key={n.id}
                className="flex items-start justify-between gap-3 pb-3 border-b last:border-0 last:pb-0 border-slate-100 dark:border-slate-800"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{n.title}</p>
                  <p className="text-xs text-slate-500 capitalize mt-0.5">
                    {n.category} • {formatDateTime(n.createdAt)}
                  </p>
                </div>
                <StatusBadge status={n.priority} />
              </div>
            ))}
          </div>
        </div>

        <div className="saas-card p-5 space-y-2">
          <h2 className="font-display text-base font-bold mb-2">Quick Actions</h2>
          {[
            { to: '/my-bills', label: 'Pay Maintenance Bill', icon: ReceiptIndianRupee, tone: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300' },
            { to: '/pre-approve', label: 'Pre-Approve Delivery / Cab', icon: QrCode, tone: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300' },
            { to: '/my-flat', label: 'Download Car QR Sticker', icon: CarFront, tone: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300' },
            { to: '/helpdesk', label: 'Raise Complaint', icon: Wrench, tone: 'bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300' },
            { to: '/amenities', label: 'Book Clubhouse / Pool', icon: CalendarDays, tone: 'bg-purple-50 text-purple-600 dark:bg-purple-500/15 dark:text-purple-300' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                className="flex items-center justify-between p-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors text-sm font-medium group"
              >
                <span className="flex items-center gap-3">
                  <span className={`p-2 rounded-lg ${item.tone}`}>
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="text-slate-800 dark:text-slate-100">{item.label}</span>
                </span>
                <ArrowUpRight className="w-4 h-4 text-slate-300 group-hover:text-emerald-600 transition-colors" />
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
