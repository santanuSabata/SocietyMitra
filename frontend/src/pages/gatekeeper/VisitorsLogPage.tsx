import { useEffect, useState } from 'react';
import { api, formatDateTime, getApiError } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { StatusBadge } from '../../components/StatusBadge';

interface VisitorLog {
  id: number;
  flatNumber: string;
  visitorName: string;
  visitorPhone: string;
  purpose: string;
  vehiclePlate: string | null;
  photoUrl: string | null;
  parkingSlotCode: string | null;
  guardName: string;
  entryTime: string;
  exitTime: string | null;
  status: string;
  denialReason: string | null;
}

export function VisitorsLogPage() {
  const { notify } = useToast();
  const [logs, setLogs] = useState<VisitorLog[]>([]);
  const [filter, setFilter] = useState('');

  const load = async (status?: string) => {
    try {
      const { data } = await api.get<{ logs?: VisitorLog[]; visitors?: VisitorLog[] }>(
        `/gate/visitors${status ? `?status=${status}` : ''}`
      );
      setLogs(Array.isArray(data?.logs) ? data.logs : Array.isArray(data?.visitors) ? data.visitors : []);
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  useEffect(() => {
    load(filter);
  }, [filter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Visitor & Gate Logs</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Complete entry/exit trail including denied entries and parking slot assignments.
          </p>
        </div>
        <div className="flex gap-2">
          {['', 'inside', 'exited', 'denied'].map((st) => (
            <button
              key={st || 'all'}
              onClick={() => setFilter(st)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold capitalize ${
                filter === st
                  ? 'bg-emerald-600 text-white'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700'
              }`}
            >
              {st || 'All'}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
        {/* Mobile Card View */}
        <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {logs.map((l) => (
            <div key={l.id} className="p-4 space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  {l.photoUrl && (
                    <img
                      src={l.photoUrl}
                      alt={l.visitorName}
                      className="w-10 h-10 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-slate-900 dark:text-white truncate">{l.visitorName}</p>
                    <p className="text-xs text-slate-500 capitalize">
                      Flat <strong>{l.flatNumber}</strong> • {l.purpose} • {l.visitorPhone}
                    </p>
                  </div>
                </div>
                <StatusBadge status={l.status} />
              </div>
              <p className="text-[11px] text-slate-500">
                In: {formatDateTime(l.entryTime)} {l.exitTime ? `• Out: ${formatDateTime(l.exitTime)}` : ''}
                {l.parkingSlotCode ? ` • Slot ${l.parkingSlotCode}` : ''}
              </p>
              {l.denialReason && (
                <p className="text-xs text-rose-600">Reason: {l.denialReason}</p>
              )}
            </div>
          ))}
        </div>

        {/* Desktop Table View */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Visitor</th>
                <th className="px-4 py-3">Flat</th>
                <th className="px-4 py-3">Purpose</th>
                <th className="px-4 py-3">Vehicle / Slot</th>
                <th className="px-4 py-3">Entry</th>
                <th className="px-4 py-3">Exit</th>
                <th className="px-4 py-3">Guard</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      {l.photoUrl && (
                        <img
                          src={l.photoUrl}
                          alt={l.visitorName}
                          className="w-9 h-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                        />
                      )}
                      <div>
                        <p className="font-semibold">{l.visitorName}</p>
                        <p className="text-xs text-slate-500">{l.visitorPhone}</p>
                        {l.denialReason && (
                          <p className="text-xs text-rose-600 mt-0.5">Reason: {l.denialReason}</p>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 font-bold">{l.flatNumber}</td>
                  <td className="px-4 py-3 capitalize">{l.purpose}</td>
                  <td className="px-4 py-3 font-mono text-xs">
                    {l.vehiclePlate || '—'} {l.parkingSlotCode ? `(${l.parkingSlotCode})` : ''}
                  </td>
                  <td className="px-4 py-3 text-xs">{formatDateTime(l.entryTime)}</td>
                  <td className="px-4 py-3 text-xs">{formatDateTime(l.exitTime)}</td>
                  <td className="px-4 py-3 text-xs text-slate-500">{l.guardName}</td>
                  <td className="px-4 py-3"><StatusBadge status={l.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
