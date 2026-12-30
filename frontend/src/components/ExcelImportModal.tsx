import { useRef, useState } from 'react';
import {
  FileSpreadsheet,
  Upload,
  Download,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  ArrowRight,
  RotateCcw,
} from 'lucide-react';
import { api, downloadAuthorizedFile, getApiError } from '../api/client';
import { useToast } from '../context/ToastContext';
import { Modal } from './Modal';

type ImportTarget = 'all' | 'towers' | 'units' | 'residents' | 'vehicles';
type DuplicateMode = 'skip' | 'update';

interface EntityStats {
  sheet: string;
  totalRows: number;
  created: number;
  updated: number;
  skipped: number;
  failed: number;
  preview: Record<string, string | number | boolean | null>[];
}

interface ImportResult {
  dryRun: boolean;
  duplicateMode: DuplicateMode;
  target: ImportTarget;
  fileName: string;
  sheetsProcessed: string[];
  summary: {
    totalRows: number;
    created: number;
    updated: number;
    skipped: number;
    failed: number;
  };
  entities: {
    towers: EntityStats;
    units: EntityStats;
    residents: EntityStats;
    vehicles: EntityStats;
  };
  errors: { sheet: string; row: number; message: string }[];
}

interface Props {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
}

export function ExcelImportModal({ open, onClose, onImported }: Props) {
  const { notify } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [target, setTarget] = useState<ImportTarget>('all');
  const [duplicateMode, setDuplicateMode] = useState<DuplicateMode>('skip');
  const [dragging, setDragging] = useState(false);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [loadingCommit, setLoadingCommit] = useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [downloadingExport, setDownloadingExport] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);

  const resetState = () => {
    setFile(null);
    setResult(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClose = () => {
    resetState();
    onClose();
  };

  const pickFile = (selected: File | null) => {
    if (!selected) return;
    const lower = selected.name.toLowerCase();
    if (lower.endsWith('.xls')) {
      notify('Legacy .xls format is not supported. Please save as .xlsx or .csv.', 'error');
      return;
    }
    if (!lower.endsWith('.xlsx') && !lower.endsWith('.csv')) {
      notify('Please select an Excel (.xlsx) or CSV (.csv) file.', 'error');
      return;
    }
    setFile(selected);
    setResult(null);
    if (lower.endsWith('.csv') && target === 'all') {
      setTarget('units');
    }
  };

  const handleDownloadTemplate = async () => {
    setDownloadingTemplate(true);
    try {
      await downloadAuthorizedFile(
        '/api/v1/society-import/template',
        'SocietyMitra_Directory_Template.xlsx'
      );
      notify('Template downloaded! Fill your sheets and upload it here.');
    } catch {
      notify('Failed to download template.', 'error');
    } finally {
      setDownloadingTemplate(false);
    }
  };

  const handleExportCurrent = async () => {
    setDownloadingExport(true);
    try {
      const stamp = new Date().toISOString().slice(0, 10);
      await downloadAuthorizedFile(
        '/api/v1/society-import/export',
        `SocietyMitra_Directory_${stamp}.xlsx`
      );
      notify('Current society directory exported to Excel.');
    } catch {
      notify('Failed to export current directory.', 'error');
    } finally {
      setDownloadingExport(false);
    }
  };

  const runImport = async (dryRun: boolean) => {
    if (!file) {
      notify('Please choose an Excel (.xlsx) or CSV (.csv) file first.', 'error');
      return;
    }
    if (dryRun) setLoadingPreview(true);
    else setLoadingCommit(true);

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('target', target);
      formData.append('duplicateMode', duplicateMode);
      formData.append('dryRun', String(dryRun));

      const res = await api.post<ImportResult>('/society-import/excel', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setResult(res.data);
      if (dryRun) {
        notify(
          `Preview ready: ${res.data.summary.created} new, ${res.data.summary.updated} updates, ${res.data.summary.failed} errors.`
        );
      } else {
        notify(
          `Import complete: ${res.data.summary.created} added, ${res.data.summary.updated} updated!`
        );
        onImported();
      }
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setLoadingPreview(false);
      setLoadingCommit(false);
    }
  };

  const downloadErrorsCsv = () => {
    if (!result || result.errors.length === 0) return;
    const lines = [
      'Sheet,Row,Error',
      ...result.errors.map(
        (e) => `"${e.sheet.replace(/"/g, '""')}",${e.row},"${e.message.replace(/"/g, '""')}"`
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `import-errors-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeEntities = result
    ? Object.values(result.entities).filter((e) => e.totalRows > 0)
    : [];
  const actionableCount = result ? result.summary.created + result.summary.updated : 0;

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Import Society Data via Excel"
      subtitle="Bulk upload Towers, Units, Residents & Vehicles from a multi-sheet .xlsx workbook or .csv file"
      maxWidth="max-w-3xl"
    >
      <div className="space-y-5">
        {/* Step 1: Download Template / Export Current */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                Need the exact Excel format?
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Includes sheets for Towers, Units, Residents, Vehicles & Instructions.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleDownloadTemplate}
              disabled={downloadingTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              {downloadingTemplate ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              Sample Template
            </button>
            <button
              type="button"
              onClick={handleExportCurrent}
              disabled={downloadingExport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              {downloadingExport ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              Export Existing
            </button>
          </div>
        </div>

        {/* Upload Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            pickFile(e.dataTransfer.files?.[0] || null);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`cursor-pointer rounded-2xl border-2 border-dashed p-6 text-center transition-colors ${
            dragging
              ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30'
              : file
              ? 'border-emerald-400 bg-emerald-50/30 dark:bg-emerald-950/20'
              : 'border-slate-300 dark:border-slate-700 hover:border-emerald-500 hover:bg-slate-50 dark:hover:bg-slate-800/40'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.csv"
            className="hidden"
            onChange={(e) => pickFile(e.target.files?.[0] || null)}
          />
          {file ? (
            <div className="flex flex-col items-center gap-1.5">
              <FileSpreadsheet className="w-8 h-8 text-emerald-600 dark:text-emerald-400" />
              <p className="text-sm font-bold text-slate-900 dark:text-white">{file.name}</p>
              <p className="text-xs text-slate-500">
                {(file.size / 1024).toFixed(1)} KB • Click to replace file
              </p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1.5">
              <Upload className="w-8 h-8 text-slate-400" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Click to choose an Excel file or drag & drop here
              </p>
              <p className="text-xs text-slate-500">Supports .xlsx (multi-sheet) and .csv • Max 10 MB</p>
            </div>
          )}
        </div>

        {/* Options */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
              Import Target
            </label>
            <select
              value={target}
              onChange={(e) => {
                setTarget(e.target.value as ImportTarget);
                setResult(null);
              }}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="all">Auto-detect All Sheets (.xlsx)</option>
              <option value="towers">Towers Only</option>
              <option value="units">Units / Flats Only</option>
              <option value="residents">Residents Only</option>
              <option value="vehicles">Vehicles Only</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
              If Duplicate Found
            </label>
            <select
              value={duplicateMode}
              onChange={(e) => {
                setDuplicateMode(e.target.value as DuplicateMode);
                setResult(null);
              }}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="skip">Skip existing records (Safe)</option>
              <option value="update">Update existing records (Upsert)</option>
            </select>
          </div>
        </div>

        {/* Results / Preview */}
        {result && (
          <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div
              className={`rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                result.dryRun
                  ? 'bg-blue-50 text-blue-800 border border-blue-200 dark:bg-blue-950/40 dark:text-blue-200 dark:border-blue-800'
                  : 'bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-800'
              }`}
            >
              <span className="inline-flex items-center gap-2 font-semibold">
                {result.dryRun ? (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                )}
                {result.dryRun
                  ? 'Dry-Run Preview — no database changes saved yet.'
                  : 'Import Finished & Logged to Audit Logs.'}
              </span>
              <span className="font-mono text-[11px]">
                Sheets: {result.sheetsProcessed.join(', ')}
              </span>
            </div>

            {/* Summary KPIs */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {[
                { label: 'Total Rows', value: result.summary.totalRows, cls: 'text-slate-900 dark:text-white' },
                { label: result.dryRun ? 'To Create' : 'Created', value: result.summary.created, cls: 'text-emerald-600 dark:text-emerald-400' },
                { label: result.dryRun ? 'To Update' : 'Updated', value: result.summary.updated, cls: 'text-blue-600 dark:text-blue-400' },
                { label: 'Skipped', value: result.summary.skipped, cls: 'text-amber-600 dark:text-amber-400' },
                { label: 'Errors', value: result.summary.failed, cls: 'text-rose-600 dark:text-rose-400' },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-2.5 text-center"
                >
                  <p className={`text-lg font-extrabold tabular-nums ${stat.cls}`}>{stat.value}</p>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    {stat.label}
                  </p>
                </div>
              ))}
            </div>

            {/* Per-Sheet Breakdown & Sample Preview */}
            {activeEntities.length > 0 && (
              <div className="space-y-3">
                {activeEntities.map((ent) => {
                  const sampleCols = ent.preview[0] ? Object.keys(ent.preview[0]) : [];
                  return (
                    <div
                      key={ent.sheet}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
                    >
                      <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-800/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-slate-900 dark:text-white">{ent.sheet}</span>
                        <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                          {ent.totalRows} rows •{' '}
                          <span className="text-emerald-600 font-semibold">+{ent.created}</span> •{' '}
                          <span className="text-blue-600 font-semibold">~{ent.updated}</span> •{' '}
                          <span className="text-amber-600">{ent.skipped} skipped</span>
                          {ent.failed > 0 && (
                            <>
                              {' '}• <span className="text-rose-600 font-semibold">{ent.failed} err</span>
                            </>
                          )}
                        </span>
                      </div>
                      {ent.preview.length > 0 && (
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs text-left">
                            <thead className="bg-slate-100/70 dark:bg-slate-900 text-[10px] uppercase text-slate-500">
                              <tr>
                                {sampleCols.map((c) => (
                                  <th key={c} className="px-3 py-1.5 whitespace-nowrap">
                                    {c}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                              {ent.preview.map((row, idx) => (
                                <tr key={idx}>
                                  {sampleCols.map((c) => (
                                    <td key={c} className="px-3 py-1.5 whitespace-nowrap text-slate-700 dark:text-slate-300">
                                      {row[c] === null || row[c] === '' ? '—' : String(row[c])}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Errors List */}
            {result.errors.length > 0 && (
              <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/60 dark:bg-rose-950/30 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-rose-800 dark:text-rose-300">
                    Validation Errors ({result.errors.length})
                  </p>
                  <button
                    type="button"
                    onClick={downloadErrorsCsv}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 dark:text-rose-300 underline"
                  >
                    <Download className="w-3 h-3" /> Download CSV
                  </button>
                </div>
                <div className="max-h-40 overflow-y-auto space-y-1 text-xs text-rose-700 dark:text-rose-300">
                  {result.errors.slice(0, 100).map((err, i) => (
                    <div key={i} className="flex gap-2">
                      <span className="font-mono font-bold shrink-0">
                        [{err.sheet} R{err.row}]
                      </span>
                      <span>{err.message}</span>
                    </div>
                  ))}
                  {result.errors.length > 100 && (
                    <p className="text-[11px] italic">
                      Showing first 100 errors. Download CSV to view all {result.errors.length}.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={resetState}
            disabled={!file && !result}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {result && !result.dryRun ? 'Done' : 'Cancel'}
            </button>

            {(!result || result.dryRun) && (
              <button
                type="button"
                disabled={!file || loadingPreview || loadingCommit}
                onClick={() => runImport(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600 text-white text-xs font-semibold disabled:opacity-50"
              >
                {loadingPreview ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                )}
                {result?.dryRun ? 'Re-Preview' : 'Validate & Preview'}
              </button>
            )}

            {result?.dryRun && (
              <button
                type="button"
                disabled={actionableCount === 0 || loadingCommit}
                onClick={() => runImport(false)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                {loadingCommit ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ArrowRight className="w-3.5 h-3.5" />
                )}
                Import {actionableCount} Row{actionableCount === 1 ? '' : 's'}
              </button>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
