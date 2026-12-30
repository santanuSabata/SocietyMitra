import { useEffect, useState } from 'react';
import { CalendarDays, Users, Clock, XCircle } from 'lucide-react';
import { api, formatDate, formatINR, getApiError } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { StatusBadge } from '../../components/StatusBadge';
import { Modal } from '../../components/Modal';

interface Amenity {
  id: number;
  name: string;
  description: string | null;
  location: string | null;
  capacity: number;
  hourlyRate: string;
  dailyRate: string;
  openTime: string;
  closeTime: string;
  bookingMode: string;
}

interface Booking {
  id: number;
  amenityName: string;
  flatNumber: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  amount: string;
  status: string;
  purpose: string | null;
}

export function AmenitiesPage() {
  const { notify } = useToast();
  const [amenities, setAmenities] = useState<Amenity[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [selected, setSelected] = useState<Amenity | null>(null);
  const [form, setForm] = useState({
    bookingDate: new Date().toISOString().split('T')[0],
    startTime: '18:00',
    endTime: '20:00',
    slotType: 'hourly',
    purpose: '',
  });

  const load = async () => {
    try {
      const [a, b] = await Promise.all([
        api.get('/amenities'),
        api.get('/amenities/bookings'),
      ]);
      setAmenities(a.data.amenities);
      setBookings(b.data.bookings);
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    try {
      await api.post('/amenities/bookings', {
        amenityId: selected.id,
        ...form,
      });
      notify(`${selected.name} booked successfully!`);
      setSelected(null);
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleCancel = async (id: number) => {
    try {
      await api.patch(`/amenities/bookings/${id}/cancel`);
      notify('Booking cancelled');
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
          Amenity & Facility Booking
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Reserve society facilities with automatic time-slot conflict prevention.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {amenities.map((a) => (
          <div
            key={a.id}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex flex-col justify-between"
          >
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">{a.name}</h3>
              <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                {a.location}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-2">{a.description}</p>
              <div className="mt-4 flex flex-wrap gap-3 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <Users className="w-3.5 h-3.5" /> Up to {a.capacity}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" /> {a.openTime}–{a.closeTime}
                </span>
              </div>
              <p className="mt-3 text-sm font-bold text-slate-900 dark:text-white">
                {Number(a.hourlyRate) > 0 && `${formatINR(a.hourlyRate)}/hr `}
                {Number(a.dailyRate) > 0 && `• ${formatINR(a.dailyRate)}/day`}
              </p>
            </div>
            <button
              onClick={() => {
                setSelected(a);
                setForm((p) => ({
                  ...p,
                  slotType: a.bookingMode === 'daily' ? 'daily' : 'hourly',
                }));
              }}
              className="mt-4 w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              <CalendarDays className="w-4 h-4" /> Book Slot
            </button>
          </div>
        ))}
      </div>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm">
        <h2 className="text-base font-bold mb-4">Bookings ({bookings.length})</h2>
        {/* Mobile Card View */}
        <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800 -mx-4">
          {bookings.map((b) => (
            <div key={b.id} className="px-4 py-3.5 space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-sm">{b.amenityName}</p>
                  <p className="text-xs text-slate-500">
                    Flat {b.flatNumber} • {formatDate(b.bookingDate)} ({b.startTime}–{b.endTime})
                  </p>
                </div>
                <StatusBadge status={b.status} />
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold tabular-nums">{formatINR(b.amount)}</span>
                {b.status === 'confirmed' && (
                  <button
                    onClick={() => handleCancel(b.id)}
                    className="inline-flex items-center gap-1 text-rose-600 font-medium"
                  >
                    <XCircle className="w-3.5 h-3.5" /> Cancel
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Amenity</th>
                <th className="px-4 py-3">Flat</th>
                <th className="px-4 py-3">Date & Slot</th>
                <th className="px-4 py-3">Purpose</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {bookings.map((b) => (
                <tr key={b.id}>
                  <td className="px-4 py-3 font-semibold">{b.amenityName}</td>
                  <td className="px-4 py-3">{b.flatNumber}</td>
                  <td className="px-4 py-3 text-xs">
                    {formatDate(b.bookingDate)} ({b.startTime}–{b.endTime})
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">{b.purpose || '—'}</td>
                  <td className="px-4 py-3 font-bold tabular-nums">{formatINR(b.amount)}</td>
                  <td className="px-4 py-3"><StatusBadge status={b.status} /></td>
                  <td className="px-4 py-3 text-right">
                    {b.status === 'confirmed' && (
                      <button
                        onClick={() => handleCancel(b.id)}
                        className="inline-flex items-center gap-1 text-xs text-rose-600 hover:underline"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Cancel
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <Modal open={Boolean(selected)} onClose={() => setSelected(null)} title={`Book ${selected?.name || ''}`}>
        {selected && (
          <form onSubmit={handleBook} className="space-y-3">
            <input
              type="date"
              required
              value={form.bookingDate}
              onChange={(e) => setForm({ ...form, bookingDate: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            {selected.bookingMode === 'both' && (
              <select
                value={form.slotType}
                onChange={(e) => setForm({ ...form, slotType: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                <option value="hourly">Hourly ({formatINR(selected.hourlyRate)}/hr)</option>
                <option value="daily">Full Day ({formatINR(selected.dailyRate)}/day)</option>
              </select>
            )}
            <div className="grid grid-cols-2 gap-3">
              <input
                type="time"
                required
                value={form.startTime}
                onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
              <input
                type="time"
                required
                value={form.endTime}
                onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <input
              placeholder="Purpose (e.g., Family gathering)"
              value={form.purpose}
              onChange={(e) => setForm({ ...form, purpose: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
            >
              Confirm Booking
            </button>
          </form>
        )}
      </Modal>
    </div>
  );
}
