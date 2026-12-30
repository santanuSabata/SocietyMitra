import { useEffect, useState } from 'react';
import {
  ShieldCheck,
  KeyRound,
  Eye,
  EyeOff,
  Save,
  Trash2,
  Crown,
  CheckCircle2,
} from 'lucide-react';
import { api, getApiError } from '../../api/client';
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
}

export function SuperAdminGatewayPage() {
  const { notify } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [showWebhook, setShowWebhook] = useState(false);
  const [meta, setMeta] = useState<SettingsState | null>(null);
  const [form, setForm] = useState({
    isEnabled: true,
    mode: 'test' as 'test' | 'live',
    keyId: '',
    keySecret: '',
    webhookSecret: '',
    displayName: 'SocietyMitra SaaS Platform',
    currency: 'INR',
    themeColor: '#4f46e5',
  });

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get<{ settings: SettingsState }>('/super-admin/razorpay/settings');
      const s = data.settings;
      setMeta(s);
      setForm({
        isEnabled: s.isEnabled,
        mode: s.mode,
        keyId: s.keyId || '',
        keySecret: '',
        webhookSecret: '',
        displayName: s.displayName || 'SocietyMitra SaaS Platform',
        currency: s.currency || 'INR',
        themeColor: s.themeColor || '#4f46e5',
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
      const { data } = await api.put('/super-admin/razorpay/settings', form);
      setMeta(data.settings);
      setForm((p) => ({ ...p, keySecret: '', webhookSecret: '' }));
      notify(
        data.settings.activeGatewayMode === 'live'
          ? 'Super Admin Razorpay keys saved! RWAs now pay into your Razorpay account.'
          : 'Super Admin gateway saved (running in built-in Demo Mode).'
      );
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    setSaving(true);
    try {
      await api.put('/super-admin/razorpay/settings', { ...form, clearKeys: true });
      notify('Cleared Super Admin Razorpay keys (back to Demo Mode).', 'info');
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-violet-950 via-indigo-950 to-[#072654] text-white p-5 sm:p-7 shadow-xl flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 text-[11px] font-bold text-indigo-200 uppercase tracking-wider">
            <Crown className="w-3.5 h-3.5 text-amber-300" />
            Platform Collection Account
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold mt-2 tracking-tight">
            Super Admin Razorpay Gateway
          </h1>
          <p className="text-xs sm:text-sm text-indigo-100/90 mt-1">
            All RWA / Society SaaS subscription payments are collected using <strong>these</strong> Razorpay credentials (separate from individual societies' maintenance bill keys).
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/15 backdrop-blur text-xs font-bold uppercase tracking-wide">
          <ShieldCheck className="w-4 h-4 text-emerald-300" />
          {meta?.activeGatewayMode === 'live'
            ? 'Live / Test Keys Active'
            : 'Sandbox Demo Mode'}
        </span>
      </div>

      {loading ? (
        <div className="h-72 rounded-2xl bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
      ) : (
        <div className="grid gap-6 lg:grid-cols-5">
          <form onSubmit={handleSave} className="lg:col-span-3 saas-card p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="font-display text-base font-bold">Super Admin Razorpay Keys</h2>
                <p className="text-xs text-slate-500">
                  Stored isolated as <code>provider = "saas_razorpay"</code> in PostgreSQL.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isEnabled}
                  onChange={(e) => setForm({ ...form, isEnabled: e.target.checked })}
                  className="rounded text-indigo-600"
                />
                Enabled for RWAs
              </label>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <label className="block text-xs font-semibold">
                Mode
                <select
                  value={form.mode}
                  onChange={(e) => setForm({ ...form, mode: e.target.value as 'test' | 'live' })}
                  className="mt-1.5 w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="test">Test Mode (rzp_test_...)</option>
                  <option value="live">Live Production (rzp_live_...)</option>
                </select>
              </label>
              <label className="block text-xs font-semibold">
                Currency
                <input
                  value={form.currency}
                  onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })}
                  className="mt-1.5 w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono uppercase"
                />
              </label>
            </div>

            <label className="block text-xs font-semibold">
              Super Admin Razorpay Key ID
              <div className="relative mt-1.5">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={form.keyId}
                  onChange={(e) => setForm({ ...form, keyId: e.target.value })}
                  placeholder="rzp_test_xxxxxxxxxxxxxx (blank = Demo Mode)"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                />
              </div>
            </label>

            <label className="block text-xs font-semibold">
              Super Admin Razorpay Key Secret{' '}
              {meta?.hasKeySecret && (
                <span className="font-mono text-emerald-600 font-normal ml-1">
                  (saved: {meta.keySecretMasked})
                </span>
              )}
              <div className="relative mt-1.5">
                <input
                  type={showSecret ? 'text' : 'password'}
                  value={form.keySecret}
                  onChange={(e) => setForm({ ...form, keySecret: e.target.value })}
                  placeholder={meta?.hasKeySecret ? 'Leave blank to keep existing secret' : 'Enter Key Secret'}
                  className="w-full pl-3 pr-10 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowSecret((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                >
                  {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>

            <label className="block text-xs font-semibold">
              Webhook Secret (Optional){' '}
              {meta?.hasWebhookSecret && (
                <span className="font-mono text-emerald-600 font-normal ml-1">
                  (saved: {meta.webhookSecretMasked})
                </span>
              )}
              <div className="relative mt-1.5">
                <input
                  type={showWebhook ? 'text' : 'password'}
                  value={form.webhookSecret}
                  onChange={(e) => setForm({ ...form, webhookSecret: e.target.value })}
                  placeholder={meta?.hasWebhookSecret ? 'Leave blank to keep existing' : 'Optional webhook secret'}
                  className="w-full pl-3 pr-10 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowWebhook((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                >
                  {showWebhook ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>

            <div className="grid sm:grid-cols-3 gap-4">
              <label className="sm:col-span-2 block text-xs font-semibold">
                Platform Display Name (on Checkout)
                <input
                  required
                  value={form.displayName}
                  onChange={(e) => setForm({ ...form, displayName: e.target.value })}
                  className="mt-1.5 w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold">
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
                    className="w-full px-2 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono"
                  />
                </div>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
              {meta?.keyId ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleClear}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 text-xs font-semibold"
                >
                  <Trash2 className="w-4 h-4" /> Clear Keys
                </button>
              ) : (
                <span className="text-xs text-slate-400">Using built-in Demo Checkout until keys added.</span>
              )}
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Saving...' : 'Save Super Admin Gateway'}
              </button>
            </div>
          </form>

          <div className="lg:col-span-2 saas-card p-5 space-y-4 h-fit">
            <h3 className="font-display text-sm font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Separate Two-Level Billing Architecture
            </h3>
            <div className="space-y-3 text-xs leading-relaxed">
              <div className="p-3.5 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-700/60">
                <p className="font-bold text-indigo-800 dark:text-indigo-300">
                  1. Super Admin Razorpay (This Page)
                </p>
                <p className="text-slate-600 dark:text-slate-300 mt-1">
                  Collects <strong>SaaS Subscription fees</strong> from RWAs/Societies inside <code>/subscription</code>. Auto-activates the society & extends renewal date on verified payment.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-700/60">
                <p className="font-bold text-emerald-800 dark:text-emerald-300">
                  2. RWA Society Razorpay (/settings/razorpay)
                </p>
                <p className="text-slate-600 dark:text-slate-300 mt-1">
                  Collects <strong>monthly maintenance bills</strong> from flat Residents inside <code>/my-bills</code> directly into that society's own Razorpay account.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
