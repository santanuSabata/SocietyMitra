import { useEffect, useState } from 'react';
import { DatabaseBackup, Download, HardDrive, ShieldCheck, RefreshCw } from 'lucide-react';
import { api, downloadAuthorizedFile, formatDateTime, getApiError } from '../../api/client';
import { useToast } from '../../context/ToastContext';

interface FileInfo {
  name: string;
  sizeBytes: number;
  createdAt: string;
}

export function BackupsPage() {
  const { notify } = useToast();
  const [backupsList, setBackupsList] = useState<FileInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [backingUp, setBackingUp] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get<{ files: FileInfo[] }>('/backups');
      setBackupsList(data.files);
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleBackup = async () => {
    setBackingUp(true);
    try {
      const { data } = await api.post('/backups/run');
      notify(data.note || `Backup created: ${data.jsonFileName}`);
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setBackingUp(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-5 sm:p-7 shadow-lg flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-2xl bg-white/10 backdrop-blur">
            <HardDrive className="w-7 h-7 text-indigo-300" />
          </div>
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
              Database Backups
            </h1>
            <p className="text-xs sm:text-sm text-indigo-100/85 mt-1">
              Create & download full PostgreSQL snapshots (JSON + <code>pg_dump</code> SQL) saved safely inside <code>private_backups/</code>.
            </p>
          </div>
        </div>
        <button
          disabled={backingUp}
          onClick={handleBackup}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white font-bold text-sm shadow-md disabled:opacity-60"
        >
          <DatabaseBackup className="w-4 h-4" />
          {backingUp ? 'Creating Snapshot...' : 'Run Backup Now'}
        </button>
      </div>

      <section className="saas-card overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold">
              Saved Backup Snapshots ({backupsList.length})
            </h2>
            <p className="text-xs text-slate-500">
              Downloads require authenticated RWA Admin access and are path-traversal protected.
            </p>
          </div>
          <button
            onClick={load}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500 animate-pulse">Loading backups...</div>
        ) : backupsList.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <ShieldCheck className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              No backups created yet
            </p>
            <p className="text-xs text-slate-500">
              Click <strong>Run Backup Now</strong> above to generate your first PostgreSQL snapshot.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {backupsList.map((f) => (
              <div
                key={f.name}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="font-mono text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {f.name}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {(f.sizeBytes / 1024).toFixed(1)} KB • {formatDateTime(f.createdAt)}
                  </p>
                </div>
                <button
                  onClick={() =>
                    downloadAuthorizedFile(
                      `/api/v1/backups/download/${encodeURIComponent(f.name)}`,
                      f.name
                    )
                  }
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shrink-0"
                >
                  <Download className="w-3.5 h-3.5" /> Download Backup
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
