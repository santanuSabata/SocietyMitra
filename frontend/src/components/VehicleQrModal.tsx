import { useEffect, useState } from 'react';
import { Printer, ShieldCheck, Copy, Check, CarFront } from 'lucide-react';
import { Modal } from './Modal';
import { api, getApiError } from '../api/client';
import { useToast } from '../context/ToastContext';

interface VehicleQrModalProps {
  vehicleId: number | null;
  onClose: () => void;
}

interface VehicleQrResponse {
  vehicle: {
    id: number;
    flatNumber: string;
    towerName: string;
    vehicleType: string;
    registrationNumber: string;
    makeModel: string;
    color: string | null;
    stickerTag: string | null;
    rfidTag: string | null;
  };
  qrPayloadString: string;
  qrDataUrl: string;
}

export function VehicleQrModal({ vehicleId, onClose }: VehicleQrModalProps) {
  const { notify } = useToast();
  const [data, setData] = useState<VehicleQrResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!vehicleId) {
      setData(null);
      return;
    }
    setLoading(true);
    api
      .get<VehicleQrResponse>(`/vehicles/${vehicleId}/qr`)
      .then((res) => setData(res.data))
      .catch((err) => {
        notify(getApiError(err), 'error');
        onClose();
      })
      .finally(() => setLoading(false));
  }, [vehicleId]);

  const handleCopyPayload = () => {
    if (!data) return;
    navigator.clipboard.writeText(data.qrPayloadString);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
    notify('Signed QR payload copied (paste inside Car QR Gate scanner to test)', 'info');
  };

  return (
    <Modal
      open={Boolean(vehicleId)}
      onClose={onClose}
      title="Car Windshield QR Pass"
      subtitle="HMAC-signed automated boom-barrier sticker"
    >
      {loading || !data ? (
        <div className="h-72 rounded-2xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
      ) : (
        <div className="flex flex-col items-center text-center">
          <div className="w-full rounded-2xl border-2 border-emerald-500 bg-white text-slate-900 p-5 shadow-md">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2 text-left">
                <div className="p-1.5 rounded-lg bg-emerald-600 text-white">
                  <CarFront className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-extrabold tracking-tight text-emerald-700 uppercase">
                    SocietyMitra • Auto Gate
                  </p>
                  <p className="text-[11px] text-slate-500">Greenfield Heights CHS</p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                <ShieldCheck className="w-3 h-3" /> VERIFIED
              </span>
            </div>

            <div className="my-4 inline-block p-2.5 rounded-xl border border-slate-200 bg-white">
              <img
                src={data.qrDataUrl}
                alt={`QR Pass for ${data.vehicle.registrationNumber}`}
                className="w-48 h-48 mx-auto"
              />
            </div>

            <div className="rounded-xl bg-slate-900 text-white py-2.5 px-4 font-mono text-xl font-bold tracking-wider">
              {data.vehicle.registrationNumber}
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-left bg-slate-50 rounded-xl p-3 border border-slate-200">
              <div>
                <p className="text-[10px] uppercase text-slate-500">Flat / Unit</p>
                <p className="font-bold text-slate-900">{data.vehicle.flatNumber}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-slate-500">Type</p>
                <p className="font-semibold capitalize text-slate-900">
                  {data.vehicle.vehicleType.replace('_', ' ')}
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-slate-500">Model</p>
                <p className="font-semibold text-slate-900 truncate">{data.vehicle.makeModel}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-slate-500">RFID / Sticker</p>
                <p className="font-mono text-[11px] font-bold text-emerald-700 truncate">
                  {data.vehicle.rfidTag || data.vehicle.stickerTag || '—'}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap justify-center gap-2 mt-4 w-full no-print">
            <button
              type="button"
              onClick={handleCopyPayload}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              {copied ? 'Copied' : 'Copy QR Payload'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              <Printer className="w-4 h-4" /> Print Sticker
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
