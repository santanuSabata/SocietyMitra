import { useEffect, useState } from 'react';
import { ShieldCheck, KeyRound, Eye, EyeOff, Save, Trash2 } from 'lucide-react';
import { Modal } from './Modal';
import { api, getApiError } from '../api/client';
import { useToast } from '../context/ToastContext';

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

export function RazorpaySettingsModal({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { notify } = useToast();
  const [loading, setLoading] = useState(false);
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
    displayName: 'Greenfield Heights CHS',
    currency: 'INR',
    themeColor: '#059669',
  });

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get<{ settings: SettingsState }>('/razorpay/settings');
      const s = data.settings;
      setMeta(s);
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
    if (open) load();
  }, [open]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { data } = await api.put('/razorpay/settings', form);
      setMeta(data.settings);
      setForm((p) => ({ ...p, keySecret: '', webhookSecret: '' }));
      notify(
        data.settings.activeGatewayMode === 'live'
          ? 'Razorpay API keys saved! Live/Test Razorpay Checkout is now active.'
          : 'Razorpay settings saved (running in built-in Sandbox Demo mode).'
      );
      onSaved();
      onClose();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleClearKeys = async () => {
    setSaving(true);
    try {
      await api.put('/razorpay/settings', {
        ...form,
        clearKeys: true,
      });
      notify('API keys cleared. Switched back to built-in Demo Mode.', 'info');
      onSaved();
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Razorpay Gateway Settings"
      subtitle="Configure API Key ID, Secret, Webhook Secret & Checkout Branding"
      maxWidth="max-w-xl"
    >
      {loading ? (
        <div className="h-64 rounded-2xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
      ) : (
        <form onSubmit={handleSave} className="space-y-4">
          {/* Status banner */}
          <div className="rounded-xl p-3.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 text-xs">
            <span className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              Active Mode:
              <span className="uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                {meta?.activeGatewayMode === 'live' ? `Razorpay Keys (${meta.source})` : 'Sandbox Demo'}
              </span>
            </span>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isEnabled}
                onChange={(e) => setForm({ ...form, isEnabled: e.target.checked })}
                className="rounded text-emerald-600"
              />
              <span className="font-semibold">Enabled</span>
            </label>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Environment Mode
              <select
                value={form.mode}
                onChange={(e) => setForm({ ...form, mode: e.target.value as 'test' | 'live' })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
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
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono uppercase"
              />
            </label>
          </div>

          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
            Razorpay Key ID
            <div className="relative mt-1">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={form.keyId}
                onChange={(e) => setForm({ ...form, keyId: e.target.value })}
                placeholder="rzp_test_xxxxxxxxxxxxxx (leave blank for Demo mode)"
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
              />
            </div>
          </label>

          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
            Razorpay Key Secret{' '}
            {meta?.hasKeySecret && (
              <span className="font-mono text-emerald-600 dark:text-emerald-400 font-normal">
                (saved: {meta.keySecretMasked || 'configured'})
              </span>
            )}
            <div className="relative mt-1">
              <input
                type={showSecret ? 'text' : 'password'}
                value={form.keySecret}
                onChange={(e) => setForm({ ...form, keySecret: e.target.value })}
                placeholder={meta?.hasKeySecret ? 'Leave blank to keep existing secret' : 'Enter Razorpay Key Secret'}
                className="w-full pl-3 pr-10 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
              />
              <button
                type="button"
                onClick={() => setShowSecret((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </label>

          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
            Webhook Secret (Optional){' '}
            {meta?.hasWebhookSecret && (
              <span className="font-mono text-emerald-600 dark:text-emerald-400 font-normal">
                (saved: {meta.webhookSecretMasked || 'configured'})
              </span>
            )}
            <div className="relative mt-1">
              <input
                type={showWebhook ? 'text' : 'password'}
                value={form.webhookSecret}
                onChange={(e) => setForm({ ...form, webhookSecret: e.target.value })}
                placeholder={meta?.hasWebhookSecret ? 'Leave blank to keep existing' : 'Optional Razorpay webhook signing secret'}
                className="w-full pl-3 pr-10 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
              />
              <button
                type="button"
                onClick={() => setShowWebhook((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                {showWebhook ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </label>

          <div className="grid sm:grid-cols-3 gap-3">
            <label className="sm:col-span-2 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Checkout Display Name
              <input
                required
                value={form.displayName}
                onChange={(e) => setForm({ ...form, displayName: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Theme Color
              <div className="mt-1 flex items-center gap-2">
                <input
                  type="color"
                  value={form.themeColor}
                  onChange={(e) => setForm({ ...form, themeColor: e.target.value })}
                  className="h-9 w-11 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
                />
                <input
                  value={form.themeColor}
                  onChange={(e) => setForm({ ...form, themeColor: e.target.value })}
                  className="w-full px-2 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono"
                />
              </div>
            </label>
          </div>

          <p className="text-[11px] text-slate-500 leading-relaxed">
            Secrets are saved server-side in PostgreSQL (`payment_settings`) and never returned in plaintext to browsers.
          </p>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            {meta?.keyId ? (
              <button
                type="button"
                disabled={saving}
                onClick={handleClearKeys}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30"
              >
                <Trash2 className="w-3.5 h-3.5" /> Clear Keys (Use Demo)
              </button>
            ) : (
              <span />
            )}
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#072654] hover:bg-[#0c3673] text-white text-sm font-bold disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save Razorpay Settings'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
