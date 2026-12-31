import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  LayoutDashboard,
  ShieldCheck,
  ScanLine,
  Users,
  UserCheck,
  CarFront,
  Building2,
  ReceiptIndianRupee,
  Wallet,
  Wrench,
  CalendarDays,
  Megaphone,
  MessageSquare,
  Vote,
  PhoneCall,
  Home,
  QrCode,
  FileBarChart2,
  DatabaseBackup,
  CreditCard,
  Crown,
  MailCheck,
  FileText,
  History,
  Briefcase,
  ArrowRight,
} from 'lucide-react';
import { useAuth, UserRole } from '../context/AuthContext';

interface CommandItem {
  to: string;
  label: string;
  group: string;
  icon: typeof LayoutDashboard;
  roles: UserRole[];
  keywords?: string;
}

const commands: CommandItem[] = [
  { to: '/super-admin', label: 'SaaS Overview', group: 'SaaS Platform', icon: LayoutDashboard, roles: ['super_admin'], keywords: 'mrr arr dashboard' },
  { to: '/super-admin/societies', label: 'Manage Societies (Tenants)', group: 'SaaS Platform', icon: Building2, roles: ['super_admin'], keywords: 'tenant society add edit delete search modules' },
  { to: '/super-admin/payments', label: 'SaaS Subscription Payments', group: 'SaaS Platform', icon: CreditCard, roles: ['super_admin'], keywords: 'billing invoice receipt' },
  { to: '/super-admin/plans', label: 'SaaS Plans & Pricing', group: 'SaaS Platform', icon: Crown, roles: ['super_admin'], keywords: 'starter growth enterprise active' },
  { to: '/super-admin/payment-gateway', label: 'Super Admin Payment Gateway', group: 'SaaS Platform', icon: ShieldCheck, roles: ['super_admin'], keywords: 'razorpay keys platform saas' },
  { to: '/super-admin/emails', label: 'Registration Email Alerts', group: 'SaaS Platform', icon: MailCheck, roles: ['super_admin'], keywords: 'rwa signup email notification' },
  { to: '/', label: 'Dashboard Overview', group: 'Overview', icon: LayoutDashboard, roles: ['admin', 'resident'] },
  { to: '/gate-console', label: 'Gatekeeper Console', group: 'Gate & Security', icon: ShieldCheck, roles: ['admin', 'gatekeeper'], keywords: 'otp visitor entry' },
  { to: '/gate-poster', label: 'Gate QR Posters (Printable)', group: 'Gate & Security', icon: QrCode, roles: ['admin', 'gatekeeper'], keywords: 'poster print barrier qr entry' },
  { to: '/scan-gate', label: 'Scan Gate Poster QR', group: 'Gate & Security', icon: ScanLine, roles: ['resident', 'admin', 'gatekeeper'], keywords: 'open gate car boom barrier scan poster' },
  { to: '/car-gate', label: 'Car QR Gate Scanner', group: 'Gate & Security', icon: ScanLine, roles: ['admin', 'gatekeeper'], keywords: 'vehicle boom barrier qr' },
  { to: '/visitors', label: 'Visitor & Gate Logs', group: 'Gate & Security', icon: Users, roles: ['admin', 'gatekeeper'] },
  { to: '/staff-attendance', label: 'Daily Staff Attendance', group: 'Gate & Security', icon: UserCheck, roles: ['admin', 'gatekeeper'], keywords: 'maid driver cook' },
  { to: '/parking', label: 'Live Parking Map', group: 'Gate & Security', icon: CarFront, roles: ['admin', 'resident', 'gatekeeper'], keywords: 'ev visitor slot bay' },
  { to: '/units', label: 'Towers, Units & Directory', group: 'Society ERP', icon: Building2, roles: ['admin'], keywords: '600 flats residents vehicles' },
  { to: '/billing', label: 'Maintenance Billing & Dues', group: 'Society ERP', icon: ReceiptIndianRupee, roles: ['admin'], keywords: 'invoice payment' },
  { to: '/vendors', label: 'Vendors, Bills & Payments', group: 'Society ERP', icon: Briefcase, roles: ['admin'], keywords: 'vendor bill invoice payout accounts payable gst tds' },
  { to: '/accounting', label: 'Accounting & Expenses', group: 'Society ERP', icon: Wallet, roles: ['admin'], keywords: 'ledger balance' },
  { to: '/settings/razorpay', label: 'Razorpay Settings (API Keys)', group: 'Society ERP', icon: CreditCard, roles: ['admin'], keywords: 'razorpay payment gateway api key secret' },
  { to: '/subscription', label: 'SaaS Subscription (Pay Super Admin)', group: 'Society ERP', icon: Crown, roles: ['admin'], keywords: 'plan renew upgrade pay razorpay' },
  { to: '/reports/maintenance_collection', label: 'Maintenance Collection Report', group: 'Reports', icon: FileBarChart2, roles: ['admin'], keywords: 'pdf excel csv' },
  { to: '/reports/outstanding_payments', label: 'Outstanding Payment Report', group: 'Reports', icon: FileBarChart2, roles: ['admin'], keywords: 'dues pending overdue' },
  { to: '/reports/flat_wise_collection', label: 'Flat-wise Collection Report', group: 'Reports', icon: FileBarChart2, roles: ['admin'] },
  { to: '/reports/income_expense', label: 'Income & Expense Report', group: 'Reports', icon: FileBarChart2, roles: ['admin'] },
  { to: '/reports/bank_reconciliation', label: 'Bank Reconciliation Report', group: 'Reports', icon: FileBarChart2, roles: ['admin'] },
  { to: '/reports/complaints', label: 'Complaint Report', group: 'Reports', icon: FileBarChart2, roles: ['admin'] },
  { to: '/reports/visitors', label: 'Visitor Report', group: 'Reports', icon: FileBarChart2, roles: ['admin'] },
  { to: '/reports/staff_attendance', label: 'Staff Attendance Report', group: 'Reports', icon: FileBarChart2, roles: ['admin'] },
  { to: '/reports/vendor_payments', label: 'Vendor Payment Report', group: 'Reports', icon: FileBarChart2, roles: ['admin'] },
  { to: '/reports/amenity_bookings', label: 'Amenity Booking Report', group: 'Reports', icon: FileBarChart2, roles: ['admin'] },
  { to: '/backups', label: 'Database Backups', group: 'Society ERP', icon: DatabaseBackup, roles: ['admin'], keywords: 'pg_dump sql json snapshot' },
  { to: '/my-flat', label: 'My Flat & Vehicles', group: 'Resident', icon: Home, roles: ['resident'], keywords: 'car qr sticker' },
  { to: '/pre-approve', label: 'Pre-Approve Guests (OTP/QR)', group: 'Resident', icon: QrCode, roles: ['resident', 'admin'], keywords: 'delivery cab invite' },
  { to: '/my-bills', label: 'My Maintenance Bills', group: 'Resident', icon: ReceiptIndianRupee, roles: ['resident'] },
  { to: '/helpdesk', label: 'Helpdesk & Complaints', group: 'Services', icon: Wrench, roles: ['admin', 'resident'], keywords: 'plumbing electrical lift' },
  { to: '/amenities', label: 'Amenities & Booking', group: 'Services', icon: CalendarDays, roles: ['admin', 'resident'], keywords: 'clubhouse pool gym' },
  { to: '/notices', label: 'Notice Board & Circulars', group: 'Community', icon: Megaphone, roles: ['admin', 'resident', 'gatekeeper'] },
  { to: '/meetings', label: 'Meetings, AGM & Resolutions', group: 'Community', icon: CalendarDays, roles: ['admin', 'resident'], keywords: 'agm minutes voting' },
  { to: '/documents', label: 'Document Repository', group: 'Community', icon: FileText, roles: ['admin', 'resident'], keywords: 'pdf bye-laws contract certificate' },
  { to: '/audit-logs', label: 'System Audit Logs', group: 'SaaS Platform', icon: History, roles: ['admin', 'super_admin'], keywords: 'security trail activity' },
  { to: '/community', label: 'Community Feed', group: 'Community', icon: MessageSquare, roles: ['admin', 'resident'] },
  { to: '/polls', label: 'Society Polls & Voting', group: 'Community', icon: Vote, roles: ['admin', 'resident'] },
  { to: '/emergency', label: 'Emergency SOS Directory', group: 'Community', icon: PhoneCall, roles: ['admin', 'resident', 'gatekeeper'] },
];

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  const filtered = useMemo(() => {
    if (!user) return [];
    const q = query.trim().toLowerCase();
    return commands
      .filter((c) => c.roles.includes(user.role))
      .filter((c) => {
        if (!q) return true;
        return (
          c.label.toLowerCase().includes(q) ||
          c.group.toLowerCase().includes(q) ||
          (c.keywords || '').includes(q)
        );
      });
  }, [user, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-start justify-center pt-[12vh] px-4 bg-slate-950/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <Search className="w-5 h-5 text-emerald-600 shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to module, e.g. Car QR, Billing, Parking..."
            className="flex-1 bg-transparent text-sm focus:outline-none text-slate-900 dark:text-white placeholder:text-slate-400"
          />
          <kbd className="hidden sm:inline-flex px-2 py-0.5 text-[10px] font-mono font-semibold rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-8">No matching modules found.</p>
          ) : (
            filtered.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.to}
                  onClick={() => {
                    navigate(item.to);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-left group transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {item.label}
                      </p>
                      <p className="text-[11px] text-slate-500">{item.group}</p>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-emerald-600 shrink-0" />
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
