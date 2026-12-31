import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarDays,
  MapPin,
  Plus,
  Users,
  CheckCircle2,
  Copy,
  List,
  Search,
  Vote,
  Trash2,
} from 'lucide-react';
import { api, formatDate, getApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { StatusBadge } from '../../components/StatusBadge';
import { Modal } from '../../components/Modal';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/EmptyState';
import {
  MEETING_TYPES,
  RESOLUTION_STATUSES,
  buildMeetingInviteText,
} from '../../utils/platformSuite';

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
  resolutionStatus?: string;
  attendeesCount: number;
  status: string;
}

export function MeetingsPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [open, setOpen] = useState(false);
  const [editMeeting, setEditMeeting] = useState<Meeting | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Meeting | null>(null);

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
    resolutionStatus: 'passed',
    attendeesCount: 0,
    status: 'completed',
  });
  const canManage = user?.role === 'admin' || user?.role === 'super_admin';

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get<{ meetings: Meeting[] }>('/meetings');
      setMeetings(Array.isArray(data.meetings) ? data.meetings : []);
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return meetings.filter((m) => {
      if (typeFilter !== 'all' && m.meetingType !== typeFilter) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.venue.toLowerCase().includes(q) ||
        m.agenda.toLowerCase().includes(q) ||
        (m.resolution || '').toLowerCase().includes(q)
      );
    });
  }, [meetings, search, typeFilter]);

  const calendarGroups = useMemo(() => {
    const map = new Map<string, Meeting[]>();
    for (const m of filtered) {
      const key = (m.meetingDate || 'Unscheduled').slice(0, 7);
      const list = map.get(key) || [];
      list.push(m);
      map.set(key, list);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [filtered]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/meetings', form);
      notify('Meeting / event scheduled and invitation ready!');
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
      notify('Minutes, attendance & resolution saved!');
      setEditMeeting(null);
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleCopyInvite = async (m: Meeting) => {
    const text = buildMeetingInviteText(m);
    try {
      await navigator.clipboard.writeText(text);
      notify('Invitation copied to clipboard!');
    } catch {
      notify('Invitation ready — copy disabled in this browser context.', 'info');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/meetings/${deleteTarget.id}`);
      notify(`Deleted "${deleteTarget.title}"`, 'info');
      setDeleteTarget(null);
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const resolutionsCount = meetings.filter((m) => m.resolution && m.resolution.trim().length > 0).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            Governance & Community Calendar
          </p>
          <h1 className="font-display text-2xl font-bold text-[#0f2747] dark:text-white mt-0.5">
            Meetings, Events & Elections
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Schedule AGMs, festival events, and elections; send invitations and track minutes, attendance, and resolutions.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/polls"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-500 text-xs font-semibold text-[#0f2747] dark:text-slate-200 whitespace-nowrap shrink-0"
          >
            <Vote className="w-4 h-4 text-emerald-600" /> Polls & Voting
          </Link>
          {canManage && (
            <button
              onClick={() => setOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" /> Schedule
            </button>
          )}
        </div>
      </div>

      {/* Filters & View Toggle */}
      <section className="saas-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, venue, resolution..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>
          <select
            aria-label="Filter by meeting type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          >
            <option value="all">All Types</option>
            {MEETING_TYPES.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-500 tabular-nums hidden md:inline">
            {meetings.length} events · {resolutionsCount} resolutions
          </span>
          <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium ${
                viewMode === 'list'
                  ? 'bg-white dark:bg-slate-900 text-[#0f2747] dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <List className="w-3.5 h-3.5" /> List
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium ${
                viewMode === 'calendar'
                  ? 'bg-white dark:bg-slate-900 text-[#0f2747] dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" /> Calendar
            </button>
          </div>
        </div>
      </section>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2].map((i) => (
            <div key={i} className="h-52 rounded-2xl bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="No meetings or events found"
          description="Schedule an AGM, committee meeting, election, or festival celebration."
        />
      ) : viewMode === 'calendar' ? (
        <div className="space-y-5">
          {calendarGroups.map(([monthKey, items]) => (
            <section key={monthKey} className="saas-card overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50">
                <h2 className="text-sm font-bold text-[#0f2747] dark:text-white tabular-nums">
                  {monthKey} · {items.length} event{items.length === 1 ? '' : 's'}
                </h2>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {items.map((m) => (
                  <div key={m.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        {formatDate(m.meetingDate)} · {m.startTime} — {m.title}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {m.meetingType.toUpperCase()} · {m.venue}
                        {m.attendeesCount > 0 ? ` · ${m.attendeesCount} attended` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge
                        status={m.status === 'completed' ? 'resolved' : m.status === 'cancelled' ? 'cancelled' : 'open'}
                        label={m.status}
                      />
                      <button
                        type="button"
                        onClick={() => handleCopyInvite(m)}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        Copy Invite
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((m) => (
            <article key={m.id} className="saas-card p-5 space-y-3 flex flex-col">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    {MEETING_TYPES.find((t) => t.key === m.meetingType)?.label || m.meetingType.toUpperCase()}
                  </span>
                  <h3 className="font-display text-base font-bold text-[#0f2747] dark:text-white mt-0.5">
                    {m.title}
                  </h3>
                </div>
                <StatusBadge
                  status={m.status === 'completed' ? 'resolved' : m.status === 'cancelled' ? 'cancelled' : 'open'}
                  label={m.status}
                />
              </div>

              <div className="flex flex-wrap gap-3 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <CalendarDays className="w-3.5 h-3.5" /> {formatDate(m.meetingDate)} · {m.startTime}
                </span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5" /> {m.venue}
                </span>
                {m.attendeesCount > 0 && (
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Users className="w-3.5 h-3.5" /> {m.attendeesCount} attended
                  </span>
                )}
              </div>

              <div className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-line bg-slate-50 dark:bg-slate-800/60 p-3 rounded-xl flex-1">
                <strong className="block text-[11px] font-semibold text-slate-500 mb-1">Agenda</strong>
                {m.agenda}
              </div>

              {m.minutes && (
                <div className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-line border border-slate-200 dark:border-slate-700/80 p-3 rounded-xl">
                  <strong className="block text-[11px] font-semibold text-slate-500 mb-1">Minutes</strong>
                  {m.minutes}
                </div>
              )}

              {m.resolution && (
                <div className="text-xs bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-700/60 p-3 rounded-xl flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <strong className="block text-emerald-900 dark:text-emerald-300">
                      Resolution · {(m.resolutionStatus || 'passed').toUpperCase()}
                    </strong>
                    <span className="text-slate-700 dark:text-slate-200">{m.resolution}</span>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => handleCopyInvite(m)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  <Copy className="w-3.5 h-3.5" /> Invite
                </button>
                {canManage && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setEditMeeting(m);
                        setNotesForm({
                          minutes: m.minutes || '',
                          resolution: m.resolution || '',
                          resolutionStatus: m.resolutionStatus || 'passed',
                          attendeesCount: m.attendeesCount || 0,
                          status: m.status === 'scheduled' ? 'completed' : m.status,
                        });
                      }}
                      className="flex-1 py-2 rounded-xl bg-[#0f2747] hover:bg-[#163661] text-white text-xs font-semibold"
                    >
                      Update Minutes & Resolution
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${m.title}`}
                      onClick={() => setDeleteTarget(m)}
                      className="p-2 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Schedule Meeting, Event or Election">
        <form onSubmit={handleCreate} className="space-y-3">
          <input
            required
            placeholder="Title (e.g., Annual General Meeting 2026)"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={form.meetingType}
              onChange={(e) => setForm({ ...form, meetingType: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              {MEETING_TYPES.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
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
            placeholder="Meeting agenda or event schedule..."
            value={form.agenda}
            onChange={(e) => setForm({ ...form, agenda: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
          >
            Schedule & Prepare Invite
          </button>
        </form>
      </Modal>

      <Modal open={Boolean(editMeeting)} onClose={() => setEditMeeting(null)} title="Record Minutes, Attendance & Resolution">
        <form onSubmit={handleSaveMinutes} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={notesForm.status}
              onChange={(e) => setNotesForm({ ...notesForm, status: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="scheduled">Scheduled</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </select>
            <select
              value={notesForm.resolutionStatus}
              onChange={(e) => setNotesForm({ ...notesForm, resolutionStatus: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              {RESOLUTION_STATUSES.map((s) => (
                <option key={s.key} value={s.key}>
                  Resolution: {s.label}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={0}
              placeholder="Attendees"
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
            placeholder="Official resolution text..."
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

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Meeting or Event"
        message={`Are you sure you want to delete "${deleteTarget?.title || ''}"?`}
        confirmLabel="Delete"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
