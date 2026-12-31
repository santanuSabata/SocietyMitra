import { useEffect, useRef, useState } from 'react';
import {
  Wrench,
  Plus,
  Trash2,
  Calendar,
  CheckCircle2,
  AlertTriangle,
  Upload,
  Download,
  FileSpreadsheet,
  FileJson,
  AlertCircle,
} from 'lucide-react';
import { getApiError } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import {
  createExtRecord,
  deleteExtRecord,
  listExtRecords,
  updateExtRecord,
} from '../../firebase/enterpriseStore';
import {
  buildFacilitySampleCsv,
  exportFacilityAssetsToCsv,
  parseFacilityImportCsv,
  parseFacilityImportJson,
  type FacilityAssetImportRow,
  type FacilityAssetStatus,
  type FacilityAssetType,
} from '../../utils/facilityCsv';

interface FacilityAsset {
  id: number;
  assetName: string;
  assetType: FacilityAssetType;
  location: string;
  vendorName: string;
  amcExpiry: string;
  nextServiceDate: string;
  status: FacilityAssetStatus;
}

const ASSET_LABELS: Record<FacilityAssetType, string> = {
  lift: 'Elevator / Lift',
  dg_set: 'DG Generator',
  pump: 'Water Pump',
  solar: 'Solar Rooftop',
  cctv: 'CCTV System',
  ev_charger: 'EV Charger',
  housekeeping: 'Housekeeping Zone',
  stp: 'STP Plant',
};

function triggerDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function FacilityAssetsPage() {
  const { notify } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [assets, setAssets] = useState<FacilityAsset[]>([]);
  const [assetName, setAssetName] = useState('');
  const [assetType, setAssetType] = useState<FacilityAssetType>('lift');
  const [location, setLocation] = useState('Tower A');
  const [vendorName, setVendorName] = useState('');
  const [amcExpiry, setAmcExpiry] = useState('2027-03-31');
  const [nextServiceDate, setNextServiceDate] = useState('2027-01-15');
  const [saving, setSaving] = useState(false);

  const [importing, setImporting] = useState(false);
  const [importSummary, setImportSummary] = useState<{
    imported: number;
    errors: string[];
  } | null>(null);

  const load = async () => {
    try {
      setAssets(await listExtRecords<FacilityAsset>('sm_ext_facility_asset'));
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assetName.trim()) return;
    setSaving(true);
    try {
      await createExtRecord('sm_ext_facility_asset', assetName.trim(), {
        assetName: assetName.trim(),
        assetType,
        location: location.trim() || 'Common Area',
        vendorName: vendorName.trim() || 'In-house Staff',
        amcExpiry,
        nextServiceDate,
        status: 'operational',
      });
      notify(`Added asset ${assetName.trim()}`, 'success');
      setAssetName('');
      setVendorName('');
      await load();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleStatus = async (item: FacilityAsset, status: FacilityAssetStatus) => {
    try {
      await updateExtRecord(item.id, { status });
      notify(`Updated ${item.assetName} status`);
      await load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleDelete = async (item: FacilityAsset) => {
    try {
      await deleteExtRecord(item.id);
      notify(`Removed ${item.assetName}`);
      await load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const normalizeForExport = (): FacilityAssetImportRow[] =>
    assets.map((a) => ({
      assetName: a.assetName || '',
      assetType: a.assetType || 'housekeeping',
      location: a.location || '',
      vendorName: a.vendorName || '',
      amcExpiry: a.amcExpiry || '',
      nextServiceDate: a.nextServiceDate || '',
      status: a.status || 'operational',
    }));

  const handleDownloadSample = () => {
    triggerDownload(
      buildFacilitySampleCsv(),
      'SocietyMitra-Facility-Assets-Template.csv',
      'text/csv;charset=utf-8'
    );
    notify('Sample facility assets CSV downloaded.');
  };

  const handleExportCsv = () => {
    if (assets.length === 0) {
      notify('No facility assets to export yet.', 'error');
      return;
    }
    const stamp = new Date().toISOString().split('T')[0];
    triggerDownload(
      exportFacilityAssetsToCsv(normalizeForExport()),
      `SocietyMitra-Facility-Assets-${stamp}.csv`,
      'text/csv;charset=utf-8'
    );
    notify(`Exported ${assets.length} asset(s) to CSV.`, 'success');
  };

  const handleExportJson = () => {
    if (assets.length === 0) {
      notify('No facility assets to export yet.', 'error');
      return;
    }
    const stamp = new Date().toISOString().split('T')[0];
    const payload = JSON.stringify(
      { exportedAt: new Date().toISOString(), count: assets.length, assets: normalizeForExport() },
      null,
      2
    );
    triggerDownload(
      payload,
      `SocietyMitra-Facility-Assets-${stamp}.json`,
      'application/json;charset=utf-8'
    );
    notify(`Exported ${assets.length} asset(s) to JSON.`, 'success');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImporting(true);
    setImportSummary(null);
    try {
      const text = await file.text();
      const isJson = file.name.toLowerCase().endsWith('.json') || text.trim().startsWith('{') || text.trim().startsWith('[');
      const parsed = isJson ? parseFacilityImportJson(text) : parseFacilityImportCsv(text);

      let imported = 0;
      const runtimeErrors = [...parsed.errors];
      for (const row of parsed.rows) {
        try {
          await createExtRecord('sm_ext_facility_asset', row.assetName, {
            ...row,
          });
          imported += 1;
        } catch (rowErr) {
          runtimeErrors.push(`${row.assetName}: ${getApiError(rowErr)}`);
        }
      }

      setImportSummary({ imported, errors: runtimeErrors });
      if (imported > 0) {
        notify(`Imported ${imported} facility asset(s)!`, 'success');
        await load();
      } else {
        notify('No valid assets were imported from the file.', 'error');
      }
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setImporting(false);
    }
  };

  const opCount = assets.filter((a) => a.status === 'operational').length;
  const dueCount = assets.filter((a) => a.status === 'maintenance_due').length;
  const repairCount = assets.filter((a) => a.status === 'under_repair').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Facility Assets & Housekeeping
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Track lifts, DG sets, pumps, solar, CCTV, housekeeping zones, AMC expiries, and bulk import/export CSV or JSON.
          </p>
        </div>

        {/* Import / Export Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.json,text/csv,application/json"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={handleDownloadSample}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Sample CSV
          </button>
          <button
            type="button"
            disabled={importing}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-60 whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            {importing ? 'Importing...' : 'Import CSV / JSON'}
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <FileJson className="w-3.5 h-3.5 text-indigo-600" />
            Export JSON
          </button>
        </div>
      </div>

      {/* Import Summary Banner */}
      {importSummary && (
        <div
          className={`rounded-2xl border p-4 text-xs space-y-1.5 ${
            importSummary.errors.length > 0 && importSummary.imported === 0
              ? 'bg-rose-50 border-rose-200 text-rose-900 dark:bg-rose-950/35 dark:border-rose-800 dark:text-rose-200'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-950/35 dark:border-emerald-800 dark:text-emerald-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <p className="font-bold flex items-center gap-1.5">
              {importSummary.imported > 0 ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600" />
              )}
              Imported {importSummary.imported} asset(s)
              {importSummary.errors.length > 0 ? ` · ${importSummary.errors.length} skipped` : ''}
            </p>
            <button
              type="button"
              onClick={() => setImportSummary(null)}
              className="text-[11px] font-semibold underline opacity-80"
            >
              Dismiss
            </button>
          </div>
          {importSummary.errors.length > 0 && (
            <ul className="list-disc pl-5 space-y-0.5 text-rose-800 dark:text-rose-200">
              {importSummary.errors.slice(0, 6).map((err, i) => (
                <li key={i}>{err}</li>
              ))}
              {importSummary.errors.length > 6 && (
                <li>...and {importSummary.errors.length - 6} more row error(s).</li>
              )}
            </ul>
          )}
        </div>
      )}

      {/* Summary Metrics */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Operational
          </p>
          <p className="text-2xl font-bold tabular-nums mt-1 text-slate-900 dark:text-white">{opCount}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-amber-600" /> Service Due
          </p>
          <p className="text-2xl font-bold tabular-nums mt-1 text-amber-600">{dueCount}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-rose-600" /> Under Repair
          </p>
          <p className="text-2xl font-bold tabular-nums mt-1 text-rose-600">{repairCount}</p>
        </div>
      </div>

      {/* Add Asset Form */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Plus className="w-4 h-4 text-emerald-600" />
          Add Asset or Housekeeping Zone
        </h2>
        <form onSubmit={handleAdd} className="grid sm:grid-cols-3 gap-2.5">
          <input
            required
            placeholder="Asset name (e.g., Tower A Lift #1)"
            value={assetName}
            onChange={(e) => setAssetName(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          />
          <select
            value={assetType}
            onChange={(e) => setAssetType(e.target.value as FacilityAssetType)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          >
            {Object.entries(ASSET_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <input
            placeholder="Location (e.g., Tower A Roof)"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          />
          <input
            placeholder="Assigned vendor / staff"
            value={vendorName}
            onChange={(e) => setVendorName(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          />
          <label className="text-[11px] text-slate-500 flex flex-col gap-0.5">
            AMC Expiry
            <input
              type="date"
              value={amcExpiry}
              onChange={(e) => setAmcExpiry(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
            />
          </label>
          <label className="text-[11px] text-slate-500 flex flex-col gap-0.5">
            Next Service
            <input
              type="date"
              value={nextServiceDate}
              onChange={(e) => setNextServiceDate(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
            />
          </label>
          <button
            type="submit"
            disabled={saving}
            className="sm:col-span-3 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Asset'}
          </button>
        </form>
      </section>

      {/* Asset List */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        {assets.length === 0 ? (
          <div className="py-10 text-center space-y-2 text-slate-500">
            <Wrench className="w-8 h-8 mx-auto opacity-50" />
            <p className="text-sm font-semibold">No facility assets tracked yet</p>
            <p className="text-xs">
              Add an asset above or click <strong>Sample CSV</strong> and <strong>Import CSV / JSON</strong> to bulk load.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {assets.map((item) => (
              <div
                key={item.id}
                className="py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-bold text-slate-900 dark:text-white">
                    {item.assetName}{' '}
                    <span className="font-normal text-slate-500">
                      · {ASSET_LABELS[item.assetType] || item.assetType}
                    </span>
                  </p>
                  <p className="text-slate-500 mt-0.5">
                    {item.location} · {item.vendorName} · AMC: {item.amcExpiry} · Service: {item.nextServiceDate}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={item.status}
                    onChange={(e) => handleStatus(item, e.target.value as FacilityAssetStatus)}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold"
                  >
                    <option value="operational">Operational</option>
                    <option value="maintenance_due">Service Due</option>
                    <option value="under_repair">Under Repair</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => handleDelete(item)}
                    className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    aria-label={`Delete ${item.assetName}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
