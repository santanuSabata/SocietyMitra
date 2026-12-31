import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Wallet, TrendingUp, TrendingDown, Plus, Scale, CheckCircle2, Briefcase } from 'lucide-react';
import { api, formatDate, formatINR, getApiError } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { KpiCard } from '../../components/KpiCard';
import { StatusBadge } from '../../components/StatusBadge';
import { Modal } from '../../components/Modal';
import {
  FinanceAnalyticsPanel,
  FinanceInvoice,
  FinancePayment,
} from '../../components/FinanceCharts';

interface Summary {
  totalIncome: number;
  totalExpenses: number;
  netBalance: number;
}
interface Expense {
  id: number;
  voucherNumber: string;
  category: string;
  vendorName: string;
  description: string;
  amount: string;
  expenseDate: string;
  status: string;
}
interface CoaAccount {
  id: number;
  code: string;
  name: string;
  accountType: string;
  totalDebit: number;
  totalCredit: number;
  balance: number;
}
interface TrialBalance {
  rows: { id: number; code: string; name: string; accountType: string; debit: number; credit: number }[];
  grandDebit: number;
  grandCredit: number;
  balanced: boolean;
}

export function AccountingPage() {
  const { notify } = useToast();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [invoices, setInvoices] = useState<FinanceInvoice[]>([]);
  const [payments, setPayments] = useState<FinancePayment[]>([]);
  const [chartsLoading, setChartsLoading] = useState(true);
  const [coa, setCoa] = useState<CoaAccount[]>([]);
  const [tb, setTb] = useState<TrialBalance | null>(null);
  const [open, setOpen] = useState(false);
  const [jvOpen, setJvOpen] = useState(false);

  const [form, setForm] = useState({
    category: 'repairs',
    vendorName: '',
    description: '',
    amount: '',
    expenseDate: new Date().toISOString().split('T')[0],
    status: 'paid',
  });
  const [jvForm, setJvForm] = useState({
    description: '',
    debitAccountId: '',
    creditAccountId: '',
    amount: '',
    entryDate: new Date().toISOString().split('T')[0],
  });

  const load = async () => {
    try {
      const [s, e, inv, pay, c, t] = await Promise.all([
        api.get<Summary>('/billing/summary'),
        api.get<{ expenses: Expense[] }>('/billing/expenses'),
        api.get<{ invoices: FinanceInvoice[] }>('/billing/invoices'),
        api.get<{ payments: FinancePayment[] }>('/billing/payments'),
        api.get<{ accounts: CoaAccount[] }>('/accounting/coa'),
        api.get<TrialBalance>('/accounting/trial-balance'),
      ]);
      setSummary(s.data);
      setExpenses(e.data.expenses);
      setInvoices(inv.data.invoices || []);
      setPayments(pay.data.payments || []);
      setCoa(c.data.accounts);
      setTb(t.data);
      if (c.data.accounts.length >= 2 && !jvForm.debitAccountId) {
        setJvForm((p) => ({
          ...p,
          debitAccountId: String(c.data.accounts[0].id),
          creditAccountId: String(c.data.accounts[1].id),
        }));
      }
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setChartsLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/billing/expenses', { ...form, amount: Number(form.amount) });
      notify('Expense voucher recorded!');
      setOpen(false);
      setForm({
        category: 'repairs',
        vendorName: '',
        description: '',
        amount: '',
        expenseDate: new Date().toISOString().split('T')[0],
        status: 'paid',
      });
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handlePostJv = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(jvForm.amount);
    try {
      await api.post('/accounting/journals', {
        entryDate: jvForm.entryDate,
        description: jvForm.description,
        lines: [
          { accountId: Number(jvForm.debitAccountId), debit: amt, credit: 0 },
          { accountId: Number(jvForm.creditAccountId), debit: 0, credit: amt },
        ],
      });
      notify('Balanced double-entry journal posted!');
      setJvOpen(false);
      setJvForm((p) => ({ ...p, description: '', amount: '' }));
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Double-Entry Accounting & Trial Balance
          </h1>
          <p className="text-sm text-slate-500">
            Chart of accounts, balanced journal vouchers, trial balance & expense ledger.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/vendors"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold"
          >
            <Briefcase className="w-4 h-4 text-emerald-600" /> Vendors & Bills
          </Link>
          <button
            onClick={() => setJvOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold"
          >
            <Scale className="w-4 h-4" /> Post Journal Entry
          </button>
          <button
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
          >
            <Plus className="w-4 h-4" /> Log Expense
          </button>
        </div>
      </div>

      {summary && (
        <div className="grid gap-4 sm:grid-cols-3">
          <KpiCard title="Total Income" value={formatINR(summary.totalIncome)} icon={TrendingUp} tone="emerald" />
          <KpiCard title="Total Expenses" value={formatINR(summary.totalExpenses)} icon={TrendingDown} tone="rose" />
          <KpiCard title="Net Balance" value={formatINR(summary.netBalance)} icon={Wallet} tone="sky" />
        </div>
      )}

      <FinanceAnalyticsPanel
        invoices={invoices}
        payments={payments}
        expenses={expenses}
        loading={chartsLoading}
        title="Accounting Collection Trends & Expense Breakdown"
      />

      {/* Trial Balance (Double-Entry Verification) */}
      {tb && (
        <section className="saas-card overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold">Trial Balance (General Ledger)</h2>
              <p className="text-xs text-slate-500">Enforces Debit = Credit on every journal voucher.</p>
            </div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4" />
              {tb.balanced ? 'BALANCED' : 'UNBALANCED'}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Account Name</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3 text-right">Debit (₹)</th>
                  <th className="px-4 py-3 text-right">Credit (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {tb.rows.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 font-mono text-xs">{r.code}</td>
                    <td className="px-4 py-2.5 font-semibold">{r.name}</td>
                    <td className="px-4 py-2.5 capitalize text-xs text-slate-500">{r.accountType}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{r.debit > 0 ? formatINR(r.debit) : '—'}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{r.credit > 0 ? formatINR(r.credit) : '—'}</td>
                  </tr>
                ))}
                <tr className="bg-slate-50 dark:bg-slate-800/70 font-extrabold">
                  <td colSpan={3} className="px-4 py-3">Grand Total</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatINR(tb.grandDebit)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatINR(tb.grandCredit)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Expense Ledger */}
      <div className="saas-card overflow-hidden">
        <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {expenses.map((ex) => (
            <div key={ex.id} className="p-4 space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-sm">{ex.vendorName}</p>
                  <p className="text-xs text-slate-500 capitalize">{ex.category} • {formatDate(ex.expenseDate)}</p>
                </div>
                <p className="font-bold text-rose-600 tabular-nums">{formatINR(ex.amount)}</p>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">{ex.description}</p>
              <div className="flex items-center justify-between pt-1">
                <span className="font-mono text-[11px] text-slate-400">{ex.voucherNumber}</span>
                <StatusBadge status={ex.status} />
              </div>
            </div>
          ))}
        </div>
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Voucher</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Vendor</th>
                <th className="px-4 py-3">Description</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {expenses.map((ex) => (
                <tr key={ex.id}>
                  <td className="px-4 py-3 font-mono text-xs">{ex.voucherNumber}</td>
                  <td className="px-4 py-3 capitalize font-medium">{ex.category}</td>
                  <td className="px-4 py-3 font-semibold">{ex.vendorName}</td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{ex.description}</td>
                  <td className="px-4 py-3 text-xs">{formatDate(ex.expenseDate)}</td>
                  <td className="px-4 py-3 font-bold tabular-nums text-rose-600">{formatINR(ex.amount)}</td>
                  <td className="px-4 py-3"><StatusBadge status={ex.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={jvOpen} onClose={() => setJvOpen(false)} title="Post Balanced Journal Entry">
        <form onSubmit={handlePostJv} className="space-y-3">
          <input
            type="date"
            required
            value={jvForm.entryDate}
            onChange={(e) => setJvForm({ ...jvForm, entryDate: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <input
            required
            placeholder="Journal description"
            value={jvForm.description}
            onChange={(e) => setJvForm({ ...jvForm, description: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <label className="block text-xs font-semibold">
            Debit Account (Dr.)
            <select
              value={jvForm.debitAccountId}
              onChange={(e) => setJvForm({ ...jvForm, debitAccountId: e.target.value })}
              className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              {coa.map((a) => (
                <option key={a.id} value={a.id}>{a.code} — {a.name} ({a.accountType})</option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-semibold">
            Credit Account (Cr.)
            <select
              value={jvForm.creditAccountId}
              onChange={(e) => setJvForm({ ...jvForm, creditAccountId: e.target.value })}
              className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              {coa.map((a) => (
                <option key={a.id} value={a.id}>{a.code} — {a.name} ({a.accountType})</option>
              ))}
            </select>
          </label>
          <input
            type="number"
            min={1}
            required
            placeholder="Amount (₹ — posted equally to Debit & Credit)"
            value={jvForm.amount}
            onChange={(e) => setJvForm({ ...jvForm, amount: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold"
          >
            Post Balanced Journal Entry
          </button>
        </form>
      </Modal>

      <Modal open={open} onClose={() => setOpen(false)} title="Log Society Expense">
        <form onSubmit={handleAdd} className="space-y-3">
          <select
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          >
            <option value="security">Security</option>
            <option value="housekeeping">Housekeeping</option>
            <option value="lift">Lift Maintenance</option>
            <option value="electricity">Electricity</option>
            <option value="water">Water</option>
            <option value="repairs">Repairs</option>
            <option value="landscaping">Landscaping</option>
            <option value="admin">Admin</option>
            <option value="other">Other</option>
          </select>
          <input
            required
            placeholder="Vendor Name"
            value={form.vendorName}
            onChange={(e) => setForm({ ...form, vendorName: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <textarea
            required
            rows={2}
            placeholder="Expense description"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              type="number"
              required
              placeholder="Amount (₹)"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <input
              type="date"
              required
              value={form.expenseDate}
              onChange={(e) => setForm({ ...form, expenseDate: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
          >
            Save Expense Voucher
          </button>
        </form>
      </Modal>
    </div>
  );
}
