import { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Building2,
  ReceiptIndianRupee,
  Wallet,
  FileBarChart2,
  ShieldCheck,
  Users,
  UserCheck,
  CarFront,
  Wrench,
  CalendarDays,
  Megaphone,
  MessageSquare,
  Vote,
  PhoneCall,
  Home,
  QrCode,
  ScanLine,
  CreditCard,
  Crown,
  MailCheck,
  FileText,
  History,
  DatabaseBackup,
  ChevronDown,
  Briefcase,
  LogOut,
  PanelLeftClose,
  X,
  Scale,
  PawPrint,
  Radio,
} from 'lucide-react';
import { useAuth, UserRole } from '../context/AuthContext';

interface NavSubItem {
  to: string;
  label: string;
}

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
  badge?: string;
  children?: NavSubItem[];
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const REPORT_SUBMENUS: NavSubItem[] = [
  { to: '/reports/maintenance_collection', label: 'Maintenance Collection' },
  { to: '/reports/outstanding_payments', label: 'Outstanding Payments' },
  { to: '/reports/flat_wise_collection', label: 'Flat-wise Collection' },
  { to: '/reports/income_expense', label: 'Income & Expense' },
  { to: '/reports/bank_reconciliation', label: 'Bank Reconciliation' },
  { to: '/reports/complaints', label: 'Complaints' },
  { to: '/reports/visitors', label: 'Visitors' },
  { to: '/reports/staff_attendance', label: 'Staff Attendance' },
  { to: '/reports/vendor_payments', label: 'Vendor Payments' },
  { to: '/reports/amenity_bookings', label: 'Amenity Bookings' },
];

const navGroups: NavGroup[] = [
  {
    title: 'SaaS Platform',
    items: [
      { to: '/super-admin', label: 'SaaS Overview', icon: LayoutDashboard, roles: ['super_admin'] },
      { to: '/super-admin/societies', label: 'Societies', icon: Building2, roles: ['super_admin'] },
      { to: '/super-admin/payments', label: 'SaaS Payments', icon: CreditCard, roles: ['super_admin'] },
      { to: '/super-admin/plans', label: 'SaaS Plans', icon: Crown, roles: ['super_admin'] },
      { to: '/super-admin/payment-gateway', label: 'Payment Gateway', icon: ShieldCheck, roles: ['super_admin'], badge: 'RZP' },
      { to: '/super-admin/emails', label: 'Email Alerts', icon: MailCheck, roles: ['super_admin'] },
      { to: '/audit-logs', label: 'Audit Logs', icon: History, roles: ['super_admin', 'admin'] },
    ],
  },
  {
    title: 'Overview',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard, roles: ['admin', 'resident'] },
    ],
  },
  {
    title: 'Gate & Security',
    items: [
      { to: '/gate-console', label: 'Gate Console', icon: ShieldCheck, roles: ['gatekeeper', 'admin'] },
      { to: '/gate-poster', label: 'Gate QR Posters', icon: QrCode, roles: ['admin', 'gatekeeper'], badge: 'NEW' },
      { to: '/scan-gate', label: 'Scan Gate QR', icon: ScanLine, roles: ['resident', 'admin', 'gatekeeper'] },
      { to: '/car-gate', label: 'Car QR Gate', icon: ScanLine, roles: ['gatekeeper', 'admin'] },
      { to: '/visitors', label: 'Visitor Logs', icon: Users, roles: ['gatekeeper', 'admin'] },
      { to: '/staff-attendance', label: 'Daily Staff', icon: UserCheck, roles: ['gatekeeper', 'admin'] },
      { to: '/service-access', label: 'Service Access', icon: ShieldCheck, roles: ['super_admin', 'admin', 'gatekeeper', 'resident'], badge: 'NEW' },
      { to: '/parking', label: 'Live Parking Map', icon: CarFront, roles: ['admin', 'resident', 'gatekeeper'] },
    ],
  },
  {
    title: 'Resident Services',
    items: [
      { to: '/my-flat', label: 'My Flat & Vehicles', icon: Home, roles: ['resident'] },
      { to: '/member-registration', label: 'Member Registration', icon: Users, roles: ['super_admin', 'admin', 'resident'], badge: 'REQ' },
      { to: '/pre-approve', label: 'Pre-Approve Guests', icon: QrCode, roles: ['resident', 'admin'] },
      { to: '/my-bills', label: 'My Bills', icon: ReceiptIndianRupee, roles: ['resident'] },
      { to: '/helpdesk', label: 'Helpdesk', icon: Wrench, roles: ['admin', 'resident'] },
      { to: '/amenities', label: 'Amenities', icon: CalendarDays, roles: ['admin', 'resident'] },
    ],
  },
  {
    title: 'Society ERP',
    items: [
      { to: '/units', label: 'Towers & Units', icon: Building2, roles: ['admin'], badge: '600' },
      { to: '/billing', label: 'Billing & Dues', icon: ReceiptIndianRupee, roles: ['admin'] },
      { to: '/vendors', label: 'Vendors & Bills', icon: Briefcase, roles: ['admin'], badge: 'NEW' },
      { to: '/accounting', label: 'Accounting', icon: Wallet, roles: ['admin'] },
      { to: '/settings/razorpay', label: 'Razorpay Settings', icon: CreditCard, roles: ['admin'], badge: 'API' },
      { to: '/subscription', label: 'SaaS Subscription', icon: Crown, roles: ['admin'], badge: 'PLAN' },
      {
        to: '/reports',
        label: 'Reports',
        icon: FileBarChart2,
        roles: ['admin'],
        badge: '10',
        children: REPORT_SUBMENUS,
      },
      { to: '/backups', label: 'DB Backups', icon: DatabaseBackup, roles: ['admin'] },
    ],
  },
  {
    title: 'Community',
    items: [
      { to: '/notices', label: 'Notices', icon: Megaphone, roles: ['admin', 'resident', 'gatekeeper'] },
      { to: '/meetings', label: 'Meetings & AGM', icon: CalendarDays, roles: ['admin', 'resident'] },
      { to: '/documents', label: 'Documents', icon: FileText, roles: ['admin', 'resident'] },
      { to: '/community', label: 'Community Feed', icon: MessageSquare, roles: ['admin', 'resident'] },
      { to: '/polls', label: 'Society Polls', icon: Vote, roles: ['admin', 'resident'] },
      { to: '/emergency', label: 'Emergency SOS', icon: PhoneCall, roles: ['admin', 'resident', 'gatekeeper'] },
    ],
  },
  {
    title: 'Enterprise Suite',
    items: [
      { to: '/roles-permissions', label: 'Roles & Isolation', icon: ShieldCheck, roles: ['super_admin', 'admin'], badge: 'NEW' },
      { to: '/finance-ledger', label: 'Double-Entry Ledger', icon: Scale, roles: ['admin'], badge: 'NEW' },
      { to: '/facility-assets', label: 'Assets & Facility', icon: Wrench, roles: ['admin', 'gatekeeper'], badge: 'NEW' },
      { to: '/vendor-portal', label: 'Vendor Work Orders', icon: Briefcase, roles: ['admin'], badge: 'NEW' },
      { to: '/targeted-alerts', label: 'Targeted Broadcasts', icon: Radio, roles: ['admin'], badge: 'NEW' },
      { to: '/kyc-pets', label: 'KYC, Family & Pets', icon: PawPrint, roles: ['admin', 'resident'], badge: 'NEW' },
    ],
  },
];

export function Sidebar({
  open,
  desktopOpen = true,
  onClose,
  onToggleDesktop,
}: {
  open: boolean;
  desktopOpen?: boolean;
  onClose: () => void;
  onToggleDesktop?: () => void;
}) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [reportsOpen, setReportsOpen] = useState(() => location.pathname.startsWith('/reports'));

  if (!user) return null;

  const initials = user.name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/60 backdrop-blur-[2px] lg:hidden no-print"
          onClick={onClose}
        />
      )}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen shrink-0 bg-white dark:bg-[#0d1322] border-r border-slate-200/80 dark:border-slate-800/80 flex flex-col transition-all duration-200 no-print overflow-hidden ${
          open ? 'translate-x-0 w-64' : '-translate-x-full w-64'
        } ${
          desktopOpen
            ? 'lg:translate-x-0 lg:w-64'
            : 'lg:-translate-x-full lg:w-0 lg:border-r-0 lg:pointer-events-none'
        }`}
      >
        {/* Brand */}
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800/80">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-xl bg-[#0f2747] shadow-sm">
              <img src="/logo.svg" alt="Society Mitra" className="w-6 h-6" />
            </div>
            <div>
              <p className="font-display text-base font-extrabold leading-none text-[#0f2747] dark:text-white tracking-tight">
                Society <span className="text-emerald-600 dark:text-emerald-400">Mitra</span>
              </p>
              <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                Smart Living. Simple Management.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="lg:hidden p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
          {onToggleDesktop && (
            <button
              type="button"
              onClick={onToggleDesktop}
              className="hidden lg:inline-flex p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800"
              title="Hide sidebar menu"
              aria-label="Hide sidebar menu"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Grouped Navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {navGroups.map((group) => {
            const visible = group.items.filter((i) => i.roles.includes(user.role));
            if (visible.length === 0) return null;
            return (
              <div key={group.title}>
                <p className="px-3 mb-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">
                  {group.title}
                </p>
                <div className="space-y-0.5">
                  {visible.map((item) => {
                    const Icon = item.icon;
                    if (item.children && item.children.length > 0) {
                      const inReports = location.pathname.startsWith(item.to);
                      return (
                        <div key={item.to}>
                          <button
                            type="button"
                            onClick={() => setReportsOpen((v) => !v)}
                            className={`w-full relative flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13px] font-medium transition-all ${
                              inReports
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 font-semibold'
                                : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                            }`}
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <Icon className="w-4 h-4 shrink-0" />
                              <span className="truncate">{item.label}</span>
                            </span>
                            <span className="flex items-center gap-1.5">
                              {item.badge && (
                                <span className="px-1.5 py-0.5 rounded-md text-[9px] font-bold bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                  {item.badge}
                                </span>
                              )}
                              <ChevronDown
                                className={`w-3.5 h-3.5 transition-transform ${
                                  reportsOpen ? 'rotate-180' : ''
                                }`}
                              />
                            </span>
                          </button>

                          {reportsOpen && (
                            <div className="mt-1 ml-4 pl-3 border-l border-slate-200 dark:border-slate-700 space-y-0.5">
                              {item.children.map((sub) => (
                                <NavLink
                                  key={sub.to}
                                  to={sub.to}
                                  onClick={onClose}
                                  className={({ isActive }) =>
                                    `block px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                                      isActive
                                        ? 'bg-emerald-50 text-emerald-700 font-semibold dark:bg-emerald-500/15 dark:text-emerald-300'
                                        : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100/70 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800/60'
                                    }`
                                  }
                                >
                                  {sub.label}
                                </NavLink>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    }

                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.to === '/' || item.to === '/super-admin'}
                        onClick={onClose}
                        className={({ isActive }) =>
                          `relative flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13px] font-medium transition-all ${
                            isActive
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 font-semibold'
                              : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                          }`
                        }
                      >
                        {({ isActive }) => (
                          <>
                            {isActive && (
                              <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-emerald-500" />
                            )}
                            <span className="flex items-center gap-2.5 min-w-0">
                              <Icon className="w-4 h-4 shrink-0" />
                              <span className="truncate">{item.label}</span>
                            </span>
                            {item.badge && (
                              <span
                                className={`px-1.5 py-0.5 rounded-md text-[9px] font-bold tracking-wide ${
                                  item.badge === 'NEW'
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                                }`}
                              >
                                {item.badge}
                              </span>
                            )}
                          </>
                        )}
                      </NavLink>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        {/* User Footer Card + Logout Button */}
        <div className="p-3 border-t border-slate-200/80 dark:border-slate-800/80 space-y-2">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 p-2.5 flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-emerald-500 to-teal-700 text-white font-display font-bold text-xs flex items-center justify-center shrink-0">
              {initials}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                {user.name}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 capitalize truncate">
                {user.role === 'super_admin'
                  ? 'SaaS Super Admin'
                  : user.role === 'admin'
                  ? 'RWA Admin'
                  : user.role === 'gatekeeper'
                  ? 'Security Guard'
                  : `Resident • ${user.flatNumber || 'Flat'}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              onClose();
              logout();
              navigate('/login');
            }}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-400 text-xs font-bold transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Logout
          </button>
        </div>
      </aside>
    </>
  );
}
