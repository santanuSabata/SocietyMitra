import { useEffect, useState } from 'react';
import { LogIn, LogOut, Plus } from 'lucide-react';
import { api, formatDateTime, getApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { StatusBadge } from '../../components/StatusBadge';
import { Modal } from '../../components/Modal';

interface StaffMember {
  id: number;
  fullName: string;
  phone: string;
  role: string;
  passCode: string;
  assignedUnits: string[];
  isInside: boolean;
  activeAttendance: { entryTime: string } | null;
}

export function StaffAttendancePage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ fullName: '', phone: '', role: 'maid', assignedUnits: 'A-101, A-102' });

  const load = async () => {
    try {
      const { data } = await api.get<{ staff: StaffMember[] }>('/staff');
      setStaff(data.staff);
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const toggleAttendance = async (s: StaffMember) => {
    try {
      if (s.isInside) {
        await api.post(`/gate/staff/${s.id}/check-out`);
        notify(`${s.fullName} checked out`);
      } else {
        await api.post(`/gate/staff/${s.id}/check-in`);
        notify(`${s.fullName} checked in`);
      }
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/staff', {
        fullName: form.fullName,
        phone: form.phone,
        role: form.role,
        assignedUnits: form.assignedUnits.split(',').map((s) => s.trim()).filter(Boolean),
      });
      notify('Staff member registered with unique pass code!');
      setOpen(false);
      setForm({ fullName: '', phone: '', role: 'maid', assignedUnits: '' });
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Daily Help & Staff Attendance
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            1-click check-in / check-out with live "Inside Society" status indicator.
          </p>
        </div>
        {user?.role === 'admin' && (
          <button
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
          >
            <Plus className="w-4 h-4" /> Register Staff
          </button>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {staff.map((s) => (
          <div
            key={s.id}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex flex-col justify-between"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">{s.fullName}</h3>
                  <p className="text-xs text-slate-500 capitalize">
                    {s.role} • Pass <strong className="font-mono">{s.passCode}</strong>
                  </p>
                </div>
                <StatusBadge status={s.isInside ? 'inside' : 'exited'} />
              </div>
              <p className="text-xs font-mono text-slate-500 mt-2">{s.phone}</p>
              <p className="text-xs text-slate-500 mt-1">
                Flats: {(s.assignedUnits || []).join(', ') || 'Common Area'}
              </p>
              {s.isInside && s.activeAttendance && (
                <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium mt-2">
                  Inside since {formatDateTime(s.activeAttendance.entryTime)}
                </p>
              )}
            </div>

            <button
              onClick={() => toggleAttendance(s)}
              className={`mt-4 w-full py-2.5 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                s.isInside
                  ? 'bg-rose-600 hover:bg-rose-700 text-white'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white'
              }`}
            >
              {s.isInside ? (
                <>
                  <LogOut className="w-4 h-4" /> Mark Check-Out
                </>
              ) : (
                <>
                  <LogIn className="w-4 h-4" /> Mark Check-In
                </>
              )}
            </button>
          </div>
        ))}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Register Daily Staff">
        <form onSubmit={handleAdd} className="space-y-3">
          <input
            required
            placeholder="Full Name"
            value={form.fullName}
            onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <input
            required
            placeholder="Phone Number"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <select
            value={form.role}
            onChange={(e) => setForm({ ...form, role: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          >
            <option value="maid">Maid</option>
            <option value="cook">Cook</option>
            <option value="driver">Driver</option>
            <option value="gardener">Gardener</option>
            <option value="milkman">Milkman</option>
            <option value="newspaper">Newspaper</option>
          </select>
          <input
            placeholder="Assigned Flats (comma separated, e.g., A-101, A-102)"
            value={form.assignedUnits}
            onChange={(e) => setForm({ ...form, assignedUnits: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
          >
            Register Staff Member
          </button>
        </form>
      </Modal>
    </div>
  );
}
