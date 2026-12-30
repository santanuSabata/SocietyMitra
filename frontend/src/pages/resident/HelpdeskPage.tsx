import { useEffect, useState } from 'react';
import { Wrench, Plus, MessageSquare, Send } from 'lucide-react';
import { api, formatDateTime, getApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { StatusBadge } from '../../components/StatusBadge';
import { Modal } from '../../components/Modal';

interface Ticket {
  id: number;
  ticketNumber: string;
  flatNumber: string;
  createdByName: string;
  category: string;
  priority: string;
  title: string;
  description: string;
  photoUrl: string | null;
  assignedTo: string | null;
  status: string;
  createdAt: string;
}

interface Comment {
  id: number;
  comment: string;
  authorName: string;
  authorRole: string;
  createdAt: string;
}

export function HelpdeskPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [detailTicket, setDetailTicket] = useState<Ticket | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [newComment, setNewComment] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [form, setForm] = useState({
    category: 'plumbing',
    priority: 'medium',
    title: '',
    description: '',
  });
  const [adminUpdate, setAdminUpdate] = useState({ status: 'in_progress', assignedTo: '' });

  const load = async () => {
    try {
      const { data } = await api.get<{ tickets: Ticket[] }>('/helpdesk/tickets');
      setTickets(data.tickets);
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openDetail = async (t: Ticket) => {
    setDetailTicket(t);
    setAdminUpdate({ status: t.status, assignedTo: t.assignedTo || '' });
    try {
      const { data } = await api.get(`/helpdesk/tickets/${t.id}`);
      setComments(data.comments);
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const fd = new FormData();
      fd.append('category', form.category);
      fd.append('priority', form.priority);
      fd.append('title', form.title);
      fd.append('description', form.description);
      if (file) fd.append('photo', file);
      await api.post('/helpdesk/tickets', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      notify('Helpdesk ticket raised!');
      setCreateOpen(false);
      setForm({ category: 'plumbing', priority: 'medium', title: '', description: '' });
      setFile(null);
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailTicket || !newComment.trim()) return;
    try {
      await api.post(`/helpdesk/tickets/${detailTicket.id}/comments`, { comment: newComment });
      setNewComment('');
      openDetail(detailTicket);
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleAdminUpdate = async () => {
    if (!detailTicket) return;
    try {
      await api.patch(`/helpdesk/tickets/${detailTicket.id}`, adminUpdate);
      notify('Ticket status updated');
      load();
      setDetailTicket({ ...detailTicket, ...adminUpdate });
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Helpdesk & Complaints
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Track society maintenance tickets from Open to Resolved with photo evidence.
          </p>
        </div>
        <button
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
        >
          <Plus className="w-4 h-4" />
          Raise Complaint
        </button>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {tickets.map((t) => (
          <button
            key={t.id}
            onClick={() => openDetail(t)}
            className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:border-emerald-400 transition-all"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono text-xs text-slate-500">
                {t.ticketNumber} • Flat {t.flatNumber}
              </span>
              <div className="flex items-center gap-1.5">
                <StatusBadge status={t.priority} />
                <StatusBadge status={t.status} />
              </div>
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white mt-2">{t.title}</h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 line-clamp-2">
              {t.description}
            </p>
            <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
              <span className="inline-flex items-center gap-1 capitalize">
                <Wrench className="w-3.5 h-3.5" /> {t.category}
              </span>
              <span>{t.assignedTo || 'Unassigned'}</span>
            </div>
          </button>
        ))}
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Raise Helpdesk Ticket">
        <form onSubmit={handleCreate} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="plumbing">Plumbing</option>
              <option value="electrical">Electrical</option>
              <option value="lift">Lift</option>
              <option value="security">Security</option>
              <option value="housekeeping">Housekeeping</option>
              <option value="parking">Parking</option>
              <option value="other">Other</option>
            </select>
            <select
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </select>
          </div>
          <input
            required
            placeholder="Brief title"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <textarea
            required
            rows={4}
            placeholder="Describe the issue..."
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <div>
            <label className="block text-xs text-slate-500 mb-1">Attach Photo (optional)</label>
            <input type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] || null)} className="text-xs" />
          </div>
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
          >
            Submit Ticket
          </button>
        </form>
      </Modal>

      <Modal
        open={Boolean(detailTicket)}
        onClose={() => setDetailTicket(null)}
        title={detailTicket?.title || ''}
        subtitle={detailTicket ? `${detailTicket.ticketNumber} • Flat ${detailTicket.flatNumber}` : ''}
        maxWidth="max-w-2xl"
      >
        {detailTicket && (
          <div className="space-y-4">
            <p className="text-sm text-slate-700 dark:text-slate-300">{detailTicket.description}</p>
            {detailTicket.photoUrl && (
              <img
                src={detailTicket.photoUrl}
                alt="Ticket evidence"
                className="rounded-xl max-h-56 object-cover border border-slate-200 dark:border-slate-700"
              />
            )}

            {user?.role === 'admin' && (
              <div className="p-3.5 sm:p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 flex flex-col sm:flex-row gap-2 sm:items-center">
                <select
                  value={adminUpdate.status}
                  onChange={(e) => setAdminUpdate({ ...adminUpdate, status: e.target.value })}
                  className="w-full sm:w-auto px-3 py-2 sm:py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                >
                  <option value="open">Open</option>
                  <option value="in_progress">In Progress</option>
                  <option value="resolved">Resolved</option>
                  <option value="closed">Closed</option>
                </select>
                <input
                  placeholder="Assign technician / vendor"
                  value={adminUpdate.assignedTo}
                  onChange={(e) => setAdminUpdate({ ...adminUpdate, assignedTo: e.target.value })}
                  className="w-full sm:flex-1 px-3 py-2 sm:py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                />
                <button
                  onClick={handleAdminUpdate}
                  className="w-full sm:w-auto px-4 py-2 sm:py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                >
                  Update
                </button>
              </div>
            )}

            <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
              <h4 className="text-xs font-semibold uppercase text-slate-500 flex items-center gap-1.5 mb-3">
                <MessageSquare className="w-4 h-4" /> Resolution Timeline ({comments.length})
              </h4>
              <div className="space-y-2.5 max-h-52 overflow-y-auto mb-3">
                {comments.map((c) => (
                  <div key={c.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-xs">
                    <div className="flex justify-between font-semibold">
                      <span>{c.authorName} ({c.authorRole})</span>
                      <span className="text-slate-400 font-normal">{formatDateTime(c.createdAt)}</span>
                    </div>
                    <p className="mt-1 text-slate-700 dark:text-slate-300">{c.comment}</p>
                  </div>
                ))}
              </div>
              <form onSubmit={handleComment} className="flex gap-2">
                <input
                  placeholder="Add a comment or update..."
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold inline-flex items-center gap-1"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
