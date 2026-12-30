import { useEffect, useState } from 'react';
import { Megaphone, Pin, Plus, FileText, Trash2 } from 'lucide-react';
import { api, formatDateTime, getApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { StatusBadge } from '../../components/StatusBadge';
import { Modal } from '../../components/Modal';
import { EmptyState } from '../../components/EmptyState';

interface Notice {
  id: number;
  title: string;
  body: string;
  category: string;
  priority: string;
  isPinned: boolean;
  attachmentUrl: string | null;
  createdByName: string;
  createdAt: string;
}

export function NoticesPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [notices, setNotices] = useState<Notice[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    title: '',
    body: '',
    category: 'general',
    priority: 'normal',
    isPinned: false,
  });
  const [file, setFile] = useState<File | null>(null);

  const load = async () => {
    try {
      const { data } = await api.get<{ notices: Notice[] }>('/community/notices');
      setNotices(data.notices);
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const fd = new FormData();
      fd.append('title', form.title);
      fd.append('body', form.body);
      fd.append('category', form.category);
      fd.append('priority', form.priority);
      fd.append('isPinned', String(form.isPinned));
      if (file) fd.append('attachment', file);

      await api.post('/community/notices', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      notify('Notice published to society board!');
      setOpen(false);
      setForm({ title: '', body: '', category: 'general', priority: 'normal', isPinned: false });
      setFile(null);
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await api.delete(`/community/notices/${id}`);
      notify('Notice removed');
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Notice Board & Circulars</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Official announcements from the RWA managing committee.
          </p>
        </div>
        {user?.role === 'admin' && (
          <button
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
          >
            <Plus className="w-4 h-4" />
            Post Notice
          </button>
        )}
      </div>

      {notices.length === 0 ? (
        <EmptyState
          icon={Megaphone}
          title="No notices yet"
          description="Official circulars and maintenance alerts will appear here."
        />
      ) : (
        <div className="grid gap-4">
          {notices.map((n) => (
            <article
              key={n.id}
              className={`rounded-2xl border p-5 bg-white dark:bg-slate-900 shadow-sm ${
                n.priority === 'critical'
                  ? 'border-l-4 border-l-rose-500 border-slate-200 dark:border-slate-800'
                  : n.priority === 'high'
                  ? 'border-l-4 border-l-amber-500 border-slate-200 dark:border-slate-800'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-2 flex-wrap">
                  {n.isPinned && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 text-xs font-semibold">
                      <Pin className="w-3 h-3" /> Pinned
                    </span>
                  )}
                  <StatusBadge status={n.priority} />
                  <span className="text-xs uppercase font-medium text-slate-500">{n.category}</span>
                </div>
                {user?.role === 'admin' && (
                  <button
                    onClick={() => handleDelete(n.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    title="Delete notice"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
              <h3 className="mt-2 text-lg font-bold text-slate-900 dark:text-white">{n.title}</h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                {n.body}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>
                  Posted by {n.createdByName} • {formatDateTime(n.createdAt)}
                </span>
                {n.attachmentUrl && (
                  <a
                    href={n.attachmentUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-semibold hover:underline"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    View Attachment
                  </a>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Post Society Notice">
        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            required
            placeholder="Notice title"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <textarea
            required
            rows={4}
            placeholder="Announcement details..."
            value={form.body}
            onChange={(e) => setForm({ ...form, body: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <div className="grid grid-cols-2 gap-3">
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="general">General</option>
              <option value="maintenance">Maintenance</option>
              <option value="security">Security</option>
              <option value="event">Event</option>
              <option value="finance">Finance</option>
              <option value="urgent">Urgent</option>
            </select>
            <select
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="normal">Normal Priority</option>
              <option value="high">High Priority</option>
              <option value="critical">Critical Banner</option>
            </select>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.isPinned}
              onChange={(e) => setForm({ ...form, isPinned: e.target.checked })}
              className="rounded text-emerald-600"
            />
            Pin to top of notice board
          </label>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">
              Optional PDF / Image Attachment
            </label>
            <input
              type="file"
              accept=".pdf,image/*"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="w-full text-xs"
            />
          </div>
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
          >
            Publish Notice
          </button>
        </form>
      </Modal>
    </div>
  );
}
