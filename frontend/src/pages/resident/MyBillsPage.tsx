import { useEffect, useState } from 'react';
import { ReceiptIndianRupee, ShieldCheck } from 'lucide-react';
import { api, formatDate, formatINR, getApiError } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { StatusBadge } from '../../components/StatusBadge';
import { ReceiptModal } from '../../components/ReceiptModal';
import { RazorpayPayButton } from '../../components/RazorpayCheckoutModal';

interface Invoice {
  id: number;
  invoiceNumber: string;
  flatNumber: string;
  billingMonth: number;
  billingYear: number;
  baseAmount: string;
  areaCharge: string;
  waterCharge: string;
  parkingCharge: string;
  sinkingFund: string;
  latePenalty: string;
  totalAmount: string;
  dueDate: string;
  status: string;
}

export function MyBillsPage() {
  const { notify } = useToast();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [gatewayMode, setGatewayMode] = useState<'live' | 'demo'>('demo');
  const [receipt, setReceipt] = useState<{
    receiptNumber: string;
    invoiceNumber: string;
    flatNumber: string;
    amount: string | number;
    method: string;
    transactionRef?: string | null;
    paidAt: string;
  } | null>(null);

  const load = async () => {
    try {
      const [invRes, cfgRes] = await Promise.all([
        api.get<{ invoices: Invoice[] }>('/billing/invoices'),
        api.get<{ mode: 'live' | 'demo' }>('/razorpay/config'),
      ]);
      setInvoices(invRes.data.invoices);
      setGatewayMode(cfgRes.data.mode);
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">My Maintenance Bills</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Pay instantly via Razorpay (UPI, Card, NetBanking) with verified digital receipts.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-[#072654]/10 text-[#072654] dark:bg-sky-500/15 dark:text-sky-300">
          <ShieldCheck className="w-4 h-4" />
          Razorpay {gatewayMode === 'live' ? 'Live' : 'Test Mode'}
        </span>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {invoices.map((inv) => (
          <div
            key={inv.id}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm"
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="font-mono text-xs text-slate-500">{inv.invoiceNumber}</p>
                <h3 className="text-lg font-bold mt-0.5">
                  Billing Period {inv.billingMonth}/{inv.billingYear}
                </h3>
              </div>
              <StatusBadge status={inv.status} />
            </div>

            <div className="mt-4 grid grid-cols-2 gap-y-1.5 text-xs text-slate-600 dark:text-slate-400">
              <span>Base Maintenance</span>
              <span className="text-right tabular-nums">{formatINR(inv.baseAmount)}</span>
              <span>Area Charge</span>
              <span className="text-right tabular-nums">{formatINR(inv.areaCharge)}</span>
              <span>Water & Sinking Fund</span>
              <span className="text-right tabular-nums">
                {formatINR(Number(inv.waterCharge) + Number(inv.sinkingFund))}
              </span>
              <span>Parking Fee</span>
              <span className="text-right tabular-nums">{formatINR(inv.parkingCharge)}</span>
              {Number(inv.latePenalty) > 0 && (
                <>
                  <span className="text-rose-600">Late Penalty</span>
                  <span className="text-right tabular-nums text-rose-600">
                    {formatINR(inv.latePenalty)}
                  </span>
                </>
              )}
            </div>

            <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-500">Due {formatDate(inv.dueDate)}</p>
                <p className="text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {formatINR(inv.totalAmount)}
                </p>
              </div>
              {inv.status !== 'paid' ? (
                <RazorpayPayButton
                  invoiceId={inv.id}
                  amount={inv.totalAmount}
                  label="Pay via Razorpay"
                  onSuccess={(rcp) => {
                    setReceipt(rcp);
                    load();
                  }}
                />
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">
                  <ReceiptIndianRupee className="w-4 h-4" /> Paid
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      <ReceiptModal open={Boolean(receipt)} onClose={() => setReceipt(null)} receipt={receipt} />
    </div>
  );
}
