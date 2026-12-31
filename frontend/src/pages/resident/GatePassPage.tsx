import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Camera,
  CameraOff,
  Upload,
  CarFront,
  CheckCircle2,
  ShieldAlert,
  QrCode,
  ArrowRight,
  RotateCcw,
  MapPin,
  Loader2,
  UserCheck,
} from 'lucide-react';
import { api, getApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  GATE_POSTERS,
  parseGatePosterInput,
  type GatePosterConfig,
  type GateQrAllotment,
} from '../../utils/gatePoster';

interface RegisteredVehicle {
  id: number;
  flatNumber: string;
  vehicleType: string;
  registrationNumber: string;
  makeModel: string;
}

interface GateOpenResponse {
  allowed: boolean;
  decision: 'ENTRY_ALLOWED' | 'EXIT_ALLOWED' | 'DENIED' | 'INVALID';
  action?: 'entry' | 'exit';
  barrier: string;
  message: string;
  durationMinutes?: number;
  gate?: GatePosterConfig;
  vehicle?: RegisteredVehicle;
  slot?: {
    slotCode: string;
    floor: string | null;
    zone: string;
    label: string;
  } | null;
}

interface VerifyResponse {
  valid: boolean;
  reason?: string;
  loggedInEmail?: string;
  allotment?: GateQrAllotment;
  gate?: GatePosterConfig;
}

interface ScannedGateState {
  code: string;
  direction: 'auto' | 'entry' | 'exit';
  token: string;
  allottedEmail: string | null;
  name: string;
  location: string;
  accentHex: string;
}

export function GatePassPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const { notify } = useToast();

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastScanRef = useRef<number>(0);

  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scannedGate, setScannedGate] = useState<ScannedGateState | null>(null);

  const [verifyState, setVerifyState] = useState<'idle' | 'checking' | 'valid' | 'invalid'>('idle');
  const [verifyReason, setVerifyReason] = useState<string>('');
  const [verifiedAllotment, setVerifiedAllotment] = useState<GateQrAllotment | null>(null);
  const [verifiedEmail, setVerifiedEmail] = useState<string>('');

  const [vehicles, setVehicles] = useState<RegisteredVehicle[]>([]);
  const [manualPlate, setManualPlate] = useState('');
  const [opening, setOpening] = useState(false);
  const [openResult, setOpenResult] = useState<GateOpenResponse | null>(null);
  const [countdown, setCountdown] = useState(0);

  const verifyScannedGate = useCallback(async (gate: ScannedGateState) => {
    setVerifyState('checking');
    setVerifyReason('');
    setVerifiedAllotment(null);
    try {
      const { data } = await api.post<VerifyResponse>('/gate/poster/verify', {
        gateCode: gate.code,
        token: gate.token,
        allottedEmail: gate.allottedEmail,
      });
      setVerifiedEmail(data.loggedInEmail || user?.email || '');
      if (data.valid) {
        setVerifyState('valid');
        setVerifiedAllotment(data.allotment || null);
      } else {
        setVerifyState('invalid');
        const msg =
          data.reason ||
          `Invalid QR code — ${gate.code} QR is not allotted to your login (${data.loggedInEmail || user?.email || ''}).`;
        setVerifyReason(msg);
        notify(msg, 'error');
      }
    } catch (err) {
      setVerifyState('invalid');
      setVerifyReason(getApiError(err));
    }
  }, [notify, user?.email]);

  // Check if owner arrived via scanning the physical Gate Poster QR URL (or personal resident QR)
  useEffect(() => {
    const gateParam = searchParams.get('gate');
    if (gateParam) {
      const parsed = parseGatePosterInput(window.location.search.replace(/^\?/, ''));
      if (parsed?.config) {
        const nextGate: ScannedGateState = {
          code: parsed.config.code,
          direction: parsed.direction,
          token: parsed.token,
          allottedEmail: parsed.allottedEmail,
          name: parsed.config.name,
          location: parsed.config.location,
          accentHex: parsed.config.accentHex,
        };
        setScannedGate(nextGate);
        setOpenResult(null);
        verifyScannedGate(nextGate);
      } else {
        setScannedGate(null);
        setVerifyState('invalid');
        setVerifyReason('Invalid QR code — unrecognized gate poster.');
      }
    }
  }, [searchParams, verifyScannedGate]);

  // Load owner's registered vehicles (or society vehicles for admin/gatekeeper preview)
  useEffect(() => {
    let active = true;
    api
      .get<{ vehicles?: RegisteredVehicle[] }>('/units/my-flat')
      .then((res) => {
        if (active && Array.isArray(res.data?.vehicles)) {
          setVehicles(res.data.vehicles);
        }
      })
      .catch(() => {
        // Fallback silent
      });
    return () => {
      active = false;
      stopScanner();
    };
  }, []);

  // 10-second barrier auto-close countdown when gate opens
  useEffect(() => {
    if (!openResult?.allowed || countdown <= 0) return;
    const t = window.setTimeout(() => setCountdown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [openResult, countdown]);

  const stopScanner = async () => {
    if (scannerRef.current) {
      try {
        if (scannerRef.current.isScanning) await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch {
        // ignore cleanup error
      }
      scannerRef.current = null;
    }
    setScanning(false);
  };

  const handleDecodedPoster = async (rawText: string) => {
    const parsed = parseGatePosterInput(rawText);
    await stopScanner();
    setOpenResult(null);
    if (!parsed?.config) {
      setScannedGate(null);
      setVerifyState('invalid');
      setVerifyReason('Invalid QR code — this QR is not a valid SocietyMitra gate code.');
      notify('Invalid QR code — unrecognized gate poster.', 'error');
      return;
    }
    const nextGate: ScannedGateState = {
      code: parsed.config.code,
      direction: parsed.direction,
      token: parsed.token,
      allottedEmail: parsed.allottedEmail,
      name: parsed.config.name,
      location: parsed.config.location,
      accentHex: parsed.config.accentHex,
    };
    setScannedGate(nextGate);
    await verifyScannedGate(nextGate);
  };

  const startScanner = async () => {
    setScanError(null);
    await stopScanner();
    try {
      const scanner = new Html5Qrcode('gate-poster-reader');
      scannerRef.current = scanner;
      setScanning(true);
      const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
      await scanner.start(
        isMobile ? { facingMode: 'environment' } : { facingMode: 'user' },
        { fps: 8, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          const now = Date.now();
          if (now - lastScanRef.current < 2500) return;
          lastScanRef.current = now;
          handleDecodedPoster(decodedText);
        },
        () => {
          // ignore per-frame misses
        }
      );
    } catch (err) {
      const e = err as { message?: string };
      setScanning(false);
      setScanError(
        `Camera scanner unavailable (${e?.message || 'permission blocked'}). Upload a poster photo or tap a gate below.`
      );
    }
  };

  const handleUploadPosterImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const temp = new Html5Qrcode('gate-poster-file-temp');
      const decoded = await temp.scanFile(file, true);
      temp.clear();
      await handleDecodedPoster(decoded);
    } catch {
      notify('No valid Gate Poster QR code detected in this image.', 'error');
    }
  };

  const triggerOpenGate = async (payload: { vehicleId?: number; plate?: string }) => {
    if (!scannedGate || opening || verifyState !== 'valid') return;
    setOpening(true);
    try {
      const { data } = await api.post<GateOpenResponse>('/gate/poster/open', {
        gateCode: scannedGate.code,
        direction: scannedGate.direction,
        token: scannedGate.token,
        allottedEmail: scannedGate.allottedEmail,
        ...payload,
      });
      setOpenResult(data);
      setCountdown(10);
      notify(data.message, 'success');
    } catch (err: unknown) {
      const axiosErr = err as { response?: { status?: number; data?: GateOpenResponse } };
      const resData = axiosErr?.response?.data;
      if (
        axiosErr?.response?.status === 403 &&
        (resData?.decision === 'DENIED' || resData?.decision === 'INVALID')
      ) {
        setOpenResult(resData);
        if (resData.decision === 'INVALID') {
          setVerifyState('invalid');
          setVerifyReason(resData.message);
        }
        notify(resData.message, 'error');
      } else {
        notify(getApiError(err), 'error');
      }
    } finally {
      setOpening(false);
    }
  };

  const resetAll = () => {
    setOpenResult(null);
    setScannedGate(null);
    setVerifyState('idle');
    setVerifyReason('');
    setVerifiedAllotment(null);
    setCountdown(0);
    setSearchParams({});
  };

  const signedInEmail = verifiedEmail || user?.email || '';

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Scan Gate QR
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Gate QR must be allotted to your signed-in resident login to open the boom barrier.
          </p>
        </div>
        <Link
          to="/gate-poster"
          className="text-xs font-semibold text-emerald-600 hover:underline whitespace-nowrap"
        >
          Manage QR Allotments
        </Link>
      </div>

      {/* Signed-in login context strip */}
      {signedInEmail && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300 min-w-0">
            <UserCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="shrink-0">Signed in as</span>
            <span className="font-mono font-semibold text-slate-900 dark:text-white truncate">
              {signedInEmail}
            </span>
          </div>
          {verifiedAllotment && verifyState === 'valid' && (
            <span className="font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
              Allotted · Flat {verifiedAllotment.flatNumber}
            </span>
          )}
        </div>
      )}

      {/* State 3: Gate Open / Denied / Invalid confirmation */}
      {openResult ? (
        <section
          className={`rounded-3xl border p-6 sm:p-8 text-center space-y-5 ${
            openResult.allowed
              ? 'bg-emerald-50/80 dark:bg-emerald-950/35 border-emerald-300 dark:border-emerald-800'
              : 'bg-rose-50/80 dark:bg-rose-950/35 border-rose-300 dark:border-rose-800'
          }`}
        >
          <div className="mx-auto w-56 h-32 relative">
            <svg viewBox="0 0 220 120" className="w-full h-full" aria-hidden="true">
              <rect x="10" y="96" width="200" height="10" rx="5" fill="#334155" />
              <rect x="36" y="48" width="22" height="50" rx="4" fill="#0f172a" />
              <g
                style={{
                  transformOrigin: '47px 56px',
                  transform: openResult.allowed ? 'rotate(-72deg)' : 'rotate(0deg)',
                  transition: 'transform 650ms cubic-bezier(0.16, 1, 0.3, 1)',
                }}
              >
                <rect
                  x="44"
                  y="51"
                  width="145"
                  height="10"
                  rx="5"
                  fill={openResult.allowed ? '#059669' : '#dc2626'}
                />
                <rect x="78" y="51" width="16" height="10" fill="#ffffff" opacity="0.85" />
                <rect x="118" y="51" width="16" height="10" fill="#ffffff" opacity="0.85" />
                <rect x="158" y="51" width="16" height="10" fill="#ffffff" opacity="0.85" />
              </g>
              <circle cx="47" cy="56" r="6" fill="#f8fafc" />
            </svg>
          </div>

          <div className="inline-flex items-center justify-center gap-2 text-lg sm:text-2xl font-extrabold text-slate-900 dark:text-white">
            {openResult.allowed ? (
              <CheckCircle2 className="w-7 h-7 text-emerald-600" />
            ) : (
              <ShieldAlert className="w-7 h-7 text-rose-600" />
            )}
            {openResult.barrier}
          </div>

          <p className="text-sm text-slate-700 dark:text-slate-200 max-w-md mx-auto">
            {openResult.message}
          </p>

          {openResult.allowed && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-w-lg mx-auto text-left">
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900 p-3">
                <p className="text-[11px] text-slate-500">Vehicle</p>
                <p className="font-mono font-bold text-sm text-slate-900 dark:text-white">
                  {openResult.vehicle?.registrationNumber}
                </p>
              </div>
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900 p-3">
                <p className="text-[11px] text-slate-500">Flat</p>
                <p className="font-semibold text-sm text-slate-900 dark:text-white">
                  {openResult.vehicle?.flatNumber}
                </p>
              </div>
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900 p-3 col-span-2 sm:col-span-1">
                <p className="text-[11px] text-slate-500">Assigned Bay</p>
                <p className="font-mono font-bold text-sm text-emerald-700 dark:text-emerald-400">
                  {openResult.slot
                    ? `${openResult.slot.floor || 'B1'} · ${openResult.slot.slotCode}`
                    : 'Resident Lane'}
                </p>
              </div>
            </div>
          )}

          {openResult.allowed && (
            <div className="max-w-sm mx-auto space-y-1.5">
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                {countdown > 0
                  ? `Boom barrier auto-closes in ${countdown}s`
                  : 'Boom barrier cycle complete'}
              </p>
              <div className="h-1.5 w-full rounded-full bg-emerald-200/80 dark:bg-emerald-900 overflow-hidden">
                <div
                  className="h-full bg-emerald-600 transition-all duration-1000"
                  style={{ width: `${(countdown / 10) * 100}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={resetAll}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold"
            >
              <RotateCcw className="w-4 h-4" />
              Done / Scan Another Gate
            </button>
            <Link
              to="/parking"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200"
            >
              <MapPin className="w-4 h-4" />
              View 3D Parking Map
            </Link>
          </div>
        </section>
      ) : verifyState === 'checking' ? (
        <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-3">
          <Loader2 className="w-8 h-8 text-emerald-600 animate-spin mx-auto" />
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Verifying QR Allotment...
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Checking whether {scannedGate?.code} is allotted to your login ({signedInEmail}).
          </p>
        </section>
      ) : verifyState === 'invalid' ? (
        /* Explicit Invalid QR locked screen */
        <section
          role="alert"
          className="rounded-3xl border border-rose-300 dark:border-rose-800 bg-rose-50/85 dark:bg-rose-950/35 p-6 sm:p-8 text-center space-y-5"
        >
          <div className="mx-auto w-56 h-32 relative">
            <svg viewBox="0 0 220 120" className="w-full h-full" aria-hidden="true">
              <rect x="10" y="96" width="200" height="10" rx="5" fill="#334155" />
              <rect x="36" y="48" width="22" height="50" rx="4" fill="#0f172a" />
              <rect x="44" y="51" width="145" height="10" rx="5" fill="#dc2626" />
              <rect x="78" y="51" width="16" height="10" fill="#ffffff" opacity="0.85" />
              <rect x="118" y="51" width="16" height="10" fill="#ffffff" opacity="0.85" />
              <rect x="158" y="51" width="16" height="10" fill="#ffffff" opacity="0.85" />
              <circle cx="47" cy="56" r="6" fill="#f8fafc" />
            </svg>
          </div>

          <div className="inline-flex items-center justify-center gap-2 text-xl sm:text-2xl font-extrabold text-rose-800 dark:text-rose-200">
            <ShieldAlert className="w-7 h-7 text-rose-600" />
            Gate LOCKED — Invalid QR
          </div>

          <p className="text-sm font-medium text-slate-800 dark:text-slate-100 max-w-md mx-auto">
            {verifyReason || 'Invalid QR code — this gate QR is not allotted to your resident login.'}
          </p>

          {scannedGate && (
            <p className="text-xs text-slate-600 dark:text-slate-300 font-mono">
              Gate: {scannedGate.code} · Login: {signedInEmail || 'Not signed in'}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={resetAll}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold"
            >
              <RotateCcw className="w-4 h-4" />
              Scan Another QR
            </button>
            <Link
              to="/gate-poster"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-900 text-sm font-semibold text-rose-700 dark:text-rose-300"
            >
              Allot QR to This Login
            </Link>
          </div>
        </section>
      ) : scannedGate && verifyState === 'valid' ? (
        /* State 2: Gate Verified & Allotted -> Owner picks their car to open the barrier */
        <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
          <div
            className="px-6 py-5 text-white flex flex-wrap items-center justify-between gap-3"
            style={{ backgroundColor: scannedGate.accentHex }}
          >
            <div>
              <p className="text-xs font-semibold opacity-90 uppercase tracking-wider">
                Allotted QR Verified · {scannedGate.direction}
              </p>
              <h2 className="text-2xl font-extrabold">{scannedGate.name}</h2>
              <p className="text-xs opacity-90 mt-0.5">{scannedGate.location}</p>
            </div>
            <button
              type="button"
              onClick={resetAll}
              className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold"
            >
              Change Gate
            </button>
          </div>

          <div className="p-6 space-y-5">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Select Your Vehicle to Open the Gate
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Tap a registered car below. The boom barrier opens instantly and updates your parking bay.
              </p>
            </div>

            {vehicles.length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {vehicles.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    disabled={opening}
                    onClick={() => triggerOpenGate({ vehicleId: v.id })}
                    className="text-left rounded-2xl border border-slate-200 dark:border-slate-700 hover:border-emerald-500 dark:hover:border-emerald-500 bg-slate-50/70 dark:bg-slate-800/60 p-4 flex items-center justify-between gap-3 transition-colors disabled:opacity-60"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="p-2.5 rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                        <CarFront className="w-5 h-5" />
                      </span>
                      <div className="min-w-0">
                        <p className="font-mono font-bold text-sm text-slate-900 dark:text-white">
                          {v.registrationNumber}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {v.makeModel} · Flat {v.flatNumber}
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-emerald-600 shrink-0" />
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500 py-3">
                No vehicles linked to this flat yet — enter a registered plate number below.
              </p>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!manualPlate.trim()) return;
                triggerOpenGate({ plate: manualPlate.trim() });
              }}
              className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap sm:flex-nowrap gap-2.5"
            >
              <input
                type="text"
                placeholder="Or enter registered plate (e.g., MH 12 AB 1024)"
                value={manualPlate}
                onChange={(e) => setManualPlate(e.target.value)}
                className="flex-1 min-w-[200px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono uppercase"
              />
              <button
                type="submit"
                disabled={opening || !manualPlate.trim()}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-60 whitespace-nowrap"
              >
                {opening ? 'Opening...' : 'Open Gate'}
              </button>
            </form>
          </div>
        </section>
      ) : (
        /* State 1: Scanner to read the Gate Poster QR */
        <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5 shadow-sm">
          <div id="gate-poster-file-temp" className="hidden" />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleUploadPosterImage}
            className="hidden"
          />

          <div className="relative rounded-2xl overflow-hidden bg-slate-950 min-h-[260px] flex items-center justify-center border border-slate-800">
            <div id="gate-poster-reader" className="w-full" />
            {!scanning && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-slate-300">
                <QrCode className="w-12 h-12 text-emerald-400 mb-3 opacity-85" />
                <p className="text-sm font-semibold">Point camera at your Gate QR</p>
                <p className="text-xs text-slate-400 mt-1 max-w-xs">
                  Verifies that the scanned gate QR is allotted to {signedInEmail || 'your login'} before lifting the barrier.
                </p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {scanning ? (
              <button
                type="button"
                onClick={stopScanner}
                className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold"
              >
                <CameraOff className="w-4 h-4" />
                Stop Camera
              </button>
            ) : (
              <button
                type="button"
                onClick={startScanner}
                className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
              >
                <Camera className="w-4 h-4" />
                Scan Gate QR
              </button>
            )}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Upload className="w-4 h-4" />
              Scan QR Photo
            </button>
          </div>

          {scanError && (
            <p className="text-xs text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800 rounded-xl p-3">
              {scanError}
            </p>
          )}

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2.5">
              Or tap a society gate directly to verify allotment:
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {GATE_POSTERS.map((g) => (
                <button
                  key={g.code}
                  type="button"
                  onClick={() => handleDecodedPoster(`SM-GATE-${g.code}`)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 hover:border-emerald-500 p-3 text-left transition-colors"
                >
                  <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {g.name}
                  </p>
                  <p className="text-[11px] text-slate-500 capitalize mt-0.5">{g.direction}</p>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
