import { useEffect, useMemo, useState } from 'react';
import { ShieldCheck, Search } from 'lucide-react';
import { api, formatDateTime, getApiError } from '../../api/client';
import { useToast } from '../../context/ToastContext';

interface AuditLog {
  id: number;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: number | null;
  summary: string;
  ipAddress: string | null;
  createdAt: string;
}

export function AuditLogsPage() {
  const { notify } = useToast();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [search, setSearch] = useState('');

  useEffect(() => {
    api
      .get<{ logs: AuditLog[] }>('/audit-logs')
      .then(({ data }) => setLogs(data.logs))
      .catch((err) => notify(getApiError(err), 'error'));
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (l) =>
        l.summary.toLowerCase().includes(q) ||
        l.actorName.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        l.entityType.toLowerCase().includes(q)
    );
  }, [logs, search]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-indigo-600" />
            System Audit Logs
          </h1>
          <p className="text-sm text-slate-500">
            Immutable record of critical security, accounting, document & SaaS actions.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by action, user, entity..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          />
        </div>
      </div>

      <section className="saas-card divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
        {filtered.map((l) => (
          <div key={l.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                  {l.action}
                </span>
                <span className="font-semibold text-slate-900 dark:text-white">{l.actorName}</span>
                <span className="text-slate-400 capitalize">({l.actorRole.replace('_', ' ')})</span>
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-300 mt-1">{l.summary}</p>
            </div>
            <div className="text-slate-500 sm:text-right shrink-0">
              <p>{formatDateTime(l.createdAt)}</p>
              <p className="font-mono text-[10px]">{l.ipAddress || 'local'}</p>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
