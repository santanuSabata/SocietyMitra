import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  ScanLine,
  Camera,
  CameraOff,
  Upload,
  ShieldCheck,
  ShieldAlert,
  CarFront,
  ArrowRightLeft,
  Clock,
  ParkingSquare,
} from 'lucide-react';
import { api, formatDateTime, formatINR, getApiError } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { StatusBadge } from '../../components/StatusBadge';

interface ScanResult {
  decision: 'ENTRY_ALLOWED' | 'EXIT_ALLOWED' | 'DENIED';
  barrier: string;
  authMethod?: 'qr' | 'manual_plate';
  reason?: string;
  message: string;
  durationMinutes?: number;
  fee?: number;
  vehicle?: {
    id: number;
    flatNumber: string;
    towerName: string;
    vehicleType: string;
    registrationNumber: string;
    makeModel: string;
    rfidTag: string | null;
  };
  slot?: {
    slotCode: string;
    zone: string;
  } | null;
}

interface GateEventRow {
  id: number;
  gateName: string;
  action: string;
  actorName: string | null;
  summary: string;
  createdAt: string;
}

export function CarQrGatePage() {
  const { notify } = useToast();
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastScanRef = useRef<number>(0);

  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [direction, setDirection] = useState<'auto' | 'entry' | 'exit'>('auto');
  const [manualInput, setManualInput] = useState('');
  const [processing, setProcessing] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [history, setHistory] = useState<GateEventRow[]>([]);

  const loadHistory = async () => {
    try {
      const { data } = await api.get<{ events?: GateEventRow[]; history?: GateEventRow[] }>('/gate/car-qr/history');
      setHistory(
        Array.isArray(data?.events) ? data.events : Array.isArray(data?.history) ? data.history : []
      );
    } catch {
      // silent
    }
  };

  useEffect(() => {
    loadHistory();
    return () => {
      stopScanner();
    };
  }, []);

  const submitGateScan = async (payload: { qrPayload?: string; plate?: string }) => {
    if (processing) return;
    setProcessing(true);
    try {
      const { data } = await api.post<ScanResult>('/gate/car-qr/scan', {
        ...payload,
        direction,
      });
      setResult(data);
      notify(data.message, 'success');
      loadHistory();
    } catch (err: unknown) {
      const axiosErr = err as { response?: { status?: number; data?: ScanResult } };
      if (axiosErr?.response?.status === 403 && axiosErr.response.data?.decision === 'DENIED') {
        setResult(axiosErr.response.data);
        notify(axiosErr.response.data.message, 'error');
        loadHistory();
      } else {
        notify(getApiError(err), 'error');
      }
    } finally {
      setProcessing(false);
    }
  };

  const stopScanner = async () => {
    if (scannerRef.current) {
      try {
        if (scannerRef.current.isScanning) {
          await scannerRef.current.stop();
        }
        scannerRef.current.clear();
      } catch {
        // ignore cleanup error
      }
      scannerRef.current = null;
    }
    setScanning(false);
  };

  const startScanner = async () => {
    setScanError(null);
    await stopScanner();
    try {
      const scanner = new Html5Qrcode('car-qr-reader');
      scannerRef.current = scanner;
      setScanning(true);

      const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
      await scanner.start(
        isMobile ? { facingMode: 'environment' } : { facingMode: 'user' },
        { fps: 8, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          const now = Date.now();
          // Throttle identical scans for 3.5s
          if (now - lastScanRef.current < 3500) return;
          lastScanRef.current = now;
          submitGateScan({ qrPayload: decodedText });
        },
        () => {
          // ignore per-frame decode misses
        }
      );
    } catch (err) {
      const e = err as { name?: string; message?: string };
      setScanning(false);
      setScanError(
        `Could not start live QR camera (${e?.message || e?.name || 'permission or device busy'}). Use "Scan QR Image" or enter a vehicle plate below.`
      );
    }
  };

  const handleScanImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setScanError(null);
    try {
      const tempScanner = new Html5Qrcode('car-qr-file-temp');
      const decoded = await tempScanner.scanFile(file, true);
      tempScanner.clear();
      await submitGateScan({ qrPayload: decoded });
    } catch {
      notify('No valid QR code found in the selected image.', 'error');
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = manualInput.trim();
    if (!val) return;
    if (val.startsWith('{')) {
      await submitGateScan({ qrPayload: val });
    } else {
      await submitGateScan({ plate: val });
    }
    setManualInput('');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
            Automated Boom Barrier
          </p>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ScanLine className="w-7 h-7 text-emerald-600" />
            Car QR Gate Scanner
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Scan a signed windshield QR pass to auto-open Entry/Exit barrier and assign parking bays.
          </p>
        </div>

        {/* Direction selector */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 w-full sm:w-auto">
          {(['auto', 'entry', 'exit'] as const).map((d) => (
            <button
              key={d}
              onClick={() => setDirection(d)}
              className={`flex-1 sm:flex-none px-3.5 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors ${
                direction === d
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {d === 'auto' ? 'Auto Detect' : `${d} Gate`}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Scanner Panel */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
          <div id="car-qr-file-temp" className="hidden" />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleScanImageFile}
            className="hidden"
          />

          <div className="relative rounded-2xl overflow-hidden bg-slate-950 min-h-[260px] flex items-center justify-center border border-slate-800">
            <div id="car-qr-reader" className="w-full" />
            {!scanning && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-slate-300">
                <ScanLine className="w-12 h-12 text-emerald-400 mb-3 opacity-80" />
                <p className="text-sm font-semibold">Camera scanner is idle</p>
                <p className="text-xs text-slate-400 mt-1 max-w-xs">
                  Start live scanner, upload/capture a QR image, or enter a plate / signed payload below.
                </p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {scanning ? (
              <button
                type="button"
                onClick={stopScanner}
                className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold"
              >
                <CameraOff className="w-4 h-4" /> Stop Scanner
              </button>
            ) : (
              <button
                type="button"
                onClick={startScanner}
                className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
              >
                <Camera className="w-4 h-4" /> Start Live QR Scanner
              </button>
            )}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-semibold"
            >
              <Upload className="w-4 h-4" /> Scan QR Image / Photo
            </button>
          </div>

          {scanError && (
            <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl px-3 py-2">
              {scanError}
            </p>
          )}

          {/* Manual Plate or Signed Payload */}
          <form onSubmit={handleManualSubmit} className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Manual Vehicle Plate or Paste Signed QR Payload
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="e.g., MH 12 AB 1024 or {QR JSON}"
                className="flex-1 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
              />
              <button
                type="submit"
                disabled={processing}
                className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-60 shrink-0"
              >
                {processing ? 'Checking...' : 'Simulate Scan'}
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              Registered demo plates: <strong className="font-mono">MH 12 AB 1024</strong> (A-102),{' '}
              <strong className="font-mono">MH 12 EV 7788</strong> (A-102 EV),{' '}
              <strong className="font-mono">MH 12 EF 9090</strong> (B-101)
            </p>
          </form>
        </section>

        {/* Live Boom Barrier Decision Display */}
        <section className="space-y-4">
          {result ? (
            <div
              className={`rounded-2xl border-2 p-6 shadow-md transition-all ${
                result.decision === 'ENTRY_ALLOWED'
                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30'
                  : result.decision === 'EXIT_ALLOWED'
                  ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/30'
                  : 'border-rose-500 bg-rose-50 dark:bg-rose-950/30'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`p-3 rounded-2xl text-white ${
                      result.decision === 'ENTRY_ALLOWED'
                        ? 'bg-emerald-600'
                        : result.decision === 'EXIT_ALLOWED'
                        ? 'bg-sky-600'
                        : 'bg-rose-600'
                    }`}
                  >
                    {result.decision === 'DENIED' ? (
                      <ShieldAlert className="w-7 h-7" />
                    ) : (
                      <ShieldCheck className="w-7 h-7" />
                    )}
                  </div>
                  <div>
                    <p className="text-xs font-bold uppercase tracking-widest opacity-75">
                      {result.barrier}
                    </p>
                    <h2 className="text-xl font-extrabold mt-0.5 text-slate-900 dark:text-white">
                      {result.decision === 'ENTRY_ALLOWED'
                        ? 'ENTRY APPROVED'
                        : result.decision === 'EXIT_ALLOWED'
                        ? 'EXIT APPROVED'
                        : 'ACCESS DENIED'}
                    </h2>
                  </div>
                </div>
                {result.authMethod && (
                  <span className="text-[10px] font-bold uppercase px-2.5 py-1 rounded-full bg-white/80 dark:bg-slate-900/60">
                    {result.authMethod === 'qr' ? 'HMAC QR' : 'Plate Lookup'}
                  </span>
                )}
              </div>

              <p className="mt-4 text-sm font-medium text-slate-800 dark:text-slate-100">
                {result.message}
              </p>

              {result.vehicle && (
                <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-white/80 dark:bg-slate-900/70 p-4 text-xs border border-slate-200/70 dark:border-slate-700/70">
                  <div>
                    <p className="text-slate-500">Vehicle</p>
                    <p className="font-mono font-bold text-sm">{result.vehicle.registrationNumber}</p>
                    <p className="text-slate-500">{result.vehicle.makeModel}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Unit / Flat</p>
                    <p className="font-bold text-sm">{result.vehicle.flatNumber}</p>
                    <p className="text-slate-500">{result.vehicle.towerName}</p>
                  </div>
                  {result.slot && (
                    <div className="flex items-center gap-1.5">
                      <ParkingSquare className="w-4 h-4 text-emerald-600" />
                      <span>
                        Bay <strong>{result.slot.slotCode}</strong> (Zone {result.slot.zone})
                      </span>
                    </div>
                  )}
                  {result.durationMinutes !== undefined && (
                    <div className="flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-sky-600" />
                      <span>
                        {result.durationMinutes} min • Fee:{' '}
                        <strong>{formatINR(result.fee || 0)}</strong>
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 p-8 text-center bg-white/50 dark:bg-slate-900/40">
              <div className="inline-flex p-3 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 mb-3">
                <ArrowRightLeft className="w-7 h-7" />
              </div>
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
                Waiting for Vehicle Scan
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                Scan any registered vehicle QR sticker to automatically verify HMAC signature, open the boom barrier, and assign or release its parking bay.
              </p>
            </div>
          )}

          {/* Recent Automated Gate Events */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm">
            <h3 className="text-sm font-bold flex items-center gap-2 mb-3">
              <CarFront className="w-4 h-4 text-emerald-600" />
              Automated Vehicle Gate Log ({history.length})
            </h3>
            {history.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                No automated vehicle QR scans logged yet. Try scanning a demo plate!
              </p>
            ) : (
              <div className="space-y-2.5 max-h-72 overflow-y-auto">
                {history.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-start justify-between gap-2 pb-2.5 border-b last:border-0 last:pb-0 border-slate-100 dark:border-slate-800 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 dark:text-slate-100">
                        {ev.summary}
                      </p>
                      <p className="text-slate-500 mt-0.5">
                        {ev.gateName} • {formatDateTime(ev.createdAt)}
                      </p>
                    </div>
                    <StatusBadge
                      status={ev.action === 'denied' ? 'denied' : ev.action === 'closed' ? 'exited' : 'active'}
                      label={ev.action}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
