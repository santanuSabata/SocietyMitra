import { useState } from 'react';
import {
  CreditCard,
  Smartphone,
  Landmark,
  ShieldCheck,
  Lock,
  Loader2,
  X,
} from 'lucide-react';
import { api, formatINR, getApiError } from '../api/client';
import { useToast } from '../context/ToastContext';

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
    };
  }
}

interface VerifiedReceipt {
  receiptNumber: string;
  invoiceNumber: string;
  flatNumber: string;
  amount: string | number;
  method: string;
  transactionRef?: string | null;
  paidAt: string;
}

interface OrderResponse {
  order: {
    mode: 'live' | 'demo';
    keyId: string;
    orderId: string;
    amount: number;
    currency: string;
    receipt: string;
    displayName?: string;
    themeColor?: string;
  };
  invoice: {
    id: number;
    invoiceNumber: string;
    flatNumber: string;
    amountRupees: number;
  };
  prefill: {
    name: string;
    email: string;
    contact: string;
  };
  demoPaymentId?: string;
  demoSignature?: string;
}

function loadRazorpayScript(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function RazorpayPayButton({
  invoiceId,
  amount,
  label = 'Pay with Razorpay',
  className = '',
  onSuccess,
}: {
  invoiceId: number;
  amount: number | string;
  label?: string;
  className?: string;
  onSuccess: (receipt: VerifiedReceipt) => void;
}) {
  const { notify } = useToast();
  const [starting, setStarting] = useState(false);
  const [demoOrder, setDemoOrder] = useState<OrderResponse | null>(null);
  const [method, setMethod] = useState<'upi' | 'card' | 'netbanking'>('upi');
  const [upiId, setUpiId] = useState('resident@okaxis');
  const [paying, setPaying] = useState(false);

  const launchCheckout = async () => {
    setStarting(true);
    try {
      const { data } = await api.post<OrderResponse>('/razorpay/create-order', {
        invoiceId,
      });

      if (data.order.mode === 'live') {
        const loaded = await loadRazorpayScript();
        if (!loaded || !window.Razorpay) {
          notify('Failed to load Razorpay Checkout SDK. Check your internet connection.', 'error');
          return;
        }
        const rzp = new window.Razorpay({
          key: data.order.keyId,
          amount: data.order.amount,
          currency: data.order.currency,
          name: data.order.displayName || 'SocietyMitra',
          description: `Maintenance Bill ${data.invoice.invoiceNumber} (Flat ${data.invoice.flatNumber})`,
          order_id: data.order.orderId,
          prefill: data.prefill,
          theme: { color: data.order.themeColor || '#059669' },
          handler: async (response: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            try {
              const verify = await api.post('/razorpay/verify', {
                invoiceId,
                ...response,
                method: 'upi',
              });
              notify('Razorpay payment verified & receipt generated!');
              onSuccess({
                receiptNumber: verify.data.payment.receiptNumber,
                invoiceNumber: verify.data.invoiceNumber,
                flatNumber: verify.data.flatNumber,
                amount: verify.data.payment.amount,
                method: verify.data.payment.method,
                transactionRef: verify.data.payment.transactionRef,
                paidAt: verify.data.payment.paidAt,
              });
            } catch (err) {
              notify(getApiError(err, 'Payment verification failed'), 'error');
            }
          },
        });
        rzp.open();
      } else {
        // Open realistic Razorpay Sandbox Demo Checkout Modal
        setDemoOrder(data);
      }
    } catch (err) {
      notify(getApiError(err, 'Could not start Razorpay payment'), 'error');
    } finally {
      setStarting(false);
    }
  };

  const handleConfirmDemoPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!demoOrder) return;
    setPaying(true);
    try {
      await new Promise((r) => setTimeout(r, 900));
      const { data } = await api.post('/razorpay/verify', {
        invoiceId: demoOrder.invoice.id,
        razorpay_order_id: demoOrder.order.orderId,
        razorpay_payment_id: demoOrder.demoPaymentId,
        razorpay_signature: demoOrder.demoSignature,
        method,
      });
      notify(`Razorpay payment successful (${data.payment.receiptNumber})!`);
      setDemoOrder(null);
      onSuccess({
        receiptNumber: data.payment.receiptNumber,
        invoiceNumber: data.invoiceNumber,
        flatNumber: data.flatNumber,
        amount: data.payment.amount,
        method: data.payment.method,
        transactionRef: data.payment.transactionRef,
        paidAt: data.payment.paidAt,
      });
    } catch (err) {
      notify(getApiError(err, 'Payment verification failed'), 'error');
    } finally {
      setPaying(false);
    }
  };

  return (
    <>
      <button
        type="button"
        disabled={starting}
        onClick={launchCheckout}
        className={
          className ||
          'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#072654] hover:bg-[#0c3673] text-white text-xs sm:text-sm font-bold shadow-sm transition-colors disabled:opacity-60'
        }
      >
        {starting ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <CreditCard className="w-4 h-4 text-sky-300" />
        )}
        <span>{starting ? 'Starting...' : label}</span>
      </button>

      {/* Razorpay-Styled Sandbox Checkout Modal (used when RAZORPAY_KEY_ID is not set in .env) */}
      {demoOrder && (
        <div
          className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/70 backdrop-blur-sm"
          onClick={() => !paying && setDemoOrder(null)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Official Razorpay-style Navy Header */}
            <div className="bg-gradient-to-r from-[#072654] to-[#0b3d7a] text-white p-5 flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-display font-extrabold text-base tracking-tight">
                    SocietyMitra
                  </span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-400 text-slate-950 uppercase">
                    Test Mode
                  </span>
                </div>
                <p className="text-xs text-sky-100/90 mt-1">
                  Bill {demoOrder.invoice.invoiceNumber} • Flat {demoOrder.invoice.flatNumber}
                </p>
                <p className="font-display text-2xl font-extrabold tabular-nums mt-2">
                  {formatINR(demoOrder.invoice.amountRupees)}
                </p>
              </div>
              <button
                type="button"
                disabled={paying}
                onClick={() => setDemoOrder(null)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmDemoPay} className="p-5 space-y-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Select Payment Method
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { key: 'upi', label: 'UPI / QR', icon: Smartphone },
                    { key: 'card', label: 'Card', icon: CreditCard },
                    { key: 'netbanking', label: 'Bank', icon: Landmark },
                  ].map(({ key, label: tabLabel, icon: Icon }) => (
                    <button
                      type="button"
                      key={key}
                      onClick={() => setMethod(key as typeof method)}
                      className={`flex flex-col items-center gap-1.5 p-3 rounded-xl border text-xs font-semibold transition-all ${
                        method === key
                          ? 'border-[#072654] bg-sky-50 text-[#072654] dark:border-sky-400 dark:bg-sky-950/40 dark:text-sky-200'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                      {tabLabel}
                    </button>
                  ))}
                </div>
              </div>

              {method === 'upi' && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    UPI ID (GPay / PhonePe / Paytm)
                  </label>
                  <input
                    required
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    placeholder="name@okaxis"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
              )}

              {method === 'card' && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/50">
                  Simulated Razorpay Test Visa •••• <strong>4242</strong> (auto-approved in sandbox mode).
                </div>
              )}

              {method === 'netbanking' && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/50">
                  Simulated NetBanking redirect (HDFC / ICICI / SBI / Axis — test approval).
                </div>
              )}

              <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  HMAC-SHA256 Signed
                </span>
                <span className="font-mono truncate max-w-[170px]">{demoOrder.order.orderId}</span>
              </div>

              <button
                type="submit"
                disabled={paying}
                className="w-full py-3 rounded-xl bg-[#072654] hover:bg-[#0c3673] text-white font-bold text-sm inline-flex items-center justify-center gap-2 shadow-md disabled:opacity-60"
              >
                {paying ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Verifying with Razorpay...
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4 text-sky-300" />
                    Pay {formatINR(amount || demoOrder.invoice.amountRupees)} Now
                  </>
                )}
              </button>

              <p className="text-[10px] text-center text-slate-400">
                Add <code>RAZORPAY_KEY_ID</code> & <code>RAZORPAY_KEY_SECRET</code> in <code>.env</code> to switch to live Razorpay Checkout.
              </p>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
