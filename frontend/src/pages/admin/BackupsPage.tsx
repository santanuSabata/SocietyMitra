import { useEffect, useState } from 'react';
import { DatabaseBackup, Download, HardDrive, ShieldCheck, RefreshCw } from 'lucide-react';
import { api, formatDateTime, getApiError } from '../../api/client';
import { useToast } from '../../context/ToastContext';

interface FileInfo {
  id: number;
  name: string;
  sizeBytes: number;
  collectionsCount?: number;
  recordsCount?: number;
  createdAt: string;
}

export function BackupsPage() {
  const { notify } = useToast();
  const [backupsList, setBackupsList] = useState<FileInfo[]>([]);
  const [lastSnapshot, setLastSnapshot] = useState<{ name: string; content: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [backingUp, setBackingUp] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get<{ files: FileInfo[] }>('/backups');
      setBackupsList(Array.isArray(data.files) ? data.files : []);
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const triggerDownload = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleBackup = async () => {
    setBackingUp(true);
    try {
      const { data } = await api.post<{
        jsonFileName: string;
        snapshotJson: string;
        note: string;
      }>('/backups/run');
      if (data.snapshotJson && data.jsonFileName) {
        setLastSnapshot({ name: data.jsonFileName, content: data.snapshotJson });
        triggerDownload(data.jsonFileName, data.snapshotJson);
      }
      notify(data.note || 'Cloud Firestore backup snapshot downloaded.');
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setBackingUp(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-3xl bg-[#0f2747] text-white p-6 sm:p-7 shadow-lg flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-2xl bg-white/10">
            <HardDrive className="w-7 h-7 text-emerald-300" />
          </div>
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
              Cloud Database Backups
            </h1>
            <p className="text-xs sm:text-sm text-slate-200 mt-1">
              Export redacted Cloud Firestore JSON snapshots covering flats, billing, complaints, meetings, vendors & audit logs.
            </p>
          </div>
        </div>
        <button
          disabled={backingUp}
          onClick={handleBackup}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm shadow-md disabled:opacity-60"
        >
          <DatabaseBackup className="w-4 h-4" />
          {backingUp ? 'Creating Snapshot...' : 'Create & Download Backup'}
        </button>
      </div>

      <section className="saas-card overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#0f2747] dark:text-white">
              Backup Snapshot History ({backupsList.length})
            </h2>
            <p className="text-xs text-slate-500">
              Sensitive credentials, tokens, Aadhaar, and PAN fields are automatically redacted in every exported snapshot.
            </p>
          </div>
          <button
            onClick={load}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500 animate-pulse">Loading backup history...</div>
        ) : backupsList.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <ShieldCheck className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              No manual snapshots exported yet
            </p>
            <p className="text-xs text-slate-500">
              Click <strong>Create & Download Backup</strong> above to export your first redacted Firestore snapshot.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {backupsList.map((f) => (
              <div
                key={f.id || f.name}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="font-mono text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {f.name}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {(f.sizeBytes / 1024).toFixed(1)} KB
                    {f.recordsCount ? ` · ${f.recordsCount} records` : ''}
                    {f.collectionsCount ? ` · ${f.collectionsCount} collections` : ''} ·{' '}
                    {formatDateTime(f.createdAt)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (lastSnapshot && lastSnapshot.name === f.name) {
                      triggerDownload(lastSnapshot.name, lastSnapshot.content);
                      notify('Re-downloaded snapshot.');
                    } else {
                      handleBackup();
                    }
                  }}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#0f2747] hover:bg-[#163661] text-white text-xs font-semibold shrink-0"
                >
                  <Download className="w-3.5 h-3.5" /> Download Fresh Copy
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
