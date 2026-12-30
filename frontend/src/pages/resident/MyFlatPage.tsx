import { useEffect, useState } from 'react';
import { Home, CarFront, Users, UserCheck, Plus, Trash2, QrCode } from 'lucide-react';
import { api, formatINR, getApiError } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { StatusBadge } from '../../components/StatusBadge';
import { Modal } from '../../components/Modal';
import { VehicleQrModal } from '../../components/VehicleQrModal';

interface MyFlatData {
  unit: {
    id: number;
    flatNumber: string;
    floor: number;
    areaSqft: number;
    bhkType: string;
    occupancyStatus: string;
    intercomExt: string | null;
    monthlyParkingFee: string;
    towerName: string;
  } | null;
  residents: { id: number; fullName: string; relation: string; phone: string }[];
  vehicles: {
    id: number;
    vehicleType: string;
    registrationNumber: string;
    makeModel: string;
    color: string | null;
    stickerTag: string | null;
  }[];
  staff: { id: number; fullName: string; role: string; phone: string; passCode: string }[];
}

export function MyFlatPage() {
  const { notify } = useToast();
  const [data, setData] = useState<MyFlatData | null>(null);
  const [open, setOpen] = useState(false);
  const [qrVehicleId, setQrVehicleId] = useState<number | null>(null);
  const [vForm, setVForm] = useState({
    vehicleType: 'car',
    registrationNumber: '',
    makeModel: '',
    color: '',
  });

  const load = async () => {
    try {
      const res = await api.get<MyFlatData>('/units/my-flat');
      setData(res.data);
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data?.unit) return;
    try {
      await api.post('/vehicles', {
        ...vForm,
        unitId: data.unit.id,
      });
      notify('Vehicle registered!');
      setOpen(false);
      setVForm({ vehicleType: 'car', registrationNumber: '', makeModel: '', color: '' });
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleDeleteVehicle = async (id: number) => {
    try {
      await api.delete(`/vehicles/${id}`);
      notify('Vehicle removed');
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  if (!data?.unit) {
    return <p className="text-sm text-slate-500">No flat linked to your account yet.</p>;
  }

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-2xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
            <Home className="w-7 h-7" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                Flat {data.unit.flatNumber}
              </h1>
              <StatusBadge status={data.unit.occupancyStatus} />
            </div>
            <p className="text-sm text-slate-500 mt-0.5">
              {data.unit.towerName} • {data.unit.bhkType} • {data.unit.areaSqft} sq.ft • Intercom Ext{' '}
              <strong className="font-mono">{data.unit.intercomExt || '—'}</strong> • Monthly Parking{' '}
              {formatINR(data.unit.monthlyParkingFee)}
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Vehicles */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold flex items-center gap-2">
              <CarFront className="w-5 h-5 text-emerald-600" />
              My Vehicles ({data.vehicles.length})
            </h2>
            <button
              onClick={() => setOpen(true)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" /> Add Vehicle
            </button>
          </div>
          <div className="space-y-3">
            {data.vehicles.map((v) => (
              <div
                key={v.id}
                className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60"
              >
                <div>
                  <p className="font-mono font-bold text-sm">{v.registrationNumber}</p>
                  <p className="text-xs text-slate-500 capitalize">
                    {v.makeModel} • {v.vehicleType.replace('_', ' ')} {v.color ? `• ${v.color}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => setQrVehicleId(v.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                    title="View Car QR Windshield Pass"
                  >
                    <QrCode className="w-3.5 h-3.5" /> QR Pass
                  </button>
                  <button
                    onClick={() => handleDeleteVehicle(v.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600"
                    title="Remove vehicle"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Family Members */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
          <h2 className="text-base font-bold flex items-center gap-2 mb-4">
            <Users className="w-5 h-5 text-emerald-600" />
            Residents & Family ({data.residents.length})
          </h2>
          <div className="space-y-3">
            {data.residents.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60"
              >
                <div>
                  <p className="font-semibold text-sm">{r.fullName}</p>
                  <p className="text-xs text-slate-500 capitalize">{r.relation.replace('_', ' ')}</p>
                </div>
                <span className="font-mono text-xs text-slate-600 dark:text-slate-300">{r.phone}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Daily Staff */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
        <h2 className="text-base font-bold flex items-center gap-2 mb-4">
          <UserCheck className="w-5 h-5 text-emerald-600" />
          Assigned Daily Help / Domestic Staff ({data.staff.length})
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.staff.map((s) => (
            <div key={s.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-700">
              <div className="flex justify-between items-start">
                <div>
                  <p className="font-semibold text-sm">{s.fullName}</p>
                  <p className="text-xs text-slate-500 capitalize">{s.role}</p>
                </div>
                <span className="font-mono text-xs px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                  {s.passCode}
                </span>
              </div>
              <p className="text-xs font-mono text-slate-500 mt-2">{s.phone}</p>
            </div>
          ))}
        </div>
      </section>

      <Modal open={open} onClose={() => setOpen(false)} title="Register Flat Vehicle">
        <form onSubmit={handleAddVehicle} className="space-y-3">
          <select
            value={vForm.vehicleType}
            onChange={(e) => setVForm({ ...vForm, vehicleType: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          >
            <option value="car">Car</option>
            <option value="two_wheeler">Two-Wheeler</option>
            <option value="ev">Electric Vehicle (EV)</option>
          </select>
          <input
            required
            placeholder="Registration Number (e.g., MH 12 XY 1234)"
            value={vForm.registrationNumber}
            onChange={(e) => setVForm({ ...vForm, registrationNumber: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono uppercase"
          />
          <input
            required
            placeholder="Make & Model (e.g., Maruti Swift)"
            value={vForm.makeModel}
            onChange={(e) => setVForm({ ...vForm, makeModel: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <input
            placeholder="Color"
            value={vForm.color}
            onChange={(e) => setVForm({ ...vForm, color: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
          >
            Register Vehicle
          </button>
        </form>
      </Modal>

      <VehicleQrModal vehicleId={qrVehicleId} onClose={() => setQrVehicleId(null)} />
    </div>
  );
}
