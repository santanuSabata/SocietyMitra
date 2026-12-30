import { useEffect, useState } from 'react';
import {
  ShieldCheck,
  KeyRound,
  Eye,
  EyeOff,
  Save,
  Trash2,
  CreditCard,
  CheckCircle2,
  Settings2,
} from 'lucide-react';
import { api, formatDateTime, formatINR, getApiError } from '../../api/client';
import { useToast } from '../../context/ToastContext';

interface SettingsState {
  isEnabled: boolean;
  mode: 'test' | 'live';
  activeGatewayMode: 'live' | 'demo';
  source: 'database' | 'env' | 'demo';
  keyId: string;
  hasKeySecret: boolean;
  keySecretMasked: string;
  hasWebhookSecret: boolean;
  webhookSecretMasked: string;
  displayName: string;
  currency: string;
  themeColor: string;
  updatedAt: string | null;
}

interface Transaction {
  id: number;
  receiptNumber: string;
  invoiceNumber: string;
  flatNumber: string;
  amount: string;
  method: string;
  transactionRef: string | null;
  paidAt: string;
  notes: string | null;
}

export function PaymentSettingsPage() {
  const { notify } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [showWebhook, setShowWebhook] = useState(false);
  const [meta, setMeta] = useState<SettingsState | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [form, setForm] = useState({
    isEnabled: true,
    mode: 'test' as 'test' | 'live',
    keyId: '',
    keySecret: '',
    webhookSecret: '',
    displayName: 'Greenfield Heights CHS',
    currency: 'INR',
    themeColor: '#059669',
  });

  const load = async () => {
    setLoading(true);
    try {
      const [sRes, tRes] = await Promise.all([
        api.get<{ settings: SettingsState }>('/razorpay/settings'),
        api.get<{ transactions: Transaction[] }>('/razorpay/transactions'),
      ]);
      const s = sRes.data.settings;
      setMeta(s);
      setTransactions(tRes.data.transactions);
      setForm({
        isEnabled: s.isEnabled,
        mode: s.mode,
        keyId: s.keyId || '',
        keySecret: '',
        webhookSecret: '',
        displayName: s.displayName || 'Greenfield Heights CHS',
        currency: s.currency || 'INR',
        themeColor: s.themeColor || '#059669',
      });
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { data } = await api.put('/razorpay/settings', form);
      setMeta(data.settings);
      setForm((p) => ({ ...p, keySecret: '', webhookSecret: '' }));
      notify(
        data.settings.activeGatewayMode === 'live'
          ? 'Razorpay API keys saved! Live/Test Razorpay Checkout is active.'
          : 'Razorpay settings saved (running in Sandbox Demo mode).'
      );
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleClearKeys = async () => {
    setSaving(true);
    try {
      await api.put('/razorpay/settings', { ...form, clearKeys: true });
      notify('API keys cleared. Switched back to built-in Demo Mode.', 'info');
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Hero */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#072654] via-[#0b3d7a] to-emerald-900 text-white p-5 sm:p-7 shadow-lg flex flex-wrap items-center justify-between gap-4">
        <div className="relative">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 text-[11px] font-semibold text-sky-200">
            <Settings2 className="w-3.5 h-3.5" /> RWA Admin • Payment Gateway
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold mt-2 tracking-tight">
            Razorpay Settings
          </h1>
          <p className="text-xs sm:text-sm text-sky-100/90 mt-1">
            Configure your Razorpay Key ID, Key Secret, Webhook Secret, branding, and review digital payments.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/15 backdrop-blur text-xs font-bold uppercase tracking-wide">
          <ShieldCheck className="w-4 h-4 text-emerald-300" />
          {meta?.activeGatewayMode === 'live'
            ? `Active: Razorpay (${meta.source})`
            : 'Active: Sandbox Demo Mode'}
        </span>
      </div>

      {loading ? (
        <div className="h-80 rounded-2xl bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
      ) : (
        <div className="grid gap-6 lg:grid-cols-5">
          {/* Configuration Form */}
          <form onSubmit={handleSave} className="lg:col-span-3 saas-card p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  API Credentials & Checkout Config
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Secrets are stored securely in PostgreSQL and never returned in plaintext.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={form.isEnabled}
                  onChange={(e) => setForm({ ...form, isEnabled: e.target.checked })}
                  className="rounded text-emerald-600"
                />
                Gateway Enabled
              </label>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Environment Mode
                <select
                  value={form.mode}
                  onChange={(e) => setForm({ ...form, mode: e.target.value as 'test' | 'live' })}
                  className="mt-1.5 w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="test">Test Mode (rzp_test_...)</option>
                  <option value="live">Live Production (rzp_live_...)</option>
                </select>
              </label>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Currency
                <input
                  value={form.currency}
                  onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })}
                  maxLength={5}
                  className="mt-1.5 w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono uppercase"
                />
              </label>
            </div>

            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Razorpay Key ID
              <div className="relative mt-1.5">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={form.keyId}
                  onChange={(e) => setForm({ ...form, keyId: e.target.value })}
                  placeholder="rzp_test_xxxxxxxxxxxxxx (leave blank for built-in Demo Mode)"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                />
              </div>
            </label>

            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Razorpay Key Secret{' '}
              {meta?.hasKeySecret && (
                <span className="font-mono text-emerald-600 dark:text-emerald-400 font-normal ml-1">
                  (saved: {meta.keySecretMasked || 'configured'})
                </span>
              )}
              <div className="relative mt-1.5">
                <input
                  type={showSecret ? 'text' : 'password'}
                  value={form.keySecret}
                  onChange={(e) => setForm({ ...form, keySecret: e.target.value })}
                  placeholder={meta?.hasKeySecret ? 'Leave blank to keep existing secret' : 'Enter Razorpay Key Secret'}
                  className="w-full pl-3 pr-10 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowSecret((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>

            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Webhook Secret (Optional){' '}
              {meta?.hasWebhookSecret && (
                <span className="font-mono text-emerald-600 dark:text-emerald-400 font-normal ml-1">
                  (saved: {meta.webhookSecretMasked || 'configured'})
                </span>
              )}
              <div className="relative mt-1.5">
                <input
                  type={showWebhook ? 'text' : 'password'}
                  value={form.webhookSecret}
                  onChange={(e) => setForm({ ...form, webhookSecret: e.target.value })}
                  placeholder={meta?.hasWebhookSecret ? 'Leave blank to keep existing' : 'Optional webhook signing secret'}
                  className="w-full pl-3 pr-10 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowWebhook((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {showWebhook ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>

            <div className="grid sm:grid-cols-3 gap-4">
              <label className="sm:col-span-2 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Checkout Display Name
                <input
                  required
                  value={form.displayName}
                  onChange={(e) => setForm({ ...form, displayName: e.target.value })}
                  className="mt-1.5 w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Theme Color
                <div className="mt-1.5 flex items-center gap-2">
                  <input
                    type="color"
                    value={form.themeColor}
                    onChange={(e) => setForm({ ...form, themeColor: e.target.value })}
                    className="h-10 w-12 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
                  />
                  <input
                    value={form.themeColor}
                    onChange={(e) => setForm({ ...form, themeColor: e.target.value })}
                    className="w-full px-2.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono"
                  />
                </div>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
              {meta?.keyId ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleClearKeys}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30"
                >
                  <Trash2 className="w-4 h-4" /> Clear Keys (Use Demo)
                </button>
              ) : (
                <span className="text-xs text-slate-400">
                  No API keys saved yet — using Demo Checkout.
                </span>
              )}
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#072654] hover:bg-[#0c3673] text-white text-sm font-bold shadow-sm disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Saving...' : 'Save Razorpay Settings'}
              </button>
            </div>
          </form>

          {/* Setup Guide + Recent Transactions */}
          <div className="lg:col-span-2 space-y-5">
            <div className="saas-card p-5 space-y-3">
              <h3 className="font-display text-sm font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                How It Works
              </h3>
              <ol className="space-y-2 text-xs text-slate-600 dark:text-slate-300 list-decimal list-inside leading-relaxed">
                <li>Get your API Key ID & Secret from the Razorpay Dashboard (Settings → API Keys).</li>
                <li>Paste them here and click <strong>Save Razorpay Settings</strong>.</li>
                <li>Residents click <strong>Pay via Razorpay</strong> in <strong>My Bills</strong> to pay via UPI, Card, or NetBanking.</li>
                <li>Every payment is verified using <strong>HMAC-SHA256</strong> and recorded automatically with a digital receipt.</li>
              </ol>
            </div>

            <div className="saas-card p-5 space-y-3">
              <h3 className="font-display text-sm font-bold flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-[#072654] dark:text-sky-400" />
                Recent Payments ({transactions.length})
              </h3>
              <div className="space-y-2.5 max-h-72 overflow-y-auto">
                {transactions.slice(0, 12).map((tx) => (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between gap-2 pb-2.5 border-b last:border-0 last:pb-0 border-slate-100 dark:border-slate-800 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-white truncate">
                        Flat {tx.flatNumber} • <span className="font-mono text-[11px]">{tx.receiptNumber}</span>
                      </p>
                      <p className="text-slate-500 uppercase text-[10px]">
                        {tx.method} • {formatDateTime(tx.paidAt)}
                      </p>
                    </div>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
                      {formatINR(tx.amount)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
