import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  FileBarChart2,
  FileSpreadsheet,
  FileText,
  FileDown,
  Calendar,
  RefreshCw,
} from 'lucide-react';
import { api, downloadAuthorizedFile, getApiError } from '../../api/client';
import { useToast } from '../../context/ToastContext';

interface ReportPreview {
  key: string;
  title: string;
  dateRangeLabel: string;
  from: string;
  to: string;
  headers: string[];
  rows: (string | number)[][];
  summary: { label: string; value: string }[];
}

const DATE_PRESETS = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'this_week', label: 'This Week' },
  { key: 'this_month', label: 'This Month' },
  { key: 'last_month', label: 'Last Month' },
  { key: 'this_year', label: 'This Year' },
  { key: 'custom', label: 'Custom Range' },
];

export function ReportsBackupsPage() {
  const { reportKey } = useParams<{ reportKey?: string }>();
  const activeKey = reportKey || 'maintenance_collection';
  const { notify } = useToast();

  const [preset, setPreset] = useState('this_month');
  const [fromDate, setFromDate] = useState(
    new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0]
  );
  const [toDate, setToDate] = useState(new Date().toISOString().split('T')[0]);
  const [preview, setPreview] = useState<ReportPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 50;

  const buildQuery = () => {
    const params = new URLSearchParams({ preset });
    if (preset === 'custom') {
      params.set('from', fromDate);
      params.set('to', toDate);
    }
    return params.toString();
  };

  const loadPreview = async () => {
    setLoading(true);
    setPage(1);
    try {
      const { data } = await api.get<ReportPreview>(`/reports/suite/${activeKey}?${buildQuery()}`);
      setPreview(data);
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPreview();
  }, [activeKey, preset, fromDate, toDate]);

  const handleExport = async (format: 'pdf' | 'xlsx' | 'csv') => {
    setDownloading(format);
    try {
      const filename = `${activeKey}-${preset}.${format}`;
      await downloadAuthorizedFile(
        `/api/v1/reports/suite/${activeKey}/export/${format}?${buildQuery()}`,
        filename
      );
      notify(`Downloaded ${format.toUpperCase()} report!`);
    } catch {
      notify(`Failed to export ${format.toUpperCase()} report`, 'error');
    } finally {
      setDownloading(null);
    }
  };

  const totalRows = preview?.rows.length || 0;
  const totalPages = Math.max(1, Math.ceil(totalRows / PAGE_SIZE));
  const sliceStart = (page - 1) * PAGE_SIZE;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
            Reports & Analytics
          </p>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2 mt-0.5">
            <FileBarChart2 className="w-6 h-6 text-emerald-600" />
            {preview?.title || 'Society Report'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Select any report from the left <strong>Reports</strong> submenu, apply date filters, and export PDF, Excel or CSV.
          </p>
        </div>
        <button
          onClick={loadPreview}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <RefreshCw className="w-4 h-4" /> Refresh
        </button>
      </div>

      {/* Date Filter Bar + Export Buttons */}
      <section className="saas-card p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            <Calendar className="w-4 h-4 text-emerald-600 shrink-0 mr-1" />
            {DATE_PRESETS.map((p) => (
              <button
                key={p.key}
                onClick={() => setPreset(p.key)}
                className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                  preset === p.key
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 w-full sm:w-auto">
            <button
              disabled={downloading !== null}
              onClick={() => handleExport('pdf')}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-60"
            >
              <FileText className="w-4 h-4" />
              {downloading === 'pdf' ? 'Building...' : 'PDF'}
            </button>
            <button
              disabled={downloading !== null}
              onClick={() => handleExport('xlsx')}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-60"
            >
              <FileSpreadsheet className="w-4 h-4" />
              {downloading === 'xlsx' ? 'Building...' : 'Excel (.xlsx)'}
            </button>
            <button
              disabled={downloading !== null}
              onClick={() => handleExport('csv')}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 text-white text-xs font-bold disabled:opacity-60"
            >
              <FileDown className="w-4 h-4" />
              {downloading === 'csv' ? 'Building...' : 'CSV'}
            </button>
          </div>
        </div>

        {preset === 'custom' && (
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <label className="text-xs font-semibold flex items-center gap-2">
              From:
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              />
            </label>
            <label className="text-xs font-semibold flex items-center gap-2">
              To:
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              />
            </label>
          </div>
        )}
      </section>

      {/* Live Preview Table */}
      <section className="saas-card overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          {preview && (
            <p className="text-xs text-slate-500">
              {preview.dateRangeLabel} ({preview.from} to {preview.to}) • <strong>{preview.rows.length}</strong> rows
            </p>
          )}
          {preview && (
            <div className="flex flex-wrap gap-2">
              {preview.summary.map((s) => (
                <div
                  key={s.label}
                  className="px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 text-xs"
                >
                  <span className="opacity-75">{s.label}: </span>
                  <strong className="tabular-nums">{s.value}</strong>
                </div>
              ))}
            </div>
          )}
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500 animate-pulse">
            Generating live report...
          </div>
        ) : !preview || preview.rows.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No records found for <strong>{preview?.dateRangeLabel}</strong>. Try <strong>This Year</strong> or a custom range.
          </div>
        ) : (
          <>
            <div className="overflow-x-auto max-h-[520px]">
              <table className="w-full text-xs sm:text-sm text-left">
                <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 text-[11px] uppercase text-slate-500">
                  <tr>
                    {preview.headers.map((h) => (
                      <th key={h} className="px-4 py-3 whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {preview.rows.slice(sliceStart, sliceStart + PAGE_SIZE).map((row, rIdx) => (
                    <tr key={rIdx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      {row.map((val, cIdx) => (
                        <td key={cIdx} className="px-4 py-2.5 whitespace-nowrap tabular-nums">
                          {val === null || val === undefined || val === '' ? '—' : String(val)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
              <span>
                Showing {sliceStart + 1}–{Math.min(sliceStart + PAGE_SIZE, totalRows)} of {totalRows}
              </span>
              <div className="flex items-center gap-2">
                <button
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40"
                >
                  Prev
                </button>
                <span className="font-semibold">
                  Page {page} / {totalPages}
                </span>
                <button
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
