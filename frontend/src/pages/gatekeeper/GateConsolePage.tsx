import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldCheck,
  KeyRound,
  UserPlus,
  Ban,
  LogOut,
  DoorOpen,
  DoorClosed,
  AlertTriangle,
  ScanLine,
  CarFront,
  ArrowRight,
} from 'lucide-react';
import { api, formatDateTime, formatINR, getApiError } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { StatusBadge } from '../../components/StatusBadge';
import { Modal } from '../../components/Modal';
import { CameraCapture } from '../../components/CameraCapture';

interface Unit {
  id: number;
  flatNumber: string;
}
interface ParkingSlot {
  id: number;
  slotCode: string;
  zone: string;
  status: string;
}
interface VisitorLog {
  id: number;
  visitorName: string;
  visitorPhone: string;
  flatNumber: string;
  purpose: string;
  vehiclePlate: string | null;
  photoUrl: string | null;
  parkingSlotCode: string | null;
  entryTime: string;
  status: string;
}

interface CheckedInvite {
  id: number;
  passCode: string;
  visitorName: string;
  visitorPhone: string | null;
  flatNumber: string;
  purpose: string;
  vehiclePlate: string | null;
  inviteType: string;
  validUntil: string;
}

export function GateConsolePage() {
  const { notify } = useToast();
  const [otp, setOtp] = useState('');
  const [otpSlotId, setOtpSlotId] = useState('');
  const [checkingOtp, setCheckingOtp] = useState(false);
  const [checkedInvite, setCheckedInvite] = useState<CheckedInvite | null>(null);
  const [otpPhoto, setOtpPhoto] = useState<File | null>(null);
  const [validatingOtp, setValidatingOtp] = useState(false);
  const [units, setUnits] = useState<Unit[]>([]);
  const [slots, setSlots] = useState<ParkingSlot[]>([]);
  const [insideVisitors, setInsideVisitors] = useState<VisitorLog[]>([]);
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [denyOpen, setDenyOpen] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);

  const [walkIn, setWalkIn] = useState({
    unitId: '',
    visitorName: '',
    visitorPhone: '',
    purpose: 'guest',
    vehiclePlate: '',
    vehicleType: 'car',
    parkingSlotId: '',
    notes: '',
  });
  const [denyForm, setDenyForm] = useState({
    unitId: '',
    visitorName: '',
    visitorPhone: '',
    purpose: 'vendor',
    denialReason: '',
  });
  const [carInput, setCarInput] = useState('');
  const [carScanning, setCarScanning] = useState(false);
  const [carResult, setCarResult] = useState<{
    decision: 'ENTRY_ALLOWED' | 'EXIT_ALLOWED' | 'DENIED';
    barrier: string;
    message: string;
    slotCode?: string;
    durationMinutes?: number;
    fee?: number;
  } | null>(null);

  const load = async () => {
    try {
      const [u, p, v] = await Promise.all([
        api.get('/units'),
        api.get('/parking/map'),
        api.get('/gate/visitors?status=inside'),
      ]);
      const nextUnits: Unit[] = Array.isArray(u.data?.units) ? u.data.units : [];
      const nextSlots: ParkingSlot[] = Array.isArray(p.data?.slots) ? p.data.slots : [];
      const nextLogs: VisitorLog[] = Array.isArray(v.data?.logs)
        ? v.data.logs
        : Array.isArray(v.data?.visitors)
        ? v.data.visitors
        : [];
      setUnits(nextUnits);
      setSlots(nextSlots);
      setInsideVisitors(nextLogs);
      if (nextUnits[0] && !walkIn.unitId) {
        setWalkIn((prev) => ({ ...prev, unitId: String(nextUnits[0].id) }));
        setDenyForm((prev) => ({ ...prev, unitId: String(nextUnits[0].id) }));
      }
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const availableVisitorSlots = slots.filter((s) => s.zone === 'V' && s.status === 'available');

  // Step 1: Check OTP before capturing photo
  const handleCheckOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (otp.trim().length !== 6) {
      notify('Enter a valid 6-digit OTP code.', 'error');
      return;
    }
    setCheckingOtp(true);
    try {
      const { data } = await api.post<{ invite: CheckedInvite }>('/gate/check-otp', {
        passCode: otp.trim(),
      });
      setCheckedInvite(data.invite);
      setOtpPhoto(null);
      notify(`OTP found for ${data.invite.visitorName} (Flat ${data.invite.flatNumber}). Now capture visitor photo.`, 'info');
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setCheckingOtp(false);
    }
  };

  // Step 2: Validate OTP & check in after capturing visitor photo
  const handleConfirmOtpCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkedInvite) return;
    if (!otpPhoto) {
      notify('Please capture visitor photo from device camera before validating entry.', 'error');
      return;
    }
    setValidatingOtp(true);
    try {
      const fd = new FormData();
      fd.append('passCode', checkedInvite.passCode);
      if (otpSlotId) fd.append('parkingSlotId', otpSlotId);
      fd.append('photo', otpPhoto);

      const { data } = await api.post('/gate/verify-otp', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      notify(`Validated! ${checkedInvite.visitorName} checked in for Flat ${data.flatNumber}.`);
      setCheckedInvite(null);
      setOtpPhoto(null);
      setOtp('');
      setOtpSlotId('');
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setValidatingOtp(false);
    }
  };

  const handleWalkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const fd = new FormData();
      Object.entries(walkIn).forEach(([k, v]) => {
        if (v) fd.append(k, String(v));
      });
      if (photo) fd.append('photo', photo);
      const { data } = await api.post('/gate/visitors/walk-in', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      notify(
        `Walk-in checked in!${data.parkingTicket ? ` Parking ticket: ${data.parkingTicket}` : ''}`
      );
      setWalkInOpen(false);
      setPhoto(null);
      setWalkIn((p) => ({
        ...p,
        visitorName: '',
        visitorPhone: '',
        vehiclePlate: '',
        parkingSlotId: '',
        notes: '',
      }));
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleDeny = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/gate/visitors/deny', {
        ...denyForm,
        unitId: Number(denyForm.unitId),
      });
      notify('Denied entry logged to security audit trail.', 'info');
      setDenyOpen(false);
      setDenyForm((p) => ({ ...p, visitorName: '', visitorPhone: '', denialReason: '' }));
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleCheckOut = async (id: number, name: string) => {
    try {
      const { data } = await api.patch(`/gate/visitors/${id}/checkout`);
      notify(
        `${name} checked out.${data.parkingFee > 0 ? ` Collected parking fee: ${formatINR(data.parkingFee)}` : ''}`
      );
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleBarrier = async (gateName: string, action: 'opened' | 'closed') => {
    try {
      await api.post('/gate/events', { gateName, action });
      notify(`${gateName} ${action}`, 'info');
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleQuickCarScan = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = carInput.trim();
    if (!val) return;
    setCarScanning(true);
    try {
      const body = val.startsWith('{') ? { qrPayload: val, direction: 'auto' } : { plate: val, direction: 'auto' };
      const { data } = await api.post('/gate/car-qr/scan', body);
      setCarResult({
        decision: data.decision,
        barrier: data.barrier,
        message: data.message,
        slotCode: data.slot?.slotCode,
        durationMinutes: data.durationMinutes,
        fee: data.fee,
      });
      notify(data.message, 'success');
      setCarInput('');
      load();
    } catch (err: unknown) {
      const axiosErr = err as { response?: { status?: number; data?: { decision?: 'DENIED'; barrier?: string; message?: string } } };
      if (axiosErr?.response?.status === 403 && axiosErr.response.data?.decision === 'DENIED') {
        setCarResult({
          decision: 'DENIED',
          barrier: axiosErr.response.data.barrier || 'Barrier LOCKED',
          message: axiosErr.response.data.message || 'Access denied.',
        });
        notify(axiosErr.response.data.message || 'Access denied.', 'error');
      } else {
        notify(getApiError(err), 'error');
      }
    } finally {
      setCarScanning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
            Security Tablet Mode
          </p>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-7 h-7 text-emerald-600" />
            Gatekeeper Console
          </h1>
        </div>
        <div className="flex w-full sm:w-auto gap-2">
          <button
            onClick={() => handleBarrier('Main Entry', 'opened')}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-2 rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300 text-xs font-semibold"
          >
            <DoorOpen className="w-4 h-4" /> Open Entry
          </button>
          <button
            onClick={() => handleBarrier('Main Exit', 'closed')}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-2 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 text-xs font-semibold"
          >
            <DoorClosed className="w-4 h-4" /> Close Exit
          </button>
        </div>
      </div>

      {/* Big Tablet Action Cards */}
      <div className="grid gap-5 lg:grid-cols-3">
        {/* Verify 6-Digit OTP (Step 1: Check OTP → Step 2: Photo → Validate) */}
        <form
          onSubmit={handleCheckOtp}
          className="lg:col-span-2 bg-white dark:bg-slate-900 border-2 border-emerald-500/40 rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-sm space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300">
              <KeyRound className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold">Verify 6-Digit Gate Pass OTP</h2>
              <p className="text-xs text-slate-500">
                Step 1: Check OTP → Step 2: Capture camera photo → Validate entry. Demo OTP:{' '}
                <strong className="font-mono">482910</strong>
              </p>
            </div>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <input
              required
              maxLength={6}
              inputMode="numeric"
              placeholder="Enter 6-digit OTP"
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
              className="sm:col-span-1 px-4 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono text-xl font-bold tracking-[0.25em] text-center focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <select
              value={otpSlotId}
              onChange={(e) => setOtpSlotId(e.target.value)}
              className="px-3 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="">No parking slot needed</option>
              {availableVisitorSlots.map((s) => (
                <option key={s.id} value={s.id}>
                  Assign Zone V — {s.slotCode}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={checkingOtp}
              className="py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-sm disabled:opacity-60"
            >
              {checkingOtp ? 'Checking...' : 'Check OTP & Capture Photo'}
            </button>
          </div>
        </form>

        {/* Walk-in, Deny & Car QR shortcuts */}
        <div className="grid grid-cols-2 lg:grid-cols-1 gap-3">
          <Link
            to="/car-gate"
            className="col-span-2 lg:col-span-1 flex items-center justify-center gap-2.5 p-4 rounded-2xl sm:rounded-3xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm sm:text-base shadow-sm transition-colors min-h-[60px]"
          >
            <ScanLine className="w-5 h-5 sm:w-6 sm:h-6" />
            <span>Open Car QR Gate Scanner</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
          <button
            onClick={() => setWalkInOpen(true)}
            className="flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-3 p-4 rounded-2xl sm:rounded-3xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-sm sm:text-base shadow-sm transition-colors min-h-[68px]"
          >
            <UserPlus className="w-5 h-5 sm:w-6 sm:h-6" />
            <span>Walk-In Visitor</span>
          </button>
          <button
            onClick={() => setDenyOpen(true)}
            className="flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-3 p-4 rounded-2xl sm:rounded-3xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm sm:text-base shadow-sm transition-colors min-h-[68px]"
          >
            <Ban className="w-5 h-5 sm:w-6 sm:h-6" />
            <span>Denied Entry</span>
          </button>
        </div>
      </div>

      {/* Inline Automated Car QR / Plate Barrier Bar */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
              <CarFront className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Car QR Code Boom Barrier (Quick Entry / Exit)
              </h2>
              <p className="text-xs text-slate-500">
                Paste a signed QR payload or type a vehicle plate (e.g., <strong className="font-mono">MH 12 AB 1024</strong>) — or open the full camera scanner.
              </p>
            </div>
          </div>
          <Link
            to="/car-gate"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 text-xs font-semibold"
          >
            <ScanLine className="w-4 h-4" /> Full Camera Scanner
          </Link>
        </div>

        <form onSubmit={handleQuickCarScan} className="flex flex-col sm:flex-row gap-2">
          <input
            value={carInput}
            onChange={(e) => setCarInput(e.target.value)}
            placeholder="Scan / paste Car QR JSON or enter Plate (MH 12 AB 1024)"
            className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <button
            type="submit"
            disabled={carScanning}
            className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-60 shrink-0"
          >
            {carScanning ? 'Checking...' : 'Auto Open Barrier'}
          </button>
        </form>

        {carResult && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs sm:text-sm flex flex-wrap items-center justify-between gap-2 ${
              carResult.decision === 'ENTRY_ALLOWED'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200'
                : carResult.decision === 'EXIT_ALLOWED'
                ? 'bg-sky-50 border-sky-300 text-sky-900 dark:bg-sky-950/40 dark:border-sky-800 dark:text-sky-200'
                : 'bg-rose-50 border-rose-300 text-rose-900 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-200'
            }`}
          >
            <div>
              <span className="font-bold uppercase mr-2">{carResult.barrier}:</span>
              <span>{carResult.message}</span>
            </div>
            {(carResult.slotCode || carResult.durationMinutes !== undefined) && (
              <span className="font-mono text-xs font-semibold">
                {carResult.slotCode ? `Bay ${carResult.slotCode}` : ''}
                {carResult.durationMinutes !== undefined
                  ? ` ${carResult.durationMinutes}m • ${formatINR(carResult.fee || 0)}`
                  : ''}
              </span>
            )}
          </div>
        )}
      </section>

      {/* Currently Inside Society */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold flex items-center gap-2">
            Currently Inside Society ({insideVisitors.length})
          </h2>
          <span className="text-xs text-slate-500">
            Free visitor bays: <strong>{availableVisitorSlots.length}</strong>
          </span>
        </div>

        {insideVisitors.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">No visitors currently inside.</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {insideVisitors.map((v) => {
              const mins = Math.floor((Date.now() - new Date(v.entryTime).getTime()) / 60000);
              const isOverstay = mins > 120;
              return (
                <div
                  key={v.id}
                  className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isOverstay
                      ? 'border-amber-400 bg-amber-50/50 dark:bg-amber-950/20'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {v.photoUrl && (
                      <img
                        src={v.photoUrl}
                        alt={v.visitorName}
                        className="w-12 h-12 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm truncate">{v.visitorName}</span>
                      <StatusBadge status={isOverstay ? 'overstay' : 'inside'} />
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5 capitalize">
                      Flat <strong>{v.flatNumber}</strong> • {v.purpose} • {v.visitorPhone}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
                      {isOverstay && <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />}
                      Entered {formatDateTime(v.entryTime)} ({mins}m)
                      {v.parkingSlotCode && ` • Slot ${v.parkingSlotCode}`}
                    </p>
                    </div>
                  </div>
                  <button
                    onClick={() => handleCheckOut(v.id, v.visitorName)}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl bg-slate-900 hover:bg-rose-600 text-white text-xs font-semibold shrink-0 transition-colors"
                  >
                    <LogOut className="w-4 h-4" /> Exit
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Step 2 Modal: OTP Camera Photo Capture & Final Validation */}
      <Modal
        open={Boolean(checkedInvite)}
        onClose={() => {
          setCheckedInvite(null);
          setOtpPhoto(null);
        }}
        title="Step 2: Capture Photo to Validate OTP"
        subtitle={
          checkedInvite
            ? `OTP ${checkedInvite.passCode} • Flat ${checkedInvite.flatNumber}`
            : ''
        }
      >
        {checkedInvite && (
          <form onSubmit={handleConfirmOtpCheckIn} className="space-y-4">
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/25 p-4 space-y-1 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-900 dark:text-white">
                  {checkedInvite.visitorName}
                </span>
                <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-600 text-white">
                  {checkedInvite.passCode}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 capitalize">
                Flat <strong>{checkedInvite.flatNumber}</strong> • {checkedInvite.purpose} •{' '}
                {checkedInvite.inviteType.replace('_', ' ')}
              </p>
              <p className="text-xs text-slate-500">
                Phone: {checkedInvite.visitorPhone || 'Pre-approved'}
                {checkedInvite.vehiclePlate ? ` • Vehicle: ${checkedInvite.vehiclePlate}` : ''}
              </p>
              <p className="text-[11px] text-slate-500">
                Valid until: {formatDateTime(checkedInvite.validUntil)}
              </p>
            </div>

            <select
              value={otpSlotId}
              onChange={(e) => setOtpSlotId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="">No parking slot needed</option>
              {availableVisitorSlots.map((s) => (
                <option key={s.id} value={s.id}>
                  Assign Zone V — {s.slotCode}
                </option>
              ))}
            </select>

            <CameraCapture value={otpPhoto} onChange={setOtpPhoto} />

            <button
              type="submit"
              disabled={!otpPhoto || validatingOtp}
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {validatingOtp
                ? 'Validating Entry...'
                : otpPhoto
                ? 'Validate OTP & Allow Entry'
                : 'Capture Visitor Photo to Validate'}
            </button>
          </form>
        )}
      </Modal>

      {/* Walk-In Modal */}
      <Modal
        open={walkInOpen}
        onClose={() => {
          setWalkInOpen(false);
          setPhoto(null);
        }}
        title="Walk-In Visitor Check-In"
      >
        <form onSubmit={handleWalkIn} className="space-y-3">
          <select
            required
            value={walkIn.unitId}
            onChange={(e) => setWalkIn({ ...walkIn, unitId: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          >
            {units.map((u) => (
              <option key={u.id} value={u.id}>Flat {u.flatNumber}</option>
            ))}
          </select>
          <input
            required
            placeholder="Visitor Full Name"
            value={walkIn.visitorName}
            onChange={(e) => setWalkIn({ ...walkIn, visitorName: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <input
            required
            placeholder="Phone Number"
            value={walkIn.visitorPhone}
            onChange={(e) => setWalkIn({ ...walkIn, visitorPhone: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <div className="grid grid-cols-2 gap-3">
            <select
              value={walkIn.purpose}
              onChange={(e) => setWalkIn({ ...walkIn, purpose: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="guest">Guest</option>
              <option value="delivery">Delivery</option>
              <option value="cab">Cab</option>
              <option value="vendor">Vendor</option>
            </select>
            <input
              placeholder="Vehicle Plate (optional)"
              value={walkIn.vehiclePlate}
              onChange={(e) => setWalkIn({ ...walkIn, vehiclePlate: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono uppercase"
            />
          </div>
          <select
            value={walkIn.parkingSlotId}
            onChange={(e) => setWalkIn({ ...walkIn, parkingSlotId: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          >
            <option value="">No parking slot required</option>
            {availableVisitorSlots.map((s) => (
              <option key={s.id} value={s.id}>Assign Zone V — {s.slotCode}</option>
            ))}
          </select>
          <CameraCapture value={photo} onChange={setPhoto} />
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold"
          >
            Check-In Visitor
          </button>
        </form>
      </Modal>

      {/* Deny Modal */}
      <Modal open={denyOpen} onClose={() => setDenyOpen(false)} title="Log Denied Entry">
        <form onSubmit={handleDeny} className="space-y-3">
          <select
            required
            value={denyForm.unitId}
            onChange={(e) => setDenyForm({ ...denyForm, unitId: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          >
            {units.map((u) => (
              <option key={u.id} value={u.id}>Flat {u.flatNumber}</option>
            ))}
          </select>
          <input
            required
            placeholder="Visitor Name"
            value={denyForm.visitorName}
            onChange={(e) => setDenyForm({ ...denyForm, visitorName: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <input
            required
            placeholder="Phone Number"
            value={denyForm.visitorPhone}
            onChange={(e) => setDenyForm({ ...denyForm, visitorPhone: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <textarea
            required
            rows={3}
            placeholder="Reason for denying entry..."
            value={denyForm.denialReason}
            onChange={(e) => setDenyForm({ ...denyForm, denialReason: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold"
          >
            Record Denied Entry
          </button>
        </form>
      </Modal>
    </div>
  );
}
