import { useEffect, useMemo, useState } from 'react';
import { BookOpen, Plus, Trash2, CheckCircle2, AlertCircle, Scale } from 'lucide-react';
import { formatINR, getApiError } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { createRecord, listRecords } from '../../firebase/store';
import {
  validateJournalEntry,
  type JournalLineInput,
} from '../../utils/enterpriseFeatures';

interface SavedJournal {
  id: number;
  voucherNumber: string;
  entryDate: string;
  voucherType: 'journal' | 'receipt' | 'payment' | 'contra';
  narration: string;
  lines: JournalLineInput[];
  totalAmount: number;
  reconciled?: boolean;
}

const STANDARD_ACCOUNTS: { code: string; name: string; type: JournalLineInput['accountType'] }[] = [
  { code: '1000', name: 'Cash in Hand', type: 'asset' },
  { code: '1100', name: 'Society Bank Account (HDFC)', type: 'asset' },
  { code: '1200', name: 'Maintenance Receivables', type: 'asset' },
  { code: '2000', name: 'Sinking Fund Reserve', type: 'equity' },
  { code: '2100', name: 'Repair & Major Maintenance Fund', type: 'equity' },
  { code: '2200', name: 'Vendor Payables', type: 'liability' },
  { code: '4000', name: 'Monthly Maintenance Income', type: 'income' },
  { code: '4100', name: 'Clubhouse & Amenity Income', type: 'income' },
  { code: '4200', name: 'Late Payment Penalty Income', type: 'income' },
  { code: '5000', name: 'Electricity Expense', type: 'expense' },
  { code: '5100', name: 'Water Charges Expense', type: 'expense' },
  { code: '5200', name: 'Security Guarding Expense', type: 'expense' },
  { code: '5300', name: 'Housekeeping & Staff Salaries', type: 'expense' },
  { code: '5400', name: 'Lift & DG Maintenance Expense', type: 'expense' },
  { code: '5500', name: 'Gardening & Repairs', type: 'expense' },
  { code: '5600', name: 'Insurance & Admin Expenses', type: 'expense' },
];

export function FinanceLedgerPage() {
  const { notify } = useToast();
  const [tab, setTab] = useState<'journal' | 'cashbook' | 'pnl' | 'balance'>('journal');
  const [entries, setEntries] = useState<SavedJournal[]>([]);
  const [voucherType, setVoucherType] = useState<SavedJournal['voucherType']>('receipt');
  const [entryDate, setEntryDate] = useState(new Date().toISOString().split('T')[0]);
  const [narration, setNarration] = useState('');
  const [lines, setLines] = useState<JournalLineInput[]>([
    { accountCode: '1100', accountName: 'Society Bank Account (HDFC)', accountType: 'asset', debit: 5000, credit: 0 },
    { accountCode: '4000', accountName: 'Monthly Maintenance Income', accountType: 'income', debit: 0, credit: 5000 },
  ]);
  const [posting, setPosting] = useState(false);

  const load = async () => {
    try {
      const rows = await listRecords('journalEntries', 200);
      setEntries(
        rows.map((r) => ({
          id: r.id,
          voucherNumber: String(r.voucherNumber || `JV-${r.id}`),
          entryDate: String(r.entryDate || String(r.createdAt || '').slice(0, 10)),
          voucherType: (r.voucherType || 'journal') as SavedJournal['voucherType'],
          narration: String(r.narration || r.description || ''),
          lines: Array.isArray(r.lines) ? (r.lines as JournalLineInput[]) : [],
          totalAmount: Number(r.totalAmount || 0),
          reconciled: Boolean(r.reconciled),
        }))
      );
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const validation = useMemo(() => validateJournalEntry(lines), [lines]);

  const totalsByType = useMemo(() => {
    const out = { asset: 0, liability: 0, equity: 0, income: 0, expense: 0, cash: 0, bank: 0 };
    for (const e of entries) {
      for (const l of e.lines) {
        const dr = Number(l.debit || 0);
        const cr = Number(l.credit || 0);
        if (l.accountCode === '1000') out.cash += dr - cr;
        if (l.accountCode === '1100') out.bank += dr - cr;
        if (l.accountType === 'asset') out.asset += dr - cr;
        if (l.accountType === 'liability') out.liability += cr - dr;
        if (l.accountType === 'equity') out.equity += cr - dr;
        if (l.accountType === 'income') out.income += cr - dr;
        if (l.accountType === 'expense') out.expense += dr - cr;
      }
    }
    return out;
  }, [entries]);

  const updateLine = (idx: number, patch: Partial<JournalLineInput>) => {
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  };

  const handleAccountSelect = (idx: number, code: string) => {
    const acc = STANDARD_ACCOUNTS.find((a) => a.code === code);
    if (!acc) return;
    updateLine(idx, { accountCode: acc.code, accountName: acc.name, accountType: acc.type });
  };

  const handlePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validation.valid) {
      notify(validation.error || 'Cannot post unbalanced journal entry.', 'error');
      return;
    }
    setPosting(true);
    try {
      const voucherNumber = `${voucherType.slice(0, 2).toUpperCase()}-${Date.now().toString().slice(-5)}`;
      await createRecord('journalEntries', {
        voucherNumber,
        voucherType,
        entryDate,
        narration: narration.trim() || `${voucherType.toUpperCase()} voucher entry`,
        lines,
        totalAmount: validation.totalDebit,
        reconciled: false,
      });
      notify(`Posted balanced voucher ${voucherNumber}`, 'success');
      setNarration('');
      await load();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setPosting(false);
    }
  };

  const surplus = totalsByType.income - totalsByType.expense;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
          Double-Entry Ledger & Financial Statements
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Balanced journal vouchers, cashbook, bankbook, Income & Expenditure (P&L), and Balance Sheet. Unbalanced entries are blocked.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'journal', label: 'Journal & Vouchers' },
          { key: 'cashbook', label: 'Cashbook & Bankbook' },
          { key: 'pnl', label: 'Income & Expenditure (P&L)' },
          { key: 'balance', label: 'Balance Sheet' },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key as typeof tab)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
              tab === t.key
                ? 'bg-slate-900 text-white dark:bg-emerald-600'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'journal' && (
        <div className="space-y-5">
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Scale className="w-5 h-5 text-emerald-600" />
              Post Balanced Voucher
            </h2>

            <form onSubmit={handlePost} className="space-y-3">
              <div className="grid sm:grid-cols-3 gap-2.5">
                <select
                  value={voucherType}
                  onChange={(e) => setVoucherType(e.target.value as SavedJournal['voucherType'])}
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                >
                  <option value="receipt">Receipt Voucher</option>
                  <option value="payment">Payment Voucher</option>
                  <option value="journal">Journal Entry</option>
                  <option value="contra">Contra Entry</option>
                </select>
                <input
                  type="date"
                  value={entryDate}
                  onChange={(e) => setEntryDate(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                />
                <input
                  placeholder="Narration / memo"
                  value={narration}
                  onChange={(e) => setNarration(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                />
              </div>

              <div className="space-y-2">
                {lines.map((line, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <select
                      value={line.accountCode}
                      onChange={(e) => handleAccountSelect(idx, e.target.value)}
                      className="col-span-6 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                    >
                      {STANDARD_ACCOUNTS.map((a) => (
                        <option key={a.code} value={a.code}>
                          {a.code} — {a.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Debit"
                      value={line.debit || ''}
                      onChange={(e) => updateLine(idx, { debit: Number(e.target.value || 0), credit: 0 })}
                      className="col-span-2 px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-right"
                    />
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Credit"
                      value={line.credit || ''}
                      onChange={(e) => updateLine(idx, { credit: Number(e.target.value || 0), debit: 0 })}
                      className="col-span-3 px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-right"
                    />
                    <button
                      type="button"
                      disabled={lines.length <= 2}
                      onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 p-1.5 text-rose-600 disabled:opacity-30 flex justify-center"
                      aria-label="Remove line"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() =>
                    setLines((prev) => [
                      ...prev,
                      { accountCode: '5000', accountName: 'Electricity Expense', accountType: 'expense', debit: 0, credit: 0 },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:underline"
                >
                  <Plus className="w-4 h-4" /> Add Line
                </button>

                <div className="flex items-center gap-3 text-xs tabular-nums">
                  <span>Debit: <strong>{formatINR(validation.totalDebit)}</strong></span>
                  <span>Credit: <strong>{formatINR(validation.totalCredit)}</strong></span>
                  {validation.valid ? (
                    <span className="inline-flex items-center gap-1 text-emerald-600 font-semibold">
                      <CheckCircle2 className="w-4 h-4" /> Balanced
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-rose-600 font-semibold">
                      <AlertCircle className="w-4 h-4" /> Diff {formatINR(Math.abs(validation.difference))}
                    </span>
                  )}
                </div>
              </div>

              {!validation.valid && validation.error && (
                <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800 rounded-xl px-3 py-2">
                  {validation.error}
                </p>
              )}

              <button
                type="submit"
                disabled={posting || !validation.valid}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                {posting ? 'Posting...' : 'Post Balanced Journal Entry'}
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-slate-500" />
              General Ledger Entries ({entries.length})
            </h3>
            {entries.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                No double-entry vouchers posted yet. Post a balanced entry above.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {entries.map((entry) => (
                  <div key={entry.id} className="py-3 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold text-slate-900 dark:text-white">
                        <span className="font-mono text-emerald-600 mr-1.5">{entry.voucherNumber}</span>
                        {entry.narration}
                      </p>
                      <span className="font-mono font-bold tabular-nums">
                        {formatINR(entry.totalAmount)}
                      </span>
                    </div>
                    <p className="text-slate-500 capitalize">
                      {entry.voucherType} · {entry.entryDate} · {entry.lines.length} ledger lines
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'cashbook' && (
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <p className="text-xs font-semibold text-slate-500 uppercase">Cashbook Balance (1000)</p>
            <p className="text-3xl font-bold tabular-nums text-slate-900 dark:text-white mt-2">
              {formatINR(totalsByType.cash)}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <p className="text-xs font-semibold text-slate-500 uppercase">Bankbook Balance (1100)</p>
            <p className="text-3xl font-bold tabular-nums text-emerald-600 mt-2">
              {formatINR(totalsByType.bank)}
            </p>
          </div>
        </div>
      )}

      {tab === 'pnl' && (
        <div className="grid sm:grid-cols-3 gap-4">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <p className="text-xs text-slate-500 uppercase">Total Income</p>
            <p className="text-2xl font-bold tabular-nums text-emerald-600 mt-1">
              {formatINR(totalsByType.income)}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <p className="text-xs text-slate-500 uppercase">Total Expenses</p>
            <p className="text-2xl font-bold tabular-nums text-rose-600 mt-1">
              {formatINR(totalsByType.expense)}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <p className="text-xs text-slate-500 uppercase">Net Surplus / (Deficit)</p>
            <p className={`text-2xl font-bold tabular-nums mt-1 ${surplus >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
              {formatINR(surplus)}
            </p>
          </div>
        </div>
      )}

      {tab === 'balance' && (
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Assets</h3>
            <div className="flex justify-between text-xs">
              <span className="text-slate-500">Total Society Assets</span>
              <strong className="tabular-nums">{formatINR(totalsByType.asset)}</strong>
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Liabilities & Funds</h3>
            <div className="flex justify-between text-xs">
              <span className="text-slate-500">Liabilities</span>
              <strong className="tabular-nums">{formatINR(totalsByType.liability)}</strong>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-slate-500">Reserves & Funds</span>
              <strong className="tabular-nums">{formatINR(totalsByType.equity)}</strong>
            </div>
            <div className="flex justify-between text-xs border-t border-slate-200 dark:border-slate-800 pt-2">
              <span className="text-slate-500">Current Surplus</span>
              <strong className="tabular-nums text-emerald-600">{formatINR(surplus)}</strong>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
