import { Printer, Copy, Check } from 'lucide-react';
import { useState } from 'react';
import { Modal } from './Modal';
import { formatDateTime } from '../api/client';

interface QrPassModalProps {
  open: boolean;
  onClose: () => void;
  invite: {
    passCode: string;
    visitorName: string;
    flatNumber: string;
    purpose: string;
    validUntil: string;
  } | null;
  qrDataUrl: string | null;
}

export function QrPassModal({ open, onClose, invite, qrDataUrl }: QrPassModalProps) {
  const [copied, setCopied] = useState(false);
  if (!invite) return null;

  const copyCode = () => {
    navigator.clipboard.writeText(invite.passCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <Modal open={open} onClose={onClose} title="Digital Gate Pass" subtitle="Show at Greenfield Heights CHS Main Gate">
      <div className="flex flex-col items-center text-center">
        <div className="w-full rounded-2xl border-2 border-dashed border-emerald-300 dark:border-emerald-700 bg-emerald-50/40 dark:bg-emerald-950/20 p-6">
          <p className="text-xs uppercase tracking-widest font-semibold text-emerald-700 dark:text-emerald-300">
            SocietyMitra • Gate Pass
          </p>
          <h4 className="text-xl font-bold text-slate-900 dark:text-white mt-1">
            {invite.visitorName}
          </h4>
          <p className="text-sm text-slate-600 dark:text-slate-300 capitalize">
            Flat {invite.flatNumber} • {invite.purpose}
          </p>

          {qrDataUrl ? (
            <div className="inline-block p-3 bg-white rounded-xl shadow-sm border border-slate-200 my-4">
              <img src={qrDataUrl} alt="Visitor QR Pass" className="w-44 h-44 mx-auto" />
            </div>
          ) : (
            <div className="w-44 h-44 mx-auto my-4 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
          )}

          <div className="inline-flex items-center gap-3 px-5 py-2.5 rounded-xl bg-slate-900 text-white dark:bg-emerald-600 font-mono text-2xl font-bold tracking-[0.25em]">
            {invite.passCode}
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400 mt-3">
            Valid until: {formatDateTime(invite.validUntil)}
          </p>
        </div>

        <div className="flex items-center gap-3 mt-5 no-print">
          <button
            onClick={copyCode}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Copied!' : 'Copy 6-Digit OTP'}
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700"
          >
            <Printer className="w-4 h-4" />
            Print Pass
          </button>
        </div>
      </div>
    </Modal>
  );
}
