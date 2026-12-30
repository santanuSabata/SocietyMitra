import { Printer, CheckCircle2 } from 'lucide-react';
import { Modal } from './Modal';
import { formatDateTime, formatINR } from '../api/client';

interface ReceiptModalProps {
  open: boolean;
  onClose: () => void;
  receipt: {
    receiptNumber: string;
    invoiceNumber: string;
    flatNumber: string;
    amount: string | number;
    method: string;
    transactionRef?: string | null;
    paidAt: string;
  } | null;
}

export function ReceiptModal({ open, onClose, receipt }: ReceiptModalProps) {
  if (!receipt) return null;
  return (
    <Modal open={open} onClose={onClose} title="Payment Receipt" subtitle="SocietyMitra Official Acknowledgment">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-6 bg-white dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <p className="text-lg font-bold text-emerald-700 dark:text-emerald-400">SocietyMitra</p>
            <p className="text-xs text-slate-500">Greenfield Heights CHS</p>
          </div>
          <div className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 text-sm font-semibold">
            <CheckCircle2 className="w-5 h-5" />
            Paid
          </div>
        </div>

        <dl className="mt-4 space-y-2.5 text-sm">
          <div className="flex justify-between">
            <dt className="text-slate-500">Receipt No.</dt>
            <dd className="font-mono font-semibold">{receipt.receiptNumber}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-500">Invoice No.</dt>
            <dd className="font-mono">{receipt.invoiceNumber}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-500">Flat / Unit</dt>
            <dd className="font-semibold">{receipt.flatNumber}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-500">Payment Mode</dt>
            <dd className="uppercase">{receipt.method}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-500">Transaction Ref</dt>
            <dd className="font-mono text-xs">{receipt.transactionRef || '—'}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-500">Date & Time</dt>
            <dd>{formatDateTime(receipt.paidAt)}</dd>
          </div>
          <div className="flex justify-between pt-3 mt-3 border-t border-slate-200 dark:border-slate-800 text-base font-bold">
            <dt>Amount Paid</dt>
            <dd className="text-emerald-700 dark:text-emerald-400 tabular-nums">
              {formatINR(receipt.amount)}
            </dd>
          </div>
        </dl>
      </div>
      <div className="flex justify-end mt-4 no-print">
        <button
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700"
        >
          <Printer className="w-4 h-4" />
          Print Receipt
        </button>
      </div>
    </Modal>
  );
}
