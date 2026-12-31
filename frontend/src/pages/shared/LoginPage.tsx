import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  ShieldCheck,
  Home,
  Building2,
  ArrowRight,
  Sun,
  Moon,
  Crown,
  CheckCircle2,
} from 'lucide-react';
import { useAuth, UserRole } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import { getApiError } from '../../api/client';

const demoAccounts: {
  role: UserRole;
  title: string;
  desc: string;
  icon: typeof Building2;
}[] = [
  {
    role: 'super_admin',
    title: 'Super Admin (SaaS Owner)',
    desc: 'All societies, plans, MRR & module feature flags',
    icon: Crown,
  },
  {
    role: 'admin',
    title: 'RWA Admin',
    desc: 'ERP, 600 flats, billing, analytics & backups',
    icon: Building2,
  },
  {
    role: 'resident',
    title: 'Resident (A-102)',
    desc: 'Bills, QR guest passes, Car QR & helpdesk',
    icon: Home,
  },
  {
    role: 'gatekeeper',
    title: 'Gatekeeper',
    desc: 'OTP + camera check-in, Car QR Gate & parking',
    icon: ShieldCheck,
  },
];

export function LoginPage() {
  const [submitting, setSubmitting] = useState(false);
  const [popupHelp, setPopupHelp] = useState<string | null>(null);
  const { loginWithGoogle, switchDemoRole } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { notify } = useToast();
  const navigate = useNavigate();

  const handleAuthFailure = (err: unknown, fallback: string) => {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    const msg = getApiError(err, fallback);
    if (
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request' ||
      code === 'auth/popup-blocked'
    ) {
      setPopupHelp(msg);
      notify(msg, 'info');
      return;
    }
    notify(msg, 'error');
  };

  const handleGoogleSignIn = async () => {
    setSubmitting(true);
    setPopupHelp(null);
    try {
      const u = await loginWithGoogle();
      notify(`Welcome, ${u.name}!`);
      navigate(
        u.role === 'super_admin'
          ? '/super-admin'
          : u.role === 'gatekeeper'
          ? '/gate-console'
          : '/'
      );
    } catch (err) {
      handleAuthFailure(err, 'Google sign-in failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickDemo = async (role: UserRole) => {
    setSubmitting(true);
    setPopupHelp(null);
    try {
      const u = await switchDemoRole(role);
      notify(`Signed in as ${u.name} (${role})`);
      navigate(
        role === 'super_admin'
          ? '/super-admin'
          : role === 'gatekeeper'
          ? '/gate-console'
          : '/'
      );
    } catch (err) {
      handleAuthFailure(err, 'Sign-in failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f6f8fb] dark:bg-[#090d16] bg-grid-subtle flex items-center justify-center p-4">
      <button
        onClick={toggleTheme}
        className="fixed top-4 right-4 z-10 p-2.5 rounded-xl bg-white/90 dark:bg-slate-800/90 backdrop-blur border border-slate-200 dark:border-slate-700 shadow-sm hover:scale-105 transition-transform"
        title="Toggle theme"
        aria-label="Toggle theme"
      >
        {theme === 'light' ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
      </button>

      <div className="w-full max-w-5xl grid lg:grid-cols-2 rounded-3xl overflow-hidden shadow-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900">
        {/* Left Brand Showcase */}
        <div className="relative overflow-hidden p-6 sm:p-9 lg:p-12 bg-gradient-to-br from-[#0f2747] via-[#133258] to-emerald-950 text-white flex flex-col justify-between">
          <div className="absolute -left-20 -bottom-20 w-72 h-72 rounded-full bg-emerald-500/20 blur-3xl pointer-events-none" />
          <div className="absolute right-0 top-0 w-56 h-56 rounded-full bg-sky-400/15 blur-3xl pointer-events-none" />

          <div className="relative">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-emerald-600 rounded-2xl shadow-lg shadow-emerald-950/40">
                <img src="/logo.svg" alt="Society Mitra" className="w-8 h-8" />
              </div>
              <div>
                <h1 className="font-display text-2xl font-extrabold tracking-tight">Society Mitra</h1>
                <p className="text-emerald-200/95 text-xs font-medium">Smart Living. Simple Management.</p>
              </div>
            </div>

            <h2 className="font-display mt-6 lg:mt-10 text-2xl sm:text-3xl font-extrabold leading-tight tracking-tight">
              Run <span className="text-emerald-300">Greenfield Heights CHS</span> like a next-gen smart community.
            </h2>

            <ul className="hidden sm:block mt-6 space-y-2.5 text-sm text-emerald-100/90">
              {[
                'Automated maintenance billing & instant digital receipts',
                '2-step 6-digit OTP + live device camera visitor check-in',
                'HMAC-signed Car Windshield QR boom-barrier automation',
                'Live EV, resident & visitor parking map with overstay alerts',
              ].map((feat) => (
                <li key={feat} className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="relative mt-6 lg:mt-10 grid grid-cols-3 gap-2.5 text-center">
            {[
              { label: 'Towers', value: 'A – F' },
              { label: 'Live Flats', value: '600' },
              { label: 'Parking Zones', value: '4' },
            ].map((s) => (
              <div
                key={s.label}
                className="rounded-2xl bg-white/10 backdrop-blur border border-white/10 p-3"
              >
                <p className="font-display text-lg font-extrabold">{s.value}</p>
                <p className="text-[11px] text-emerald-100/80">{s.label}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Right Sign-in Form */}
        <div className="p-6 sm:p-8 lg:p-10 flex flex-col justify-center">
          <h3 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            Sign in to your workspace
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Use your account or launch a live role preview in one click.
          </p>

          <div className="mt-6 space-y-3">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-3 py-3 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-sm shadow-md shadow-emerald-600/20 disabled:opacity-60 transition-all"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.8 12.23c0-.71-.06-1.4-.18-2.05H12v3.88h5.5a4.7 4.7 0 0 1-2.04 3.08v2.56h3.3c1.93-1.78 3.04-4.4 3.04-7.47Z"
                />
                <path
                  fill="currentColor"
                  d="M12 22c2.76 0 5.07-.91 6.76-2.47l-3.3-2.56c-.91.61-2.08.98-3.46.98-2.66 0-4.92-1.8-5.73-4.22H2.86v2.64A10.01 10.01 0 0 0 12 22Z"
                />
                <path
                  fill="currentColor"
                  d="M6.27 13.73A6.01 6.01 0 0 1 5.95 12c0-.6.11-1.18.32-1.73V7.63H2.86A10 10 0 0 0 2 12c0 1.61.39 3.13 1.07 4.37l3.2-2.64Z"
                />
                <path
                  fill="currentColor"
                  d="M12 6.05c1.5 0 2.85.52 3.91 1.53l2.93-2.93C17.06 2.98 14.75 2 12 2 8.08 2 4.69 4.24 2.86 7.63l3.41 2.64C7.08 7.85 9.34 6.05 12 6.05Z"
                />
              </svg>
              {submitting ? 'Signing in...' : 'Continue with Google'}
              <ArrowRight className="w-4 h-4" />
            </button>
            <p className="text-xs text-slate-500 dark:text-slate-400 text-center">
              Signs you in securely with Google and connects to your private society workspace.
            </p>
            {popupHelp && (
              <div className="rounded-xl border border-amber-300 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200 space-y-1.5">
                <p>{popupHelp}</p>
                <a
                  href={typeof window !== 'undefined' ? window.location.href : '/'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-bold underline hover:text-amber-700 dark:hover:text-amber-100"
                >
                  Open app in a new tab if popups are blocked in preview →
                </a>
              </div>
            )}
          </div>

          <Link
            to="/register-rwa"
            className="mt-3 w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-emerald-300 dark:border-emerald-700/80 bg-emerald-50/70 dark:bg-emerald-500/10 hover:bg-emerald-100/80 text-emerald-800 dark:text-emerald-300 font-bold text-xs transition-colors"
          >
            New Housing Society? Register as RWA <ArrowRight className="w-3.5 h-3.5" />
          </Link>
          <Link
            to="/member-join"
            className="mt-2 w-full inline-flex items-center justify-center gap-2 py-2 px-4 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-[#0f2747] dark:text-slate-200 font-semibold text-xs transition-colors"
          >
            Have a member registration link? Join your society
          </Link>

          <div className="mt-6 pt-5 border-t border-slate-200/80 dark:border-slate-800">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-3">
              One-Click Demo Workspaces
            </p>
            <div className="space-y-2">
              {demoAccounts.map((acc) => {
                const Icon = acc.icon;
                return (
                  <button
                    key={acc.role}
                    type="button"
                    disabled={submitting}
                    onClick={() => handleQuickDemo(acc.role)}
                    className="w-full flex items-center gap-3 p-3 rounded-xl border border-slate-200/90 dark:border-slate-700/80 hover:border-emerald-400 hover:bg-emerald-50/60 dark:hover:bg-emerald-950/30 text-left transition-all group"
                  >
                    <div className="p-2 rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 group-hover:bg-emerald-600 group-hover:text-white transition-colors shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          {acc.title}
                        </span>
                        <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          Preview
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {acc.desc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
