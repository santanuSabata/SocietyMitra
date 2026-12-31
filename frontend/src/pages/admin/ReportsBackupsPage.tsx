import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  FileBarChart2,
  FileSpreadsheet,
  FileText,
  FileDown,
  Calendar,
  RefreshCw,
  Search,
} from 'lucide-react';
import { api, getApiError } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import {
  reportToCsv,
  reportToExcelXml,
  reportToPrintableHtml,
  type BuiltReport,
} from '../../utils/platformSuite';

const DATE_PRESETS = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'this_week', label: 'This Week' },
  { key: 'this_month', label: 'This Month' },
  { key: 'last_month', label: 'Last Month' },
  { key: 'this_year', label: 'This Year' },
  { key: 'custom', label: 'Custom Range' },
];

function triggerBlobDownload(content: string, mime: string, filename: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function ReportsBackupsPage() {
  const { reportKey } = useParams<{ reportKey?: string }>();
  const activeKey = reportKey || 'maintenance_collection';
  const { notify } = useToast();

  const [preset, setPreset] = useState('this_month');
  const [fromDate, setFromDate] = useState(
    new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0]
  );
  const [toDate, setToDate] = useState(new Date().toISOString().split('T')[0]);
  const [preview, setPreview] = useState<BuiltReport | null>(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 25;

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
      const { data } = await api.get<BuiltReport>(`/reports/suite/${activeKey}?${buildQuery()}`);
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

  const filteredRows = useMemo(() => {
    if (!preview || !Array.isArray(preview.rows)) return [];
    const q = search.trim().toLowerCase();
    if (!q) return preview.rows;
    return preview.rows.filter((row) =>
      row.some((cell) => String(cell ?? '').toLowerCase().includes(q))
    );
  }, [preview, search]);

  const numericColumnIndex = useMemo(() => {
    if (!preview || preview.headers.length === 0) return -1;
    return preview.headers.findIndex((h) => /amount|billed|collected|income|balance/i.test(h));
  }, [preview]);

  const chartBars = useMemo(() => {
    if (numericColumnIndex < 0 || filteredRows.length === 0) return [];
    const sliced = filteredRows.slice(0, 8).map((r) => ({
      label: String(r[0] || r[1] || 'Item').slice(0, 12),
      value: Math.max(0, Number(r[numericColumnIndex]) || 0),
    }));
    const maxVal = Math.max(1, ...sliced.map((s) => s.value));
    return sliced.map((s) => ({ ...s, pct: Math.round((s.value / maxVal) * 100) }));
  }, [filteredRows, numericColumnIndex]);

  const handleExport = (format: 'pdf' | 'xlsx' | 'csv') => {
    if (!preview) return;
    setDownloading(format);
    try {
      const exportReport: BuiltReport = { ...preview, rows: filteredRows };
      const baseName = `${activeKey}-${preset}`;
      if (format === 'csv') {
        triggerBlobDownload(reportToCsv(exportReport), 'text/csv;charset=utf-8;', `${baseName}.csv`);
        notify('Downloaded CSV report.');
      } else if (format === 'xlsx') {
        triggerBlobDownload(
          reportToExcelXml(exportReport),
          'application/vnd.ms-excel;charset=utf-8;',
          `${baseName}.xls`
        );
        notify('Downloaded Excel report.');
      } else {
        const html = reportToPrintableHtml(exportReport);
        const iframe = document.createElement('iframe');
        iframe.style.position = 'fixed';
        iframe.style.right = '0';
        iframe.style.bottom = '0';
        iframe.style.width = '0';
        iframe.style.height = '0';
        iframe.style.border = '0';
        document.body.appendChild(iframe);
        const doc = iframe.contentWindow?.document;
        if (doc) {
          doc.open();
          doc.write(html);
          doc.close();
          setTimeout(() => {
            try {
              iframe.contentWindow?.focus();
              iframe.contentWindow?.print();
            } finally {
              setTimeout(() => iframe.remove(), 1000);
            }
          }, 150);
          notify('Opened print dialog — choose "Save as PDF".');
        } else {
          triggerBlobDownload(html, 'text/html;charset=utf-8;', `${baseName}-printable.html`);
          notify('Downloaded printable PDF-ready report.');
        }
      }
    } catch {
      notify(`Failed to export ${format.toUpperCase()} report`, 'error');
    } finally {
      setDownloading(null);
    }
  };

  const totalRows = filteredRows.length;
  const totalPages = Math.max(1, Math.ceil(totalRows / PAGE_SIZE));
  const sliceStart = (page - 1) * PAGE_SIZE;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            Reports & Analytics
          </p>
          <h1 className="font-display text-2xl font-bold text-[#0f2747] dark:text-white flex items-center gap-2 mt-0.5">
            <FileBarChart2 className="w-6 h-6 text-emerald-600" />
            {preview?.title || 'Society Report'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Choose any of the 10 reports in the left sidebar, filter by date range, and export PDF, Excel, or CSV.
          </p>
        </div>
        <button
          onClick={loadPreview}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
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
                className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                  preset === p.key
                    ? 'bg-[#0f2747] text-white dark:bg-emerald-600'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 w-full sm:w-auto">
            <button
              disabled={downloading !== null || !preview}
              onClick={() => handleExport('pdf')}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-60 whitespace-nowrap"
            >
              <FileText className="w-4 h-4" />
              {downloading === 'pdf' ? 'Preparing...' : 'PDF'}
            </button>
            <button
              disabled={downloading !== null || !preview}
              onClick={() => handleExport('xlsx')}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-60 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4" />
              {downloading === 'xlsx' ? 'Preparing...' : 'Excel (.xls)'}
            </button>
            <button
              disabled={downloading !== null || !preview}
              onClick={() => handleExport('csv')}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0f2747] hover:bg-[#163661] text-white text-xs font-bold disabled:opacity-60 whitespace-nowrap"
            >
              <FileDown className="w-4 h-4" />
              {downloading === 'csv' ? 'Preparing...' : 'CSV'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="relative flex-1 min-w-[200px] sm:max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search inside report rows..."
              className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
          </div>

          {preset === 'custom' && (
            <div className="flex flex-wrap items-center gap-3">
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
        </div>
      </section>

      {/* Summary Bar Chart */}
      {chartBars.length > 0 && (
        <section className="saas-card p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#0f2747] dark:text-white">
            Visual Breakdown (Top {chartBars.length} entries)
          </h2>
          <div className="grid gap-2.5">
            {chartBars.map((b, i) => (
              <div key={`${b.label}-${i}`} className="grid grid-cols-[90px_1fr_90px] items-center gap-3 text-xs">
                <span className="text-slate-600 dark:text-slate-300 truncate">{b.label}</span>
                <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500 transition-all"
                    style={{ width: `${Math.max(4, b.pct)}%` }}
                  />
                </div>
                <span className="text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                  ₹{b.value.toLocaleString('en-IN')}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Live Preview Table */}
      <section className="saas-card overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          {preview && (
            <p className="text-xs text-slate-500 tabular-nums">
              {preview.dateRangeLabel} ({preview.from} to {preview.to}) · <strong>{totalRows}</strong> rows
            </p>
          )}
          {preview && Array.isArray(preview.summary) && (
            <div className="flex flex-wrap gap-3 text-xs text-slate-700 dark:text-slate-200">
              {preview.summary.map((s) => (
                <div key={s.label}>
                  <span className="text-slate-500">{s.label}: </span>
                  <strong className="tabular-nums text-[#0f2747] dark:text-emerald-400">{s.value}</strong>
                </div>
              ))}
            </div>
          )}
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500 animate-pulse">
            Generating live report...
          </div>
        ) : !preview || totalRows === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No records found for <strong>{preview?.dateRangeLabel || 'this range'}</strong>. Try <strong>This Year</strong> or a custom range.
          </div>
        ) : (
          <>
            <div className="overflow-x-auto max-h-[520px]">
              <table className="w-full text-xs sm:text-sm text-left">
                <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    {preview.headers.map((h) => (
                      <th key={h} className="px-4 py-3 whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredRows.slice(sliceStart, sliceStart + PAGE_SIZE).map((row, rIdx) => (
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
              <span className="tabular-nums">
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
                <span className="font-semibold tabular-nums">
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
