import { useEffect, useMemo, useState } from 'react';
import { ShieldCheck, Search, Download, Lock } from 'lucide-react';
import { api, formatDateTime, getApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { escapeCsvField } from '../../utils/kycCsv';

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

const PAGE_SIZE = 20;

export function AuditLogsPage() {
  const { user, logout } = useAuth();
  const { notify } = useToast();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [search, setSearch] = useState('');
  const [entityFilter, setEntityFilter] = useState('all');
  const [page, setPage] = useState(1);

  useEffect(() => {
    api
      .get<{ logs: AuditLog[] }>('/audit-logs')
      .then(({ data }) => setLogs(Array.isArray(data.logs) ? data.logs : []))
      .catch((err) => notify(getApiError(err), 'error'));
  }, []);

  const entityTypes = useMemo(
    () => Array.from(new Set(logs.map((l) => l.entityType).filter(Boolean))).sort(),
    [logs]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (entityFilter !== 'all' && l.entityType !== entityFilter) return false;
      if (!q) return true;
      return (
        l.summary.toLowerCase().includes(q) ||
        l.actorName.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        l.entityType.toLowerCase().includes(q)
      );
    });
  }, [logs, search, entityFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const handleExportCsv = () => {
    const header = ['Timestamp', 'Action', 'Actor', 'Role', 'Entity', 'Summary'];
    const lines = [
      header.map(escapeCsvField).join(','),
      ...filtered.map((l) =>
        [l.createdAt, l.action, l.actorName, l.actorRole, l.entityType, l.summary]
          .map(escapeCsvField)
          .join(',')
      ),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'societymitra-audit-logs.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notify('Exported audit logs CSV.');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            Security & Compliance
          </p>
          <h1 className="font-display text-2xl font-bold text-[#0f2747] dark:text-white flex items-center gap-2 mt-0.5">
            <ShieldCheck className="w-6 h-6 text-emerald-600" />
            Audit Logs & Active Session
          </h1>
          <p className="text-sm text-slate-500">
            Track critical document, meeting, billing, backup, and SaaS subscription events. Sensitive fields are automatically redacted.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0f2747] hover:bg-[#163661] text-white text-xs font-semibold"
        >
          <Download className="w-4 h-4" /> Export CSV
        </button>
      </div>

      {/* Active Session Summary */}
      <section className="saas-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 text-xs">
          <div className="p-2 rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
            <Lock className="w-4 h-4" />
          </div>
          <div>
            <p className="font-semibold text-slate-900 dark:text-white">
              Active Session: {user?.email || 'Authenticated User'}
            </p>
            <p className="text-slate-500">
              Role: <span className="capitalize">{(user?.role || '').replace('_', ' ')}</span> · Protected token session (not displayed)
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => logout()}
          className="px-3.5 py-1.5 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40"
        >
          Sign Out Session
        </button>
      </section>

      {/* Search & Filter */}
      <section className="saas-card p-4 flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Filter by action, user, entity, or summary..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
          />
        </div>
        <select
          aria-label="Filter by entity type"
          value={entityFilter}
          onChange={(e) => {
            setEntityFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
        >
          <option value="all">All Entities</option>
          {entityTypes.map((et) => (
            <option key={et} value={et}>
              {et}
            </option>
          ))}
        </select>
      </section>

      <section className="saas-card overflow-hidden">
        <div className="overflow-x-auto max-h-[520px]">
          <table className="w-full text-xs text-left">
            <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="px-4 py-3 whitespace-nowrap">Timestamp</th>
                <th className="px-4 py-3 whitespace-nowrap">Action</th>
                <th className="px-4 py-3 whitespace-nowrap">Actor</th>
                <th className="px-4 py-3 whitespace-nowrap">Entity</th>
                <th className="px-4 py-3">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {paged.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                    No audit entries match your filters.
                  </td>
                </tr>
              ) : (
                paged.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 whitespace-nowrap tabular-nums text-slate-500">
                      {formatDateTime(l.createdAt)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap font-mono font-semibold text-[#0f2747] dark:text-emerald-400">
                      {l.action}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="font-semibold text-slate-900 dark:text-white">{l.actorName}</span>{' '}
                      <span className="text-slate-400 capitalize">({l.actorRole.replace('_', ' ')})</span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-500">{l.entityType}</td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{l.summary}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
            <span className="tabular-nums">
              Page {page} of {totalPages} ({filtered.length} entries)
            </span>
            <div className="flex items-center gap-2">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40"
              >
                Prev
              </button>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
