import { useEffect, useMemo, useState } from 'react';
import { ReceiptIndianRupee, Plus, CreditCard, Search, ShieldCheck, Settings2 } from 'lucide-react';
import { api, formatDate, formatINR, getApiError } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { StatusBadge } from '../../components/StatusBadge';
import { Modal } from '../../components/Modal';
import { ReceiptModal } from '../../components/ReceiptModal';
import { RazorpayPayButton } from '../../components/RazorpayCheckoutModal';
import { RazorpaySettingsModal } from '../../components/RazorpaySettingsModal';
import {
  FinanceAnalyticsPanel,
  FinanceExpense,
  FinancePayment,
} from '../../components/FinanceCharts';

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

const PAGE_SIZE = 50;

export function BillingPage() {
  const { notify } = useToast();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<FinancePayment[]>([]);
  const [expenses, setExpenses] = useState<FinanceExpense[]>([]);
  const [chartsLoading, setChartsLoading] = useState(true);
  const [gatewayMode, setGatewayMode] = useState<'live' | 'demo'>('demo');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [towerFilter, setTowerFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [genOpen, setGenOpen] = useState(false);
  const [payInvoice, setPayInvoice] = useState<Invoice | null>(null);
  const [receipt, setReceipt] = useState<{
    receiptNumber: string;
    invoiceNumber: string;
    flatNumber: string;
    amount: string | number;
    method: string;
    transactionRef?: string | null;
    paidAt: string;
  } | null>(null);

  const now = new Date();
  const [genForm, setGenForm] = useState({
    billingMonth: now.getMonth() === 11 ? 1 : now.getMonth() + 2,
    billingYear: now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear(),
    baseAmount: 1500,
    perSqftRate: 2.5,
    waterCharge: 400,
    sinkingFund: 500,
    latePenalty: 0,
    dueDate: new Date(now.getTime() + 15 * 86400000).toISOString().split('T')[0],
  });

  const [payForm, setPayForm] = useState({ method: 'upi', transactionRef: '' });

  const load = async () => {
    try {
      const [invRes, payRes, expRes, cfgRes] = await Promise.all([
        api.get<{ invoices: Invoice[] }>('/billing/invoices'),
        api.get<{ payments: FinancePayment[] }>('/billing/payments'),
        api.get<{ expenses: FinanceExpense[] }>('/billing/expenses'),
        api.get<{ mode: 'live' | 'demo' }>('/razorpay/config'),
      ]);
      setInvoices(invRes.data.invoices);
      setPayments(payRes.data.payments || []);
      setExpenses(expRes.data.expenses || []);
      setGatewayMode(cfgRes.data.mode);
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setChartsLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, towerFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (statusFilter !== 'ALL' && inv.status !== statusFilter) return false;
      if (towerFilter !== 'ALL' && !inv.flatNumber.startsWith(`${towerFilter}-`)) return false;
      if (!q) return true;
      return (
        inv.flatNumber.toLowerCase().includes(q) ||
        inv.invoiceNumber.toLowerCase().includes(q)
      );
    });
  }, [invoices, search, statusFilter, towerFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const sliceStart = (page - 1) * PAGE_SIZE;

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const { data } = await api.post('/billing/invoices/generate', genForm);
      notify(
        `Generated ${data.createdCount} invoices (${data.skippedFlats.length} skipped as already billed).`
      );
      setGenOpen(false);
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payInvoice) return;
    try {
      const { data } = await api.post('/billing/payments', {
        invoiceId: payInvoice.id,
        amount: Number(payInvoice.totalAmount),
        method: payForm.method,
        transactionRef: payForm.transactionRef || undefined,
      });
      notify(`Payment recorded for ${payInvoice.flatNumber}!`);
      setReceipt({
        receiptNumber: data.payment.receiptNumber,
        invoiceNumber: payInvoice.invoiceNumber,
        flatNumber: payInvoice.flatNumber,
        amount: data.payment.amount,
        method: data.payment.method,
        transactionRef: data.payment.transactionRef,
        paidAt: data.payment.paidAt,
      });
      setPayInvoice(null);
      setPayForm({ method: 'upi', transactionRef: '' });
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Maintenance Billing & Dues
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {invoices.length} total invoices — filter by tower, status, or search by flat number.
          </p>
        </div>
        <button
          onClick={() => setGenOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
        >
          <Plus className="w-4 h-4" />
          Generate Monthly Bills
        </button>
      </div>

      {/* Razorpay Gateway Banner */}
      <div className="saas-card p-4 flex flex-wrap items-center justify-between gap-3 border-l-4 border-l-[#072654] dark:border-l-sky-400">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-[#072654] text-sky-300">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              Razorpay Payment Gateway{' '}
              <span className="ml-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                {gatewayMode === 'live' ? 'LIVE CONNECTED' : 'TEST / DEMO MODE'}
              </span>
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {gatewayMode === 'live'
                ? 'Live Razorpay orders & HMAC-SHA256 verification active.'
                : 'Configure your Razorpay Key ID & Secret here — or test immediately in Demo Mode.'}
            </p>
          </div>
        </div>
        <button
          onClick={() => setSettingsOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#072654] hover:bg-[#0c3673] text-white text-xs font-bold shadow-sm"
        >
          <Settings2 className="w-4 h-4" />
          Configure Razorpay API Keys
        </button>
      </div>

      <FinanceAnalyticsPanel
        invoices={invoices}
        payments={payments}
        expenses={expenses}
        loading={chartsLoading}
        title="Billing Collection Trends & Expense Breakdown"
      />

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3">
        <div className="relative w-full sm:flex-1 sm:max-w-xs">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search flat or invoice #..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          />
        </div>
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          <select
            value={towerFilter}
            onChange={(e) => setTowerFilter(e.target.value)}
            className="shrink-0 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium"
          >
            <option value="ALL">All Towers</option>
            {['A', 'B', 'C', 'D', 'E', 'F'].map((c) => (
              <option key={c} value={c}>Tower {c}</option>
            ))}
          </select>
          {['ALL', 'paid', 'pending', 'overdue'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-semibold capitalize ${
                statusFilter === st
                  ? 'bg-emerald-600 text-white'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700'
              }`}
            >
              {st === 'ALL' ? 'All' : st}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
        {/* Mobile Card View */}
        <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {filtered.slice(sliceStart, sliceStart + PAGE_SIZE).map((inv) => (
            <div key={inv.id} className="p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-bold text-slate-900 dark:text-white">
                    Flat {inv.flatNumber} <span className="text-xs font-normal text-slate-500">• {inv.billingMonth}/{inv.billingYear}</span>
                  </p>
                  <p className="font-mono text-[11px] text-slate-500">{inv.invoiceNumber}</p>
                </div>
                <StatusBadge status={inv.status} />
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                    {formatINR(inv.totalAmount)}
                  </p>
                  <p className="text-[11px] text-slate-500">Due {formatDate(inv.dueDate)}</p>
                </div>
                {inv.status !== 'paid' ? (
                  <button
                    onClick={() => setPayInvoice(inv)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                  >
                    <CreditCard className="w-3.5 h-3.5" /> Record Pay
                  </button>
                ) : (
                  <span className="text-xs text-slate-400">Settled</span>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Desktop Table View */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Invoice #</th>
                <th className="px-4 py-3">Flat</th>
                <th className="px-4 py-3">Period</th>
                <th className="px-4 py-3">Base + Area</th>
                <th className="px-4 py-3">Water/Park/Sink</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Due Date</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.slice(sliceStart, sliceStart + PAGE_SIZE).map((inv) => (
                <tr key={inv.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3 font-mono text-xs">{inv.invoiceNumber}</td>
                  <td className="px-4 py-3 font-bold">{inv.flatNumber}</td>
                  <td className="px-4 py-3">{inv.billingMonth}/{inv.billingYear}</td>
                  <td className="px-4 py-3 tabular-nums text-xs">
                    {formatINR(Number(inv.baseAmount) + Number(inv.areaCharge))}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-xs">
                    {formatINR(
                      Number(inv.waterCharge) + Number(inv.parkingCharge) + Number(inv.sinkingFund)
                    )}
                  </td>
                  <td className="px-4 py-3 font-bold tabular-nums">{formatINR(inv.totalAmount)}</td>
                  <td className="px-4 py-3 text-xs">{formatDate(inv.dueDate)}</td>
                  <td className="px-4 py-3"><StatusBadge status={inv.status} /></td>
                  <td className="px-4 py-3 text-right">
                    {inv.status !== 'paid' ? (
                      <button
                        onClick={() => setPayInvoice(inv)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                      >
                        <CreditCard className="w-3.5 h-3.5" /> Record Pay
                      </button>
                    ) : (
                      <span className="text-xs text-slate-400">Settled</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
          <span>
            Showing {filtered.length === 0 ? 0 : sliceStart + 1}–{Math.min(sliceStart + PAGE_SIZE, filtered.length)} of {filtered.length}
          </span>
          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40"
            >
              Prev
            </button>
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              Page {page} / {totalPages}
            </span>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Generate Bills Modal */}
      <Modal open={genOpen} onClose={() => setGenOpen(false)} title="Automated Invoice Generator" subtitle="Generates bills for all occupied units">
        <form onSubmit={handleGenerate} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-medium">
              Month (1–12)
              <input
                type="number"
                min={1}
                max={12}
                value={genForm.billingMonth}
                onChange={(e) => setGenForm({ ...genForm, billingMonth: Number(e.target.value) })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </label>
            <label className="text-xs font-medium">
              Year
              <input
                type="number"
                value={genForm.billingYear}
                onChange={(e) => setGenForm({ ...genForm, billingYear: Number(e.target.value) })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-medium">
              Base Amount (₹)
              <input
                type="number"
                value={genForm.baseAmount}
                onChange={(e) => setGenForm({ ...genForm, baseAmount: Number(e.target.value) })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </label>
            <label className="text-xs font-medium">
              Per sq.ft Rate (₹)
              <input
                type="number"
                step="0.1"
                value={genForm.perSqftRate}
                onChange={(e) => setGenForm({ ...genForm, perSqftRate: Number(e.target.value) })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-medium">
              Water Charge (₹)
              <input
                type="number"
                value={genForm.waterCharge}
                onChange={(e) => setGenForm({ ...genForm, waterCharge: Number(e.target.value) })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </label>
            <label className="text-xs font-medium">
              Sinking Fund (₹)
              <input
                type="number"
                value={genForm.sinkingFund}
                onChange={(e) => setGenForm({ ...genForm, sinkingFund: Number(e.target.value) })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </label>
          </div>
          <label className="block text-xs font-medium">
            Due Date
            <input
              type="date"
              required
              value={genForm.dueDate}
              onChange={(e) => setGenForm({ ...genForm, dueDate: e.target.value })}
              className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </label>
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
          >
            <ReceiptIndianRupee className="w-4 h-4" />
            Generate Monthly Invoices
          </button>
        </form>
      </Modal>

      {/* Record Payment Modal */}
      <Modal
        open={Boolean(payInvoice)}
        onClose={() => setPayInvoice(null)}
        title={`Record Payment — ${payInvoice?.flatNumber || ''}`}
        subtitle={payInvoice?.invoiceNumber}
      >
        {payInvoice && (
          <form onSubmit={handlePay} className="space-y-4">
            <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 flex justify-between items-center">
              <span className="text-sm text-emerald-800 dark:text-emerald-200">Amount Due</span>
              <span className="text-xl font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                {formatINR(payInvoice.totalAmount)}
              </span>
            </div>
            <select
              value={payForm.method}
              onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="upi">UPI</option>
              <option value="netbanking">NetBanking</option>
              <option value="card">Card</option>
              <option value="cash">Cash</option>
              <option value="cheque">Cheque</option>
            </select>
            <input
              placeholder="Transaction Ref / Cheque No. (optional)"
              value={payForm.transactionRef}
              onChange={(e) => setPayForm({ ...payForm, transactionRef: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
            >
              Confirm Payment & Issue Receipt
            </button>
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-col gap-2">
              <p className="text-[11px] text-center text-slate-400">OR collect online via Razorpay</p>
              <RazorpayPayButton
                invoiceId={payInvoice.id}
                amount={payInvoice.totalAmount}
                label="Open Razorpay Checkout"
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#072654] hover:bg-[#0c3673] text-white text-sm font-bold"
                onSuccess={(rcp) => {
                  setPayInvoice(null);
                  setReceipt(rcp);
                  load();
                }}
              />
            </div>
          </form>
        )}
      </Modal>

      <ReceiptModal open={Boolean(receipt)} onClose={() => setReceipt(null)} receipt={receipt} />
      <RazorpaySettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onSaved={load}
      />
    </div>
  );
}
