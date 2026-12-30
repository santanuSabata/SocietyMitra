import { useEffect, useState } from 'react';
import { CarFront, Zap, Bike, Clock, AlertTriangle, RefreshCw, LogOut, Plus } from 'lucide-react';
import { api, formatDateTime, formatINR, getApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { StatusBadge } from '../../components/StatusBadge';
import { Modal } from '../../components/Modal';

interface ParkingSlot {
  id: number;
  slotCode: string;
  zone: 'A' | 'B' | 'C' | 'V';
  label: string;
  slotType: string;
  flatNumber: string | null;
  status: string;
  hourlyRate: string;
  freeWindowMinutes: number;
  activeSession: {
    id: number;
    vehiclePlate: string;
    vehicleType: string;
    ticketCode: string;
    entryTime: string;
    feeAmount: string;
    paymentStatus: string;
    status: string;
  } | null;
}

const zoneMeta: Record<string, { title: string; desc: string; icon: typeof CarFront }> = {
  A: { title: 'Zone A — Resident Covered Parking', desc: 'Dedicated covered bays linked to flats', icon: CarFront },
  B: { title: 'Zone B — EV Charging Bays', desc: '7.4kW AC fast-charging bays', icon: Zap },
  C: { title: 'Zone C — Two-Wheeler Parking', desc: 'Scooters & motorcycles', icon: Bike },
  V: { title: 'Zone V — Visitor & Delivery Parking', desc: 'Free first 2 hrs, ₹30/hr overtime', icon: Clock },
};

export function LiveParkingMapPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [slots, setSlots] = useState<ParkingSlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedSlot, setSelectedSlot] = useState<ParkingSlot | null>(null);
  const [assignForm, setAssignForm] = useState({ vehiclePlate: '', vehicleType: 'car', notes: '' });
  const canManage = user?.role === 'admin' || user?.role === 'gatekeeper';

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get<{ slots: ParkingSlot[] }>('/parking/map');
      setSlots(data.slots);
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleOverstayCheck = async () => {
    try {
      const { data } = await api.post('/parking/check-overstays');
      notify(`Checked ${data.checked} active sessions. ${data.newlyFlagged} newly flagged.`);
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSlot) return;
    try {
      await api.post('/parking/sessions', {
        slotId: selectedSlot.id,
        vehiclePlate: assignForm.vehiclePlate,
        vehicleType: assignForm.vehicleType,
        notes: assignForm.notes,
      });
      notify(`Vehicle assigned to ${selectedSlot.slotCode}`);
      setSelectedSlot(null);
      setAssignForm({ vehiclePlate: '', vehicleType: 'car', notes: '' });
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleCloseSession = async (sessionId: number, slotCode: string) => {
    try {
      const { data } = await api.patch(`/parking/sessions/${sessionId}/close`);
      notify(
        `Slot ${slotCode} released. Duration: ${data.minutesParked}m • Fee: ${formatINR(data.calculatedFee)}`
      );
      setSelectedSlot(null);
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const stats = {
    total: slots.length,
    available: slots.filter((s) => s.status === 'available').length,
    occupied: slots.filter((s) => s.status === 'occupied').length,
    overstay: slots.filter((s) => s.activeSession?.status === 'overstay').length,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Live Parking Map</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Real-time bay occupancy across Resident, EV, Two-Wheeler & Visitor zones.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {canManage && (
            <button
              onClick={handleOverstayCheck}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-600 text-white text-sm font-medium hover:bg-amber-700"
            >
              <AlertTriangle className="w-4 h-4" />
              Run Overstay Check
            </button>
          )}
          <button
            onClick={load}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RefreshCw className="w-4 h-4" />
            Refresh
          </button>
        </div>
      </div>

      {/* Summary pills */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Total Bays', value: stats.total, cls: 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800' },
          { label: 'Available', value: stats.available, cls: 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300' },
          { label: 'Occupied', value: stats.occupied, cls: 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300' },
          { label: 'Overstay Alerts', value: stats.overstay, cls: 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300' },
        ].map((item) => (
          <div key={item.label} className={`rounded-2xl border p-4 ${item.cls}`}>
            <p className="text-xs font-medium opacity-80">{item.label}</p>
            <p className="text-2xl font-bold tabular-nums mt-1">{item.value}</p>
          </div>
        ))}
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-44 rounded-2xl bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          {(['V', 'B', 'A', 'C'] as const).map((zone) => {
            const zoneSlots = slots.filter((s) => s.zone === zone);
            const meta = zoneMeta[zone];
            const Icon = meta.icon;
            return (
              <section
                key={zone}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm"
              >
                <div className="flex items-center gap-3 mb-4">
                  <div className="p-2 rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">{meta.title}</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{meta.desc}</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  {zoneSlots.map((slot) => {
                    const isOverstay = slot.activeSession?.status === 'overstay';
                    const cardTone = isOverstay
                      ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 ring-2 ring-amber-400/50'
                      : slot.status === 'available'
                      ? 'border-emerald-300 bg-emerald-50/60 dark:border-emerald-800 dark:bg-emerald-950/30 hover:border-emerald-500'
                      : slot.status === 'occupied'
                      ? 'border-rose-300 bg-rose-50/60 dark:border-rose-800 dark:bg-rose-950/30'
                      : slot.status === 'reserved'
                      ? 'border-sky-300 bg-sky-50/60 dark:border-sky-800 dark:bg-sky-950/30'
                      : 'border-purple-300 bg-purple-50/60 dark:border-purple-800 dark:bg-purple-950/30';

                    return (
                      <button
                        key={slot.id}
                        type="button"
                        onClick={() => setSelectedSlot(slot)}
                        className={`text-left rounded-2xl border p-3.5 transition-all hover:shadow-md ${cardTone}`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono font-bold text-sm text-slate-900 dark:text-white">
                            {slot.slotCode}
                          </span>
                          {isOverstay && <AlertTriangle className="w-4 h-4 text-amber-600" />}
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 truncate">
                          {slot.flatNumber ? `Flat ${slot.flatNumber}` : slot.label}
                        </p>
                        {slot.activeSession ? (
                          <div className="mt-2 pt-2 border-t border-slate-300/60 dark:border-slate-700/60">
                            <p className="font-mono text-[11px] font-semibold text-slate-900 dark:text-white truncate">
                              {slot.activeSession.vehiclePlate}
                            </p>
                            <div className="flex items-center justify-between mt-1">
                              <StatusBadge status={slot.activeSession.status} />
                            </div>
                          </div>
                        ) : (
                          <div className="mt-3">
                            <StatusBadge status={slot.status} />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Slot Detail / Action Modal */}
      <Modal
        open={Boolean(selectedSlot)}
        onClose={() => setSelectedSlot(null)}
        title={`Parking Bay ${selectedSlot?.slotCode || ''}`}
        subtitle={selectedSlot?.label}
      >
        {selectedSlot && (
          <div className="space-y-4">
            <div className="flex items-center justify-between text-sm p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60">
              <span>Status</span>
              <StatusBadge status={selectedSlot.activeSession?.status || selectedSlot.status} />
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                <p className="text-slate-500">Free Window</p>
                <p className="font-semibold mt-0.5">{selectedSlot.freeWindowMinutes} mins</p>
              </div>
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                <p className="text-slate-500">Overtime Rate</p>
                <p className="font-semibold mt-0.5">{formatINR(selectedSlot.hourlyRate)} / hr</p>
              </div>
            </div>

            {selectedSlot.activeSession ? (
              <div className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-700 p-4">
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">Ticket Code</span>
                  <span className="font-mono font-semibold">{selectedSlot.activeSession.ticketCode}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">Vehicle Plate</span>
                  <span className="font-mono font-bold">{selectedSlot.activeSession.vehiclePlate}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">Entered At</span>
                  <span>{formatDateTime(selectedSlot.activeSession.entryTime)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">Accrued Fee</span>
                  <span className="font-bold text-emerald-700 dark:text-emerald-400">
                    {formatINR(selectedSlot.activeSession.feeAmount)}
                  </span>
                </div>
                {canManage && (
                  <button
                    onClick={() => handleCloseSession(selectedSlot.activeSession!.id, selectedSlot.slotCode)}
                    className="w-full mt-2 inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold"
                  >
                    <LogOut className="w-4 h-4" />
                    Check-Out Vehicle & Release Slot
                  </button>
                )}
              </div>
            ) : canManage && selectedSlot.status !== 'maintenance' ? (
              <form onSubmit={handleAssign} className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <h4 className="text-sm font-semibold flex items-center gap-1.5">
                  <Plus className="w-4 h-4 text-emerald-600" />
                  Assign Vehicle to {selectedSlot.slotCode}
                </h4>
                <input
                  required
                  placeholder="Vehicle Plate (e.g., MH 12 AB 9900)"
                  value={assignForm.vehiclePlate}
                  onChange={(e) => setAssignForm({ ...assignForm, vehiclePlate: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono uppercase"
                />
                <select
                  value={assignForm.vehicleType}
                  onChange={(e) => setAssignForm({ ...assignForm, vehicleType: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="car">Car</option>
                  <option value="two_wheeler">Two-Wheeler</option>
                  <option value="ev">Electric Vehicle (EV)</option>
                </select>
                <input
                  placeholder="Notes (optional)"
                  value={assignForm.notes}
                  onChange={(e) => setAssignForm({ ...assignForm, notes: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
                >
                  Issue Digital Parking Ticket
                </button>
              </form>
            ) : (
              <p className="text-xs text-slate-500 text-center py-2">
                This slot is currently {selectedSlot.status}.
              </p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
