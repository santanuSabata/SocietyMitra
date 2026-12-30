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
} from 'lucide-react';
import { api, formatDate, formatDateTime, formatINR, getApiError } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { StatusBadge } from '../../components/StatusBadge';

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
  plan: { id: number; name: string; amountRupees: number; billingMonths: number };
  prefill: { name: string; email: string; contact: string };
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

export function SaasSubscriptionPage() {
  const { notify } = useToast();
  const [data, setData] = useState<BillingOverview | null>(null);
  const [months, setMonths] = useState(1);
  const [busyPlanId, setBusyPlanId] = useState<number | null>(null);
  const [demoOrder, setDemoOrder] = useState<OrderResponse | null>(null);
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

  const startPlanPayment = async (plan: Plan) => {
    if (!data?.tenant) return;
    setBusyPlanId(plan.id);
    try {
      const { data: ord } = await api.post<OrderResponse>('/saas-billing/create-order', {
        planId: plan.id,
        tenantId: data.tenant.id,
        billingMonths: months,
      });

      if (ord.order.mode === 'live') {
        const ok = await loadRazorpayScript();
        if (!ok || !window.Razorpay) {
          notify('Could not load Razorpay Checkout SDK.', 'error');
          return;
        }
        const rzp = new window.Razorpay({
          key: ord.order.keyId,
          amount: ord.order.amount,
          currency: ord.order.currency,
          name: ord.order.displayName || 'SocietyMitra SaaS',
          description: `${plan.name} Plan × ${months} mo (${data.tenant.name})`,
          order_id: ord.order.orderId,
          prefill: ord.prefill,
          theme: { color: ord.order.themeColor || '#4f46e5' },
          handler: async (resp: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            try {
              const v = await api.post('/saas-billing/verify', {
                tenantId: ord.tenant.id,
                planId: plan.id,
                billingMonths: months,
                ...resp,
                method: 'upi',
              });
              notify(`Subscription active! Receipt: ${v.data.payment.receiptNumber}`);
              load();
            } catch (err) {
              notify(getApiError(err), 'error');
            }
          },
        });
        rzp.open();
      } else {
        setDemoOrder(ord);
      }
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
      await new Promise((r) => setTimeout(r, 850));
      const { data: v } = await api.post('/saas-billing/verify', {
        tenantId: demoOrder.tenant.id,
        planId: demoOrder.plan.id,
        billingMonths: demoOrder.plan.billingMonths,
        razorpay_order_id: demoOrder.order.orderId,
        razorpay_payment_id: demoOrder.demoPaymentId,
        razorpay_signature: demoOrder.demoSignature,
        method,
      });
      notify(`Paid ${formatINR(v.payment.amount)} to ${data?.gateway.companyName || 'Super Admin'}! Receipt ${v.payment.receiptNumber}`);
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

  return (
    <div className="space-y-6">
      {/* Current Subscription Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-950 via-violet-950 to-slate-900 text-white p-5 sm:p-7 shadow-xl flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 text-[11px] font-bold text-indigo-200 uppercase">
            <Crown className="w-3.5 h-3.5 text-amber-300" />
            SocietyMitra SaaS Subscription
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold mt-2">
            {data.tenant?.name || 'Your Society'} — {data.currentPlan?.name || 'No Plan'}
          </h1>
          <p className="text-xs sm:text-sm text-indigo-100/90 mt-1">
            Status: <strong className="uppercase">{data.tenant?.status}</strong> •{' '}
            {data.tenant?.currentFlats} / {data.tenant?.flatsLimit} flats • Renewal:{' '}
            <strong>{formatDate(data.tenant?.renewalDate)}</strong>
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/15 backdrop-blur text-xs font-bold">
          <ShieldCheck className="w-4 h-4 text-emerald-300" />
          Pay to: {data.gateway.companyName} ({data.gateway.mode === 'live' ? 'Live' : 'Test Mode'})
        </span>
      </div>

      {/* Billing Duration Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-lg font-bold">Choose or Renew SaaS Plan</h2>
        <div className="inline-flex p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
          {[1, 3, 6, 12].map((m) => (
            <button
              key={m}
              onClick={() => setMonths(m)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                months === m
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {m} {m === 1 ? 'Month' : 'Months'}
            </button>
          ))}
        </div>
      </div>

      {/* Plans Grid */}
      <div className="grid gap-4 md:grid-cols-3">
        {data.plans.map((p) => {
          const isCurrent = data.currentPlan?.id === p.id;
          const total = Number(p.monthlyPrice) * months;
          return (
            <div
              key={p.id}
              className={`saas-card p-6 flex flex-col justify-between space-y-5 ${
                isCurrent ? 'ring-2 ring-indigo-500' : ''
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-xl font-extrabold">{p.name}</h3>
                  {isCurrent && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-300">
                      <CheckCircle2 className="w-3 h-3" /> CURRENT
                    </span>
                  )}
                </div>
                <p className="mt-2 font-display text-3xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {formatINR(total)}
                  <span className="text-xs font-medium text-slate-500">
                    {' '}
                    / {months} {months === 1 ? 'mo' : 'mos'}
                  </span>
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {formatINR(p.monthlyPrice)}/mo • Up to {p.maxFlats.toLocaleString('en-IN')} flats
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-3 leading-relaxed">
                  {p.description}
                </p>
              </div>
              <button
                disabled={busyPlanId === p.id || !data.gateway.isEnabled}
                onClick={() => startPlanPayment(p)}
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {busyPlanId === p.id ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CreditCard className="w-4 h-4" />
                )}
                {isCurrent ? `Renew via Razorpay` : `Pay & Switch to ${p.name}`}
              </button>
            </div>
          );
        })}
      </div>

      {/* Payment History */}
      <section className="saas-card overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800">
          <h2 className="font-display text-base font-bold">
            SaaS Subscription Receipts ({data.paymentHistory.length})
          </h2>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {data.paymentHistory.map((h) => (
            <div key={h.id} className="p-4 flex items-center justify-between gap-3 text-sm">
              <div>
                <p className="font-semibold">
                  {h.planName} Plan • <span className="font-mono text-xs">{h.receiptNumber}</span>
                </p>
                <p className="text-xs text-slate-500">
                  {h.billingPeriod} • {h.method.toUpperCase()} • {formatDateTime(h.paidAt)}
                </p>
              </div>
              <div className="text-right">
                <p className="font-bold tabular-nums">{formatINR(h.amount)}</p>
                <StatusBadge status={h.status} />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Super Admin Razorpay Sandbox Demo Checkout Modal */}
      {demoOrder && (
        <div
          className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/70 backdrop-blur-sm"
          onClick={() => !paying && setDemoOrder(null)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-gradient-to-r from-indigo-900 to-[#072654] text-white p-5 flex items-start justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-display font-extrabold">{data.gateway.companyName}</span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-400 text-slate-950 uppercase">
                    Test Mode
                  </span>
                </div>
                <p className="text-xs text-indigo-100 mt-1">
                  {demoOrder.plan.name} Plan × {demoOrder.plan.billingMonths} mo ({demoOrder.tenant.name})
                </p>
                <p className="font-display text-2xl font-extrabold tabular-nums mt-2">
                  {formatINR(demoOrder.plan.amountRupees)}
                </p>
              </div>
              <button disabled={paying} onClick={() => setDemoOrder(null)} className="p-1.5 rounded-lg bg-white/10">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmDemo} className="p-5 space-y-4">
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
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                    {label}
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> Verified via Super Admin Razorpay
                </span>
                <span className="font-mono truncate max-w-[160px]">{demoOrder.order.orderId}</span>
              </div>
              <button
                type="submit"
                disabled={paying}
                className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {paying ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Processing...
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" /> Pay {formatINR(demoOrder.plan.amountRupees)}
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
