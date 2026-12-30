import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Building2, UserCheck, ArrowLeft, CheckCircle2, MailCheck, ArrowRight } from 'lucide-react';
import { api, formatINR, getApiError, TOKEN_KEY } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

interface PublicPlan {
  id: number;
  code: string;
  name: string;
  description: string;
  monthlyPrice: string;
  maxFlats: number;
}

export function RegisterRwaPage() {
  const { notify } = useToast();
  const { refreshUser } = useAuth();
  const navigate = useNavigate();

  const [plans, setPlans] = useState<PublicPlan[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [successInfo, setSuccessInfo] = useState<{
    societyName: string;
    email: string;
    recipient: string;
    status: string;
  } | null>(null);

  const [form, setForm] = useState({
    societyName: '',
    registrationNumber: '',
    totalTowers: 2,
    totalFlats: 100,
    address: '',
    city: '',
    state: 'Maharashtra',
    pincode: '',
    planId: '',
    adminName: '',
    designation: 'Secretary',
    adminEmail: '',
    adminPhone: '',
    password: '',
  });

  useEffect(() => {
    api
      .get<{ plans: PublicPlan[] }>('/auth/plans')
      .then(({ data }) => {
        setPlans(data.plans);
        if (data.plans.length > 0) {
          const growth = data.plans.find((p) => p.code === 'growth') || data.plans[0];
          setForm((p) => ({ ...p, planId: String(growth.id) }));
        }
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const { data } = await api.post('/auth/register-rwa', {
        ...form,
        planId: Number(form.planId),
        totalTowers: Number(form.totalTowers),
        totalFlats: Number(form.totalFlats),
      });

      localStorage.setItem(TOKEN_KEY, data.token);
      localStorage.setItem('societymitra_user', JSON.stringify(data.user));
      await refreshUser();

      setSuccessInfo({
        societyName: form.societyName,
        email: form.adminEmail,
        recipient: data.emailNotification.recipient,
        status: data.emailNotification.status,
      });
      notify('RWA registration complete! Super Admin has been notified.');
    } catch (err) {
      notify(getApiError(err, 'Registration failed'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (successInfo) {
    return (
      <div className="min-h-screen bg-[#f6f8fb] dark:bg-[#090d16] flex items-center justify-center p-4">
        <div className="w-full max-w-lg saas-card p-7 sm:p-9 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 flex items-center justify-center">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <h1 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
            Society Registered Successfully!
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            <strong>{successInfo.societyName}</strong> is now provisioned on a 30-day free trial with RWA Admin login <strong>{successInfo.email}</strong>.
          </p>
          <div className="rounded-xl p-3.5 bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-700 text-xs text-indigo-800 dark:text-indigo-200 flex items-center justify-center gap-2">
            <MailCheck className="w-4 h-4 shrink-0" />
            <span>
              Super Admin notification ({successInfo.recipient}) —{' '}
              <strong className="uppercase">{successInfo.status.replace('_', ' ')}</strong>
            </span>
          </div>
          <button
            onClick={() => navigate('/')}
            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm"
          >
            Go to RWA Admin Dashboard <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f6f8fb] dark:bg-[#090d16] bg-grid-subtle py-8 px-4">
      <div className="max-w-3xl mx-auto space-y-5">
        <div className="flex items-center justify-between gap-3">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 dark:text-slate-300 hover:text-emerald-600"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Sign In
          </Link>
          <div className="flex items-center gap-2">
            <img src="/logo.svg" alt="SocietyMitra" className="w-7 h-7" />
            <span className="font-display font-extrabold text-base">SocietyMitra</span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="saas-card overflow-hidden">
          <div className="bg-gradient-to-r from-slate-900 via-emerald-950 to-teal-900 text-white p-6 sm:p-8">
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
              Register Your Housing Society (RWA)
            </h1>
            <p className="text-xs sm:text-sm text-emerald-100/90 mt-1.5">
              Start your 30-day free trial. Our Super Admin team receives an instant email notification with your details.
            </p>
          </div>

          <div className="p-5 sm:p-8 space-y-6">
            {/* Section 1: Society Information */}
            <div className="space-y-4">
              <h2 className="font-display text-sm font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
                <Building2 className="w-4 h-4" /> 1. Society Information
              </h2>
              <div className="grid sm:grid-cols-2 gap-3.5">
                <label className="block text-xs font-semibold">
                  Society Name *
                  <input
                    required
                    placeholder="e.g., Sunrise Heights CHS"
                    value={form.societyName}
                    onChange={(e) => setForm({ ...form, societyName: e.target.value })}
                    className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </label>
                <label className="block text-xs font-semibold">
                  CHS / RWA Registration No.
                  <input
                    placeholder="e.g., PNA/HSG/TC/2026/00123"
                    value={form.registrationNumber}
                    onChange={(e) => setForm({ ...form, registrationNumber: e.target.value })}
                    className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                  />
                </label>
              </div>
              <label className="block text-xs font-semibold">
                Full Address *
                <input
                  required
                  placeholder="Street, Locality, Landmark"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <label className="block text-xs font-semibold">
                  City *
                  <input
                    required
                    placeholder="Pune"
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                    className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </label>
                <label className="block text-xs font-semibold">
                  State *
                  <input
                    required
                    value={form.state}
                    onChange={(e) => setForm({ ...form, state: e.target.value })}
                    className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </label>
                <label className="block text-xs font-semibold">
                  Pincode *
                  <input
                    required
                    placeholder="411001"
                    value={form.pincode}
                    onChange={(e) => setForm({ ...form, pincode: e.target.value })}
                    className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                  />
                </label>
                <label className="block text-xs font-semibold">
                  Towers / Flats *
                  <div className="mt-1 flex gap-1.5">
                    <input
                      type="number"
                      min={1}
                      required
                      title="Total Towers"
                      value={form.totalTowers}
                      onChange={(e) => setForm({ ...form, totalTowers: Number(e.target.value) })}
                      className="w-1/2 px-2 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    />
                    <input
                      type="number"
                      min={1}
                      required
                      title="Total Flats"
                      value={form.totalFlats}
                      onChange={(e) => setForm({ ...form, totalFlats: Number(e.target.value) })}
                      className="w-1/2 px-2 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    />
                  </div>
                </label>
              </div>
            </div>

            {/* Section 2: SaaS Plan Selection */}
            {plans.length > 0 && (
              <div className="space-y-3">
                <h2 className="font-display text-sm font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
                  2. Select SaaS Plan (30-Day Free Trial)
                </h2>
                <div className="grid sm:grid-cols-3 gap-3">
                  {plans.map((p) => {
                    const selected = String(p.id) === form.planId;
                    return (
                      <button
                        type="button"
                        key={p.id}
                        onClick={() => setForm({ ...form, planId: String(p.id) })}
                        className={`text-left p-3.5 rounded-2xl border-2 transition-all ${
                          selected
                            ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-500/10'
                            : 'border-slate-200 dark:border-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <p className="font-display font-bold text-sm">{p.name}</p>
                        <p className="font-display text-lg font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5">
                          {formatINR(p.monthlyPrice)}
                          <span className="text-[11px] font-medium text-slate-500">/mo</span>
                        </p>
                        <p className="text-[11px] text-slate-500 mt-1">Up to {p.maxFlats} flats</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Section 3: RWA Admin Account */}
            <div className="space-y-4">
              <h2 className="font-display text-sm font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
                <UserCheck className="w-4 h-4" /> 3. RWA Admin Contact & Login
              </h2>
              <div className="grid sm:grid-cols-2 gap-3.5">
                <label className="block text-xs font-semibold">
                  Full Name *
                  <input
                    required
                    placeholder="Your full name"
                    value={form.adminName}
                    onChange={(e) => setForm({ ...form, adminName: e.target.value })}
                    className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </label>
                <label className="block text-xs font-semibold">
                  Designation *
                  <select
                    value={form.designation}
                    onChange={(e) => setForm({ ...form, designation: e.target.value })}
                    className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  >
                    <option>President</option>
                    <option>Secretary</option>
                    <option>Treasurer</option>
                    <option>Committee Member</option>
                    <option>Estate Manager</option>
                  </select>
                </label>
                <label className="block text-xs font-semibold">
                  Official Email *
                  <input
                    type="email"
                    required
                    placeholder="secretary@yourchs.in"
                    value={form.adminEmail}
                    onChange={(e) => setForm({ ...form, adminEmail: e.target.value })}
                    className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </label>
                <label className="block text-xs font-semibold">
                  Mobile Number *
                  <input
                    required
                    placeholder="+91 98200 00000"
                    value={form.adminPhone}
                    onChange={(e) => setForm({ ...form, adminPhone: e.target.value })}
                    className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </label>
              </div>
              <label className="block text-xs font-semibold">
                Create Password (min 6 characters) *
                <input
                  type="password"
                  minLength={6}
                  required
                  placeholder="••••••••"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-sm shadow-lg shadow-emerald-600/20 disabled:opacity-60"
            >
              {submitting ? 'Registering Society & Notifying Super Admin...' : 'Register Society (RWA) & Launch Trial'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
