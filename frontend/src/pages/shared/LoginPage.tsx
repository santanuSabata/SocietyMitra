import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  ShieldCheck,
  Home,
  Building2,
  Lock,
  Mail,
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
  email: string;
  pass: string;
  desc: string;
  icon: typeof Building2;
}[] = [
  {
    role: 'super_admin',
    title: 'Super Admin (SaaS Owner)',
    email: 'superadmin@societymitra.in',
    pass: 'SuperAdmin@123',
    desc: 'All societies, plans, MRR & module feature flags',
    icon: Crown,
  },
  {
    role: 'admin',
    title: 'RWA Admin',
    email: 'admin@societymitra.in',
    pass: 'Admin@123',
    desc: 'ERP, 600 flats, billing, analytics & backups',
    icon: Building2,
  },
  {
    role: 'resident',
    title: 'Resident (A-102)',
    email: 'resident@societymitra.in',
    pass: 'Resident@123',
    desc: 'Bills, QR guest passes, Car QR & helpdesk',
    icon: Home,
  },
  {
    role: 'gatekeeper',
    title: 'Gatekeeper',
    email: 'guard@societymitra.in',
    pass: 'Guard@123',
    desc: 'OTP + camera check-in, Car QR Gate & parking',
    icon: ShieldCheck,
  },
];

export function LoginPage() {
  const [email, setEmail] = useState('admin@societymitra.in');
  const [password, setPassword] = useState('Admin@123');
  const [submitting, setSubmitting] = useState(false);
  const { login, switchDemoRole } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { notify } = useToast();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const u = await login(email, password);
      notify(`Welcome back, ${u.name}!`);
      navigate(
        u.role === 'super_admin'
          ? '/super-admin'
          : u.role === 'gatekeeper'
          ? '/gate-console'
          : '/'
      );
    } catch (err) {
      notify(getApiError(err, 'Login failed'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickDemo = async (role: UserRole) => {
    setSubmitting(true);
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
      notify(getApiError(err, 'Demo login failed. Ensure DB is running & seeded.'), 'error');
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
        <div className="relative overflow-hidden p-6 sm:p-9 lg:p-12 bg-gradient-to-br from-slate-900 via-emerald-950 to-teal-900 text-white flex flex-col justify-between">
          <div className="absolute -left-20 -bottom-20 w-72 h-72 rounded-full bg-emerald-500/20 blur-3xl pointer-events-none" />
          <div className="absolute right-0 top-0 w-56 h-56 rounded-full bg-teal-400/15 blur-3xl pointer-events-none" />

          <div className="relative">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-gradient-to-br from-emerald-400 to-teal-600 rounded-2xl shadow-lg shadow-emerald-900/50">
                <img src="/logo.svg" alt="SocietyMitra" className="w-8 h-8" />
              </div>
              <div>
                <h1 className="font-display text-2xl font-extrabold tracking-tight">SocietyMitra</h1>
                <p className="text-emerald-200/90 text-xs font-medium">Smart Living. Simple Management.</p>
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

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/80 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-slate-800"
                  placeholder="you@societymitra.in"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/80 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white dark:focus:bg-slate-800"
                  placeholder="••••••••"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-sm shadow-md shadow-emerald-600/20 disabled:opacity-60 transition-all"
            >
              {submitting ? 'Signing in...' : 'Sign In'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <Link
            to="/register-rwa"
            className="mt-3 w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-emerald-300 dark:border-emerald-700/80 bg-emerald-50/70 dark:bg-emerald-500/10 hover:bg-emerald-100/80 text-emerald-800 dark:text-emerald-300 font-bold text-xs transition-colors"
          >
            New Housing Society? Register as RWA <ArrowRight className="w-3.5 h-3.5" />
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
                        <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-emerald-700 dark:text-emerald-400">
                          {acc.pass}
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
