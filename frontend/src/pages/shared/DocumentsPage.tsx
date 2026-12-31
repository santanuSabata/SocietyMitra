import { useEffect, useMemo, useState } from 'react';
import { FileText, Plus, Download, Trash2, Lock, Globe, Search, Users, ShieldCheck } from 'lucide-react';
import { api, formatDateTime, getApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Modal } from '../../components/Modal';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/EmptyState';
import {
  DOC_CATEGORY_LABEL,
  DOC_VISIBILITY_LABEL,
  DOCUMENT_CATEGORIES,
  isSafeDocumentUrl,
  validateUploadFile,
  type DocVisibility,
} from '../../utils/platformSuite';

interface DocRow {
  id: number;
  title: string;
  category: string;
  description: string | null;
  fileUrl: string;
  fileName: string;
  fileSizeBytes?: number;
  visibility: DocVisibility | string;
  ownerEmail?: string | null;
  uploadedByName?: string;
  createdAt: string;
}

const PAGE_SIZE = 9;

export function DocumentsPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [docs, setDocs] = useState<DocRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [visibilityFilter, setVisibilityFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DocRow | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [form, setForm] = useState({
    title: '',
    category: 'rwa',
    description: '',
    visibility: 'all' as DocVisibility,
    ownerEmail: '',
  });
  const canManage = user?.role === 'admin' || user?.role === 'super_admin';

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get<{ documents: DocRow[] }>(
        `/documents?role=${encodeURIComponent(user?.role || 'resident')}`
      );
      setDocs(Array.isArray(data.documents) ? data.documents : []);
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [user?.role]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return docs.filter((d) => {
      if (categoryFilter !== 'all' && d.category !== categoryFilter) return false;
      if (visibilityFilter !== 'all' && d.visibility !== visibilityFilter) return false;
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        d.fileName.toLowerCase().includes(q) ||
        (d.description || '').toLowerCase().includes(q) ||
        (DOC_CATEGORY_LABEL[d.category] || d.category).toLowerCase().includes(q)
      );
    });
  }, [docs, search, categoryFilter, visibilityFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pagedDocs = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [search, categoryFilter, visibilityFilter]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      notify('Please choose a permitted file (PDF, image, Office, CSV, or TXT).', 'error');
      return;
    }
    const check = validateUploadFile(file);
    if (!check.valid) {
      notify(check.error || 'Invalid file', 'error');
      return;
    }
    try {
      await api.post('/documents', {
        title: form.title.trim(),
        category: form.category,
        description: form.description.trim(),
        visibility: form.visibility,
        ownerEmail: form.visibility === 'resident_only' ? form.ownerEmail.trim() : null,
        fileName: file.name,
        fileSizeBytes: file.size,
      });
      notify('Document registered in secure vault.');
      setOpen(false);
      setFile(null);
      setForm({ title: '', category: 'rwa', description: '', visibility: 'all', ownerEmail: '' });
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/documents/${deleteTarget.id}`);
      notify(`Deleted "${deleteTarget.title}"`, 'info');
      setDeleteTarget(null);
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const renderVisibilityMeta = (v: string) => {
    const label = DOC_VISIBILITY_LABEL[v as DocVisibility] || v.replace('_', ' ');
    if (v === 'all') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
          <Globe className="w-3.5 h-3.5" /> {label}
        </span>
      );
    }
    if (v === 'committee') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 dark:text-sky-400">
          <Users className="w-3.5 h-3.5" /> {label}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
        <Lock className="w-3.5 h-3.5" /> {label}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            Centralized Vault
          </p>
          <h1 className="font-display text-2xl font-bold text-[#0f2747] dark:text-white mt-0.5">
            Document Repository
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Role-based access across registration certificates, RWA records, NOCs, contracts, policies, and resident documents.
          </p>
        </div>
        {canManage && (
          <button
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold whitespace-nowrap shrink-0 transition-colors"
          >
            <Plus className="w-4 h-4" /> Upload Document
          </button>
        )}
      </div>

      {/* Filters & Search */}
      <section className="saas-card p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, category, or filename..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>
          <select
            aria-label="Filter by document category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          >
            <option value="all">All Categories (10)</option>
            {DOCUMENT_CATEGORIES.map((cat) => (
              <option key={cat.key} value={cat.key}>
                {cat.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by document visibility"
            value={visibilityFilter}
            onChange={(e) => setVisibilityFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          >
            <option value="all">All Access Levels</option>
            <option value="all">All Residents</option>
            <option value="committee">Committee Only</option>
            <option value="admin_only">Admin Only</option>
            <option value="resident_only">Resident Specific</option>
          </select>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
          <span className="tabular-nums">
            Showing {filtered.length} document{filtered.length === 1 ? '' : 's'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            Protected by role-based visibility · 10 MB verified upload limit
          </span>
        </div>
      </section>

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-44 rounded-2xl bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
          ))}
        </div>
      ) : pagedDocs.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No documents found"
          description={
            docs.length === 0
              ? 'Upload society registration certificates, policies, minutes, or NOCs to build the vault.'
              : 'No documents match your active search or category filters.'
          }
          action={
            canManage ? (
              <button
                onClick={() => setOpen(true)}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                Upload First Document
              </button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {pagedDocs.map((d) => {
              const safeHref = isSafeDocumentUrl(d.fileUrl) ? d.fileUrl : '#';
              const isPreviewOnly = safeHref === '#' || safeHref.startsWith('#');
              return (
                <article key={d.id} className="saas-card p-5 flex flex-col justify-between space-y-4">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="p-2.5 rounded-xl bg-[#0f2747]/5 text-[#0f2747] dark:bg-slate-800 dark:text-emerald-400">
                        <FileText className="w-5 h-5" />
                      </div>
                      {renderVisibilityMeta(d.visibility)}
                    </div>
                    <h3 className="font-semibold text-sm mt-3 text-slate-900 dark:text-white leading-snug">
                      {d.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {DOC_CATEGORY_LABEL[d.category] || d.category.replace(/_/g, ' ')}
                    </p>
                    {d.description && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 line-clamp-2">
                        {d.description}
                      </p>
                    )}
                    <p className="text-[11px] text-slate-400 mt-2 tabular-nums">
                      {d.fileName}
                      {d.fileSizeBytes ? ` · ${(d.fileSizeBytes / 1024).toFixed(1)} KB` : ''} ·{' '}
                      {formatDateTime(d.createdAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                    {isPreviewOnly ? (
                      <button
                        type="button"
                        onClick={() =>
                          notify(`Document "${d.fileName}" is stored as verified metadata in the vault.`, 'info')
                        }
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0f2747] dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" /> Access Details
                      </button>
                    ) : (
                      <a
                        href={safeHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300 text-xs font-semibold transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" /> View / Download
                      </a>
                    )}
                    {canManage && (
                      <button
                        type="button"
                        aria-label={`Delete ${d.title}`}
                        onClick={() => setDeleteTarget(d)}
                        className="p-2 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
              <span className="tabular-nums">
                Page {page} of {totalPages}
              </span>
              <div className="flex items-center gap-2">
                <button
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Upload Society Document">
        <form onSubmit={handleUpload} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Document Title
            </label>
            <input
              required
              placeholder="e.g., FY 2025-26 Audited Balance Sheet"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Category
              </label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                {DOCUMENT_CATEGORIES.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Access Visibility
              </label>
              <select
                value={form.visibility}
                onChange={(e) => setForm({ ...form, visibility: e.target.value as DocVisibility })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                <option value="all">All Residents</option>
                <option value="committee">Committee Only</option>
                <option value="admin_only">Admin Only</option>
                <option value="resident_only">Resident Specific</option>
              </select>
            </div>
          </div>
          {form.visibility === 'resident_only' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Authorized Resident Email
              </label>
              <input
                type="email"
                required
                placeholder="resident@example.com"
                value={form.ownerEmail}
                onChange={(e) => setForm({ ...form, ownerEmail: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Summary / Notes
            </label>
            <textarea
              rows={2}
              placeholder="Short description or reference number"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Select File (PDF, PNG, JPG, WEBP, DOC, XLS, CSV, TXT · Max 10 MB)
            </label>
            <input
              type="file"
              required
              accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.csv,.txt"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="w-full text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-slate-100 file:text-slate-800 file:font-semibold"
            />
          </div>
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
          >
            Save to Secure Vault
          </button>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Document"
        message={`Are you sure you want to permanently remove "${deleteTarget?.title || ''}" from the document repository? This action is recorded in the audit log.`}
        confirmLabel="Delete Document"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
