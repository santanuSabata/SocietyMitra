import { useEffect, useState } from 'react';
import { CalendarDays, MapPin, Plus, Users, CheckCircle2 } from 'lucide-react';
import { api, formatDate, getApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { StatusBadge } from '../../components/StatusBadge';
import { Modal } from '../../components/Modal';

interface Meeting {
  id: number;
  title: string;
  meetingType: string;
  meetingDate: string;
  startTime: string;
  venue: string;
  agenda: string;
  minutes: string | null;
  resolution: string | null;
  attendeesCount: number;
  status: string;
}

export function MeetingsPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [open, setOpen] = useState(false);
  const [editMeeting, setEditMeeting] = useState<Meeting | null>(null);
  const [form, setForm] = useState({
    title: '',
    meetingType: 'agm',
    meetingDate: new Date().toISOString().split('T')[0],
    startTime: '10:30',
    venue: 'Clubhouse Lounge',
    agenda: '',
  });
  const [notesForm, setNotesForm] = useState({
    minutes: '',
    resolution: '',
    attendeesCount: 0,
    status: 'completed',
  });
  const canManage = user?.role === 'admin' || user?.role === 'super_admin';

  const load = async () => {
    try {
      const { data } = await api.get<{ meetings: Meeting[] }>('/meetings');
      setMeetings(data.meetings);
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/meetings', form);
      notify('Meeting scheduled!');
      setOpen(false);
      setForm({
        title: '',
        meetingType: 'agm',
        meetingDate: new Date().toISOString().split('T')[0],
        startTime: '10:30',
        venue: 'Clubhouse Lounge',
        agenda: '',
      });
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleSaveMinutes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editMeeting) return;
    try {
      await api.patch(`/meetings/${editMeeting.id}`, notesForm);
      notify('Minutes & resolution saved!');
      setEditMeeting(null);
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
            Meetings, AGM & Resolutions
          </h1>
          <p className="text-sm text-slate-500">
            Schedule General Body Meetings, record minutes, attendance, and passed resolutions.
          </p>
        </div>
        {canManage && (
          <button
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
          >
            <Plus className="w-4 h-4" /> Schedule Meeting
          </button>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {meetings.map((m) => (
          <article key={m.id} className="saas-card p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  {m.meetingType}
                </span>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white mt-0.5">
                  {m.title}
                </h3>
              </div>
              <StatusBadge
                status={m.status === 'completed' ? 'resolved' : m.status === 'cancelled' ? 'cancelled' : 'open'}
                label={m.status}
              />
            </div>

            <div className="flex flex-wrap gap-3 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1">
                <CalendarDays className="w-3.5 h-3.5" /> {formatDate(m.meetingDate)} • {m.startTime}
              </span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" /> {m.venue}
              </span>
              {m.attendeesCount > 0 && (
                <span className="inline-flex items-center gap-1">
                  <Users className="w-3.5 h-3.5" /> {m.attendeesCount} attended
                </span>
              )}
            </div>

            <div className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-line bg-slate-50 dark:bg-slate-800/60 p-3 rounded-xl">
              <strong className="block text-[10px] uppercase text-slate-400 mb-1">Agenda</strong>
              {m.agenda}
            </div>

            {m.resolution && (
              <div className="text-xs bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-700/60 p-3 rounded-xl flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <strong className="block text-emerald-800 dark:text-emerald-300">Passed Resolution</strong>
                  <span className="text-slate-700 dark:text-slate-200">{m.resolution}</span>
                </div>
              </div>
            )}

            {canManage && (
              <button
                onClick={() => {
                  setEditMeeting(m);
                  setNotesForm({
                    minutes: m.minutes || '',
                    resolution: m.resolution || '',
                    attendeesCount: m.attendeesCount,
                    status: 'completed',
                  });
                }}
                className="w-full py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:border-emerald-500 text-xs font-bold"
              >
                Update Minutes / Resolution
              </button>
            )}
          </article>
        ))}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Schedule Meeting / AGM">
        <form onSubmit={handleCreate} className="space-y-3">
          <input
            required
            placeholder="Meeting Title"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <div className="grid grid-cols-3 gap-3">
            <select
              value={form.meetingType}
              onChange={(e) => setForm({ ...form, meetingType: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="agm">AGM</option>
              <option value="sgm">SGM</option>
              <option value="committee">Committee</option>
              <option value="event">Event</option>
            </select>
            <input
              type="date"
              required
              value={form.meetingDate}
              onChange={(e) => setForm({ ...form, meetingDate: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <input
              type="time"
              required
              value={form.startTime}
              onChange={(e) => setForm({ ...form, startTime: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <input
            required
            placeholder="Venue"
            value={form.venue}
            onChange={(e) => setForm({ ...form, venue: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <textarea
            required
            rows={4}
            placeholder="Meeting agenda..."
            value={form.agenda}
            onChange={(e) => setForm({ ...form, agenda: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
          >
            Schedule Meeting
          </button>
        </form>
      </Modal>

      <Modal open={Boolean(editMeeting)} onClose={() => setEditMeeting(null)} title="Record Minutes & Resolution">
        <form onSubmit={handleSaveMinutes} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <select
              value={notesForm.status}
              onChange={(e) => setNotesForm({ ...notesForm, status: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="scheduled">Scheduled</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </select>
            <input
              type="number"
              min={0}
              placeholder="Attendees count"
              value={notesForm.attendeesCount}
              onChange={(e) => setNotesForm({ ...notesForm, attendeesCount: Number(e.target.value) })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <textarea
            rows={3}
            placeholder="Meeting minutes summary..."
            value={notesForm.minutes}
            onChange={(e) => setNotesForm({ ...notesForm, minutes: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <textarea
            rows={2}
            placeholder="Official resolution passed..."
            value={notesForm.resolution}
            onChange={(e) => setNotesForm({ ...notesForm, resolution: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
          >
            Save Minutes & Resolution
          </button>
        </form>
      </Modal>
    </div>
  );
}
