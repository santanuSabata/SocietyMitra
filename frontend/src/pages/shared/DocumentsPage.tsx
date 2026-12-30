import { useEffect, useState } from 'react';
import { FileText, Plus, Download, Trash2, Lock, Globe } from 'lucide-react';
import { api, formatDateTime, getApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Modal } from '../../components/Modal';

interface DocRow {
  id: number;
  title: string;
  category: string;
  description: string | null;
  fileUrl: string;
  fileName: string;
  visibility: string;
  createdAt: string;
}

export function DocumentsPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [docs, setDocs] = useState<DocRow[]>([]);
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [form, setForm] = useState({
    title: '',
    category: 'rwa',
    description: '',
    visibility: 'all',
  });
  const canManage = user?.role === 'admin' || user?.role === 'super_admin';

  const load = async () => {
    try {
      const { data } = await api.get<{ documents: DocRow[] }>('/documents');
      setDocs(data.documents);
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      notify('Please choose a PDF or image file.', 'error');
      return;
    }
    try {
      const fd = new FormData();
      fd.append('title', form.title);
      fd.append('category', form.category);
      fd.append('description', form.description);
      fd.append('visibility', form.visibility);
      fd.append('file', file);
      await api.post('/documents', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      notify('Document uploaded to repository!');
      setOpen(false);
      setFile(null);
      setForm({ title: '', category: 'rwa', description: '', visibility: 'all' });
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm('Delete this document?')) return;
    try {
      await api.delete(`/documents/${id}`);
      notify('Document deleted', 'info');
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Document Repository
          </h1>
          <p className="text-sm text-slate-500">
            Role-based vault for CHS registration certificates, bye-laws, AMCs & financial statements.
          </p>
        </div>
        {canManage && (
          <button
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
          >
            <Plus className="w-4 h-4" /> Upload Document
          </button>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {docs.map((d) => (
          <div key={d.id} className="saas-card p-5 flex flex-col justify-between space-y-4">
            <div>
              <div className="flex items-start justify-between gap-2">
                <div className="p-2.5 rounded-xl bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                  <FileText className="w-5 h-5" />
                </div>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  {d.visibility === 'all' ? <Globe className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                  {d.visibility.replace('_', ' ')}
                </span>
              </div>
              <h3 className="font-bold text-sm mt-3 text-slate-900 dark:text-white">{d.title}</h3>
              <p className="text-[11px] uppercase font-semibold text-emerald-600 mt-0.5">
                {d.category.replace('_', ' ')}
              </p>
              {d.description && (
                <p className="text-xs text-slate-500 mt-2 line-clamp-2">{d.description}</p>
              )}
              <p className="text-[11px] text-slate-400 mt-2">
                {d.fileName} • {formatDateTime(d.createdAt)}
              </p>
            </div>
            <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <a
                href={d.fileUrl}
                target="_blank"
                rel="noreferrer"
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 text-xs font-bold"
              >
                <Download className="w-3.5 h-3.5" /> View / Download
              </a>
              {canManage && (
                <button
                  onClick={() => handleDelete(d.id)}
                  className="p-2 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Upload Society Document">
        <form onSubmit={handleUpload} className="space-y-3">
          <input
            required
            placeholder="Document Title"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <div className="grid grid-cols-2 gap-3">
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="registration">Registration Cert</option>
              <option value="rwa">RWA Document</option>
              <option value="meeting_minutes">Meeting Minutes</option>
              <option value="policy">Society Policy</option>
              <option value="vendor_contract">Vendor Contract</option>
              <option value="financial">Financial Statement</option>
              <option value="legal">Legal / NOC</option>
              <option value="insurance">Insurance</option>
            </select>
            <select
              value={form.visibility}
              onChange={(e) => setForm({ ...form, visibility: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="all">All Residents</option>
              <option value="admin_only">Admin Only</option>
            </select>
          </div>
          <textarea
            rows={2}
            placeholder="Short description"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <input
            type="file"
            required
            accept=".pdf,image/*"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="w-full text-xs"
          />
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
          >
            Upload to Vault
          </button>
        </form>
      </Modal>
    </div>
  );
}
