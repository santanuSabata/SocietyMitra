import { useEffect, useState } from 'react';
import {
  Crown,
  ShieldCheck,
  CreditCard,
  Smartphone,
  Landmark,
  CheckCircle2,
  Loader2,
  Lock,
  X,
  AlertTriangle,
  Receipt,
  Check,
  Minus,
} from 'lucide-react';
import { api, formatDate, formatDateTime, formatINR, getApiError } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { StatusBadge } from '../../components/StatusBadge';
import { Modal } from '../../components/Modal';
import { calculateSubscriptionGst, getExpiryNotice, type GstBreakdown } from '../../utils/platformSuite';

interface Plan {
  id: number;
  code: string;
  name: string;
  description: string;
  monthlyPrice: string;
  maxFlats: number;
}

interface Tenant {
  id: number;
  name: string;
  status: string;
  planId: number;
  currentFlats: number;
  flatsLimit: number;
  monthlyPrice: string;
  renewalDate: string | null;
}

interface SaasPayment {
  id: number;
  receiptNumber: string;
  planName: string;
  billingPeriod: string;
  subtotal?: string;
  discount?: string;
  taxableValue?: string;
  cgst?: string;
  sgst?: string;
  amount: string;
  method: string;
  transactionRef: string | null;
  status: string;
  paidAt: string;
}

interface BillingOverview {
  gateway: {
    isEnabled: boolean;
    mode: 'live' | 'demo';
    companyName: string;
    themeColor: string;
  };
  tenant: Tenant | null;
  currentPlan: Plan | null;
  plans: Plan[];
  paymentHistory: SaasPayment[];
}

interface OrderResponse {
  order: {
    mode: 'live' | 'demo';
    keyId: string;
    orderId: string;
    amount: number;
    currency: string;
    displayName?: string;
    themeColor?: string;
  };
  tenant: { id: number; name: string };
  plan: {
    id: number;
    name: string;
    amountRupees: number;
    billingMonths: number;
    gst?: GstBreakdown;
  };
  prefill: { name: string; email: string; contact: string };
  demoPaymentId?: string;
  demoSignature?: string;
}

const PLAN_MATRIX = [
  { feature: 'Max Flats', basic: 'Up to 50', pro: 'Up to 200', enterprise: 'Unlimited' },
  { feature: 'Resident Management & Helpdesk', basic: true, pro: true, enterprise: true },
  { feature: 'Maintenance Billing & Receipts', basic: true, pro: true, enterprise: true },
  { feature: 'Double-Entry Accounting', basic: false, pro: true, enterprise: true },
  { feature: 'Visitor Gate & QR Automation', basic: false, pro: true, enterprise: true },
  { feature: 'Online Payments & GST Invoices', basic: false, pro: true, enterprise: true },
  { feature: '10 Live Reports (PDF / Excel / CSV)', basic: false, pro: true, enterprise: true },
  { feature: 'Advanced Analytics & Custom Integrations', basic: false, pro: false, enterprise: true },
  { feature: 'Priority Dedicated Support', basic: false, pro: false, enterprise: true },
];

export function SaasSubscriptionPage() {
  const { notify } = useToast();
  const [data, setData] = useState<BillingOverview | null>(null);
  const [months, setMonths] = useState(12);
  const [busyPlanId, setBusyPlanId] = useState<number | null>(null);
  const [demoOrder, setDemoOrder] = useState<OrderResponse | null>(null);
  const [invoiceModal, setInvoiceModal] = useState<SaasPayment | null>(null);
  const [method, setMethod] = useState<'upi' | 'card' | 'netbanking'>('upi');
  const [paying, setPaying] = useState(false);

  const load = async () => {
    try {
      const res = await api.get<BillingOverview>('/saas-billing/overview');
      setData(res.data);
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleStartTrial = async () => {
    try {
      const { data: res } = await api.post('/saas-billing/start-trial');
      notify(`14-day free trial active until ${formatDate(res.renewalDate)}.`);
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const startPlanPayment = async (plan: Plan) => {
    if (!data?.tenant) return;
    setBusyPlanId(plan.id);
    try {
      const { data: ord } = await api.post<OrderResponse>('/saas-billing/create-order', {
        planId: plan.id,
        tenantId: data.tenant.id,
        billingMonths: months,
      });
      setDemoOrder(ord);
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setBusyPlanId(null);
    }
  };

  const handleConfirmDemo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!demoOrder) return;
    setPaying(true);
    try {
      const { data: v } = await api.post('/saas-billing/verify', {
        tenantId: demoOrder.tenant.id,
        planId: demoOrder.plan.id,
        billingMonths: demoOrder.plan.billingMonths,
        razorpay_order_id: demoOrder.order.orderId,
        razorpay_payment_id: demoOrder.demoPaymentId,
        razorpay_signature: demoOrder.demoSignature,
        method,
      });
      notify(`Subscription updated! GST Invoice: ${v.payment.receiptNumber}`);
      setDemoOrder(null);
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setPaying(false);
    }
  };

  if (!data) {
    return <div className="h-72 rounded-2xl bg-slate-200/70 dark:bg-slate-800 animate-pulse" />;
  }

  const expiry = getExpiryNotice(data.tenant?.renewalDate);

  return (
    <div className="space-y-6">
      {/* Current Subscription Banner */}
      <div className="rounded-3xl bg-[#0f2747] text-white p-6 sm:p-7 shadow-lg flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
            <Crown className="w-4 h-4" />
            Society Mitra SaaS Subscription
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold mt-1">
            {data.tenant?.name || 'Your Society'} — {data.currentPlan?.name || 'Starter'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-200 mt-1 tabular-nums">
            Status: <strong className="uppercase">{data.tenant?.status || 'active'}</strong> ·{' '}
            {data.tenant?.currentFlats || 0} / {data.tenant?.flatsLimit || 200} flats · Renewal:{' '}
            <strong>{formatDate(data.tenant?.renewalDate)}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data.tenant?.status !== 'trial' && (
            <button
              type="button"
              onClick={handleStartTrial}
              className="px-3.5 py-2 rounded-xl border border-white/25 hover:bg-white/10 text-xs font-semibold whitespace-nowrap"
            >
              Activate 14-Day Free Trial
            </button>
          )}
          <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600/90 text-xs font-semibold whitespace-nowrap">
            <ShieldCheck className="w-4 h-4" />
            18% GST Invoices Included
          </span>
        </div>
      </div>

      {/* Automatic Expiry Alert */}
      {expiry.level !== 'none' && expiry.message && (
        <div
          className={`rounded-2xl border p-4 flex items-center gap-3 text-sm ${
            expiry.level === 'expired'
              ? 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-200'
              : 'bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-200'
          }`}
        >
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <span>{expiry.message}</span>
        </div>
      )}

      {/* Billing Duration Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-[#0f2747] dark:text-white">
            Choose, Upgrade, or Renew Plan
          </h2>
          <p className="text-xs text-slate-500">
            Save 15% automatically on annual (12-month) billing. Prices exclude 18% GST (9% CGST + 9% SGST).
          </p>
        </div>
        <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
          {[1, 3, 6, 12].map((m) => (
            <button
              key={m}
              onClick={() => setMonths(m)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                months === m
                  ? 'bg-[#0f2747] text-white dark:bg-emerald-600'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {m === 12 ? 'Annual (-15%)' : `${m} Mo`}
            </button>
          ))}
        </div>
      </div>

      {/* Plans Grid */}
      <div className="grid gap-4 md:grid-cols-3">
        {data.plans.map((p) => {
          const isCurrent = data.currentPlan?.id === p.id;
          const gst = calculateSubscriptionGst(Number(p.monthlyPrice || 0), months);
          return (
            <div
              key={p.id}
              className={`saas-card p-6 flex flex-col justify-between space-y-5 ${
                isCurrent ? 'ring-2 ring-emerald-600' : ''
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-xl font-bold text-[#0f2747] dark:text-white">{p.name}</h3>
                  {isCurrent && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Current
                    </span>
                  )}
                </div>
                <p className="mt-2 font-display text-3xl font-bold text-[#0f2747] dark:text-white tabular-nums">
                  {formatINR(gst.taxableValue)}
                  <span className="text-xs font-normal text-slate-500">
                    {' '}
                    / {months} {months === 1 ? 'mo' : 'mos'}
                  </span>
                </p>
                <p className="text-xs text-slate-500 mt-1 tabular-nums">
                  {formatINR(p.monthlyPrice)}/mo · Up to {p.maxFlats >= 99999 ? 'Unlimited' : p.maxFlats.toLocaleString('en-IN')} flats
                </p>
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
                  Total incl. 18% GST: {formatINR(gst.grandTotal)}
                  {gst.discount > 0 ? ` (Saved ${formatINR(gst.discount)})` : ''}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-3 leading-relaxed">
                  {p.description}
                </p>
              </div>
              <button
                disabled={busyPlanId === p.id}
                onClick={() => startPlanPayment(p)}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {busyPlanId === p.id ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CreditCard className="w-4 h-4" />
                )}
                {isCurrent ? 'Renew Plan' : `Switch to ${p.name}`}
              </button>
            </div>
          );
        })}
      </div>

      {/* Plan Comparison Matrix */}
      <section className="saas-card overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800">
          <h2 className="font-display text-base font-bold text-[#0f2747] dark:text-white">
            Feature Comparison Matrix
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3 font-semibold">Capability</th>
                <th className="px-4 py-3 font-semibold text-center">Basic</th>
                <th className="px-4 py-3 font-semibold text-center">Professional</th>
                <th className="px-4 py-3 font-semibold text-center">Enterprise</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {PLAN_MATRIX.map((row) => (
                <tr key={row.feature}>
                  <td className="px-4 py-2.5 text-slate-700 dark:text-slate-200">{row.feature}</td>
                  {[row.basic, row.pro, row.enterprise].map((val, i) => (
                    <td key={i} className="px-4 py-2.5 text-center tabular-nums">
                      {typeof val === 'string' ? (
                        <span className="font-semibold text-[#0f2747] dark:text-white">{val}</span>
                      ) : val ? (
                        <Check className="w-4 h-4 text-emerald-600 mx-auto" />
                      ) : (
                        <Minus className="w-4 h-4 text-slate-300 dark:text-slate-600 mx-auto" />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Payment History & GST Invoices */}
      <section className="saas-card overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800">
          <h2 className="font-display text-base font-bold text-[#0f2747] dark:text-white">
            Payment History & GST Invoices ({data.paymentHistory.length})
          </h2>
        </div>
        {data.paymentHistory.length === 0 ? (
          <p className="p-6 text-center text-xs text-slate-500">No subscription invoices yet.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.paymentHistory.map((h) => (
              <div key={h.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-sm">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">
                    {h.planName} · <span className="font-mono text-xs">{h.receiptNumber}</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    {h.billingPeriod} · {String(h.method || 'upi').toUpperCase()} · {formatDateTime(h.paidAt)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <p className="font-bold tabular-nums">{formatINR(h.amount)}</p>
                    <StatusBadge status={h.status} />
                  </div>
                  <button
                    type="button"
                    onClick={() => setInvoiceModal(h)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Receipt className="w-3.5 h-3.5" /> GST Invoice
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Checkout Modal with GST Breakdown */}
      {demoOrder && (
        <div
          className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/70 backdrop-blur-sm"
          onClick={() => !paying && setDemoOrder(null)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#0f2747] text-white p-5 flex items-start justify-between">
              <div>
                <p className="text-xs text-emerald-300 font-semibold">Society Mitra Checkout</p>
                <p className="text-sm font-bold mt-1">
                  {demoOrder.plan.name} × {demoOrder.plan.billingMonths} mo ({demoOrder.tenant.name})
                </p>
                <p className="font-display text-2xl font-bold tabular-nums mt-2">
                  {formatINR(demoOrder.plan.amountRupees)}
                </p>
              </div>
              <button disabled={paying} onClick={() => setDemoOrder(null)} className="p-1.5 rounded-lg bg-white/10">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmDemo} className="p-5 space-y-4">
              {demoOrder.plan.gst && (
                <div className="text-xs space-y-1 bg-slate-50 dark:bg-slate-800/60 p-3 rounded-xl tabular-nums">
                  <div className="flex justify-between"><span>Subtotal</span><span>{formatINR(demoOrder.plan.gst.subtotal)}</span></div>
                  {demoOrder.plan.gst.discount > 0 && (
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                      <span>Annual Discount (15%)</span>
                      <span>-{formatINR(demoOrder.plan.gst.discount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between"><span>CGST (9%)</span><span>{formatINR(demoOrder.plan.gst.cgst)}</span></div>
                  <div className="flex justify-between"><span>SGST (9%)</span><span>{formatINR(demoOrder.plan.gst.sgst)}</span></div>
                  <div className="flex justify-between font-bold pt-1 border-t border-slate-200 dark:border-slate-700">
                    <span>Grand Total</span><span>{formatINR(demoOrder.plan.gst.grandTotal)}</span>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2">
                {[
                  { key: 'upi', label: 'UPI / QR', icon: Smartphone },
                  { key: 'card', label: 'Card', icon: CreditCard },
                  { key: 'netbanking', label: 'Bank', icon: Landmark },
                ].map(({ key, label, icon: Icon }) => (
                  <button
                    type="button"
                    key={key}
                    onClick={() => setMethod(key as typeof method)}
                    className={`flex flex-col items-center gap-1 p-3 rounded-xl border text-xs font-semibold ${
                      method === key
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                    {label}
                  </button>
                ))}
              </div>
              <button
                type="submit"
                disabled={paying}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {paying ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Processing...
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" /> Confirm Payment ({formatINR(demoOrder.plan.amountRupees)})
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* GST Invoice Modal */}
      <Modal
        open={Boolean(invoiceModal)}
        onClose={() => setInvoiceModal(null)}
        title={`Tax Invoice · ${invoiceModal?.receiptNumber || ''}`}
      >
        {invoiceModal && (
          <div className="space-y-4 text-sm">
            <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
              <p className="font-bold text-[#0f2747] dark:text-white">Society Mitra Platform Pvt. Ltd.</p>
              <p className="text-xs text-slate-500">Smart Living. Simple Management. · GST Tax Invoice</p>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div><span className="text-slate-500">Plan:</span> <strong>{invoiceModal.planName}</strong></div>
              <div><span className="text-slate-500">Period:</span> <strong>{invoiceModal.billingPeriod}</strong></div>
              <div><span className="text-slate-500">Method:</span> <strong className="uppercase">{invoiceModal.method}</strong></div>
              <div><span className="text-slate-500">Paid On:</span> <strong>{formatDateTime(invoiceModal.paidAt)}</strong></div>
            </div>
            <div className="bg-slate-50 dark:bg-slate-800/60 p-3 rounded-xl text-xs space-y-1 tabular-nums">
              {invoiceModal.taxableValue && (
                <div className="flex justify-between"><span>Taxable Value</span><span>{formatINR(invoiceModal.taxableValue)}</span></div>
              )}
              {invoiceModal.cgst && (
                <div className="flex justify-between"><span>CGST (9%)</span><span>{formatINR(invoiceModal.cgst)}</span></div>
              )}
              {invoiceModal.sgst && (
                <div className="flex justify-between"><span>SGST (9%)</span><span>{formatINR(invoiceModal.sgst)}</span></div>
              )}
              <div className="flex justify-between font-bold text-sm pt-1 border-t border-slate-200 dark:border-slate-700">
                <span>Total Paid</span><span>{formatINR(invoiceModal.amount)}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="w-full py-2 rounded-xl bg-[#0f2747] hover:bg-[#163661] text-white text-xs font-bold no-print"
            >
              Print / Save GST Invoice PDF
            </button>
          </div>
        )}
      </Modal>
    </div>
  );
}
