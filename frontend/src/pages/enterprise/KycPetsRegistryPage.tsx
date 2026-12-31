import { useEffect, useRef, useState } from 'react';
import {
  UserCheck,
  Plus,
  Trash2,
  ShieldCheck,
  PawPrint,
  Phone,
  Upload,
  Download,
  FileSpreadsheet,
  FileJson,
  AlertCircle,
  CheckCircle2,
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
  buildKycSampleCsv,
  exportKycRecordsToCsv,
  parseKycImportCsv,
  parseKycImportJson,
  type KycImportRow,
  type KycRelation,
  type KycStatus,
} from '../../utils/kycCsv';

interface ResidentExtRecord {
  id: number;
  flatNumber: string;
  residentName: string;
  mobile: string;
  relation: KycRelation;
  emergencyContact: string;
  petDetails?: string;
  kycDocRef?: string;
  kycStatus: KycStatus;
}

function triggerDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function KycPetsRegistryPage() {
  const { notify } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [records, setRecords] = useState<ResidentExtRecord[]>([]);
  const [flatNumber, setFlatNumber] = useState('A-102');
  const [residentName, setResidentName] = useState('');
  const [mobile, setMobile] = useState('');
  const [relation, setRelation] = useState<KycRelation>('family_member');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [petDetails, setPetDetails] = useState('');
  const [kycDocRef, setKycDocRef] = useState('');
  const [saving, setSaving] = useState(false);

  const [importing, setImporting] = useState(false);
  const [importSummary, setImportSummary] = useState<{
    imported: number;
    errors: string[];
  } | null>(null);

  const load = async () => {
    try {
      setRecords(await listExtRecords<ResidentExtRecord>('sm_ext_resident_ext'));
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!residentName.trim() || !flatNumber.trim()) return;
    setSaving(true);
    try {
      await createExtRecord('sm_ext_resident_ext', `${flatNumber.toUpperCase()} ${residentName.trim()}`, {
        flatNumber: flatNumber.trim().toUpperCase(),
        residentName: residentName.trim(),
        mobile: mobile.trim(),
        relation,
        emergencyContact: emergencyContact.trim(),
        petDetails: petDetails.trim(),
        kycDocRef: kycDocRef.trim(),
        kycStatus: 'pending',
      });
      notify(`Saved ${residentName.trim()} under Flat ${flatNumber.toUpperCase()}`, 'success');
      setResidentName('');
      setMobile('');
      setEmergencyContact('');
      setPetDetails('');
      setKycDocRef('');
      await load();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleVerify = async (item: ResidentExtRecord) => {
    const next: KycStatus = item.kycStatus === 'verified' ? 'pending' : 'verified';
    try {
      await updateExtRecord(item.id, { kycStatus: next });
      notify(`${item.residentName} KYC marked ${next}`, 'success');
      await load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleDelete = async (item: ResidentExtRecord) => {
    try {
      await deleteExtRecord(item.id);
      notify(`Removed ${item.residentName}`);
      await load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const normalizeForExport = (): KycImportRow[] =>
    records.map((r) => ({
      flatNumber: r.flatNumber || '',
      residentName: r.residentName || '',
      relation: r.relation || 'family_member',
      mobile: r.mobile || '',
      emergencyContact: r.emergencyContact || '',
      petDetails: r.petDetails || '',
      kycDocRef: r.kycDocRef || '',
      kycStatus: r.kycStatus === 'verified' ? 'verified' : 'pending',
    }));

  const handleDownloadSample = () => {
    triggerDownload(
      buildKycSampleCsv(),
      'SocietyMitra-KYC-Import-Template.csv',
      'text/csv;charset=utf-8'
    );
    notify('Sample CSV template downloaded.');
  };

  const handleExportCsv = () => {
    if (records.length === 0) {
      notify('No records to export yet.', 'error');
      return;
    }
    const stamp = new Date().toISOString().split('T')[0];
    triggerDownload(
      exportKycRecordsToCsv(normalizeForExport()),
      `SocietyMitra-KYC-Registry-${stamp}.csv`,
      'text/csv;charset=utf-8'
    );
    notify(`Exported ${records.length} record(s) to CSV.`, 'success');
  };

  const handleExportJson = () => {
    if (records.length === 0) {
      notify('No records to export yet.', 'error');
      return;
    }
    const stamp = new Date().toISOString().split('T')[0];
    const payload = JSON.stringify(
      { exportedAt: new Date().toISOString(), count: records.length, records: normalizeForExport() },
      null,
      2
    );
    triggerDownload(
      payload,
      `SocietyMitra-KYC-Registry-${stamp}.json`,
      'application/json;charset=utf-8'
    );
    notify(`Exported ${records.length} record(s) to JSON.`, 'success');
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
      const parsed = isJson ? parseKycImportJson(text) : parseKycImportCsv(text);

      let imported = 0;
      const runtimeErrors = [...parsed.errors];
      for (const row of parsed.rows) {
        try {
          await createExtRecord('sm_ext_resident_ext', `${row.flatNumber} ${row.residentName}`, {
            ...row,
          });
          imported += 1;
        } catch (rowErr) {
          runtimeErrors.push(`${row.flatNumber} ${row.residentName}: ${getApiError(rowErr)}`);
        }
      }

      setImportSummary({ imported, errors: runtimeErrors });
      if (imported > 0) {
        notify(`Imported ${imported} KYC / family / pet record(s)!`, 'success');
        await load();
      } else {
        notify('No valid records were imported from the file.', 'error');
      }
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            KYC, Family Members & Pet Registry
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Register multiple owners, family members, pets, emergency contacts, and import/export registry records as CSV or JSON.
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
              Imported {importSummary.imported} record(s)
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

      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Plus className="w-4 h-4 text-emerald-600" />
          Add Family Member, Pet or KYC Profile
        </h2>
        <form onSubmit={handleAdd} className="grid sm:grid-cols-3 gap-2.5">
          <input
            required
            placeholder="Flat (e.g., A-102)"
            value={flatNumber}
            onChange={(e) => setFlatNumber(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono uppercase"
          />
          <input
            required
            placeholder="Member / Pet Name"
            value={residentName}
            onChange={(e) => setResidentName(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          />
          <select
            value={relation}
            onChange={(e) => setRelation(e.target.value as KycRelation)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          >
            <option value="owner">Co-Owner</option>
            <option value="tenant">Tenant</option>
            <option value="family_member">Family Member</option>
            <option value="pet">Pet Registration</option>
          </select>
          <input
            placeholder="Mobile number"
            value={mobile}
            onChange={(e) => setMobile(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono"
          />
          <input
            placeholder="Emergency contact"
            value={emergencyContact}
            onChange={(e) => setEmergencyContact(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          />
          {relation === 'pet' ? (
            <input
              placeholder="Breed / Vaccination note"
              value={petDetails}
              onChange={(e) => setPetDetails(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          ) : (
            <input
              placeholder="KYC Doc Ref (Aadhaar/Passport last 4)"
              value={kycDocRef}
              onChange={(e) => setKycDocRef(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          )}
          <button
            type="submit"
            disabled={saving}
            className="sm:col-span-3 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Registry Entry'}
          </button>
        </form>
      </section>

      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Registered Records ({records.length})
          </h2>
        </div>

        {records.length === 0 ? (
          <div className="py-10 text-center space-y-2 text-slate-500">
            <UserCheck className="w-8 h-8 mx-auto opacity-50" />
            <p className="text-sm font-semibold">No extra KYC, family, or pet records yet</p>
            <p className="text-xs">
              Add a record above or click <strong>Sample CSV</strong> and <strong>Import CSV / JSON</strong> to bulk load.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {records.map((r) => (
              <div key={r.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    {r.relation === 'pet' ? (
                      <PawPrint className="w-3.5 h-3.5 text-amber-600" />
                    ) : (
                      <UserCheck className="w-3.5 h-3.5 text-indigo-600" />
                    )}
                    {r.residentName} · <span className="font-mono">{r.flatNumber}</span>
                    <span className="text-[11px] font-normal text-slate-500 capitalize">
                      ({r.relation.replace('_', ' ')})
                    </span>
                  </p>
                  <p className="text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                    {r.mobile && <span className="font-mono">{r.mobile}</span>}
                    {r.emergencyContact && (
                      <span className="inline-flex items-center gap-1">
                        <Phone className="w-3 h-3" /> SOS: {r.emergencyContact}
                      </span>
                    )}
                    {r.petDetails && <span>{r.petDetails}</span>}
                    {r.kycDocRef && <span>KYC: {r.kycDocRef}</span>}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleVerify(r)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                      r.kycStatus === 'verified'
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {r.kycStatus === 'verified' ? 'Verified' : 'Verify KYC'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(r)}
                    className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    aria-label={`Delete ${r.residentName}`}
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
