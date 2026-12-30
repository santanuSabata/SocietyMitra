import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Building2,
  ReceiptIndianRupee,
  ShieldCheck,
  ScanLine,
  Users,
  UserCheck,
  CarFront,
  QrCode,
  Wrench,
  Crown,
  Menu,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function MobileBottomNav({ onOpenMore }: { onOpenMore: () => void }) {
  const { user } = useAuth();
  if (!user) return null;

  const items =
    user.role === 'super_admin'
      ? [
          { to: '/super-admin', label: 'Overview', icon: LayoutDashboard },
          { to: '/super-admin/societies', label: 'Societies', icon: Building2 },
          { to: '/super-admin/payments', label: 'Payments', icon: ReceiptIndianRupee },
          { to: '/super-admin/plans', label: 'Plans', icon: Crown },
        ]
      : user.role === 'admin'
      ? [
          { to: '/', label: 'Home', icon: LayoutDashboard },
          { to: '/units', label: 'Flats', icon: Building2 },
          { to: '/billing', label: 'Billing', icon: ReceiptIndianRupee },
          { to: '/gate-console', label: 'Gate', icon: ShieldCheck },
        ]
      : user.role === 'gatekeeper'
      ? [
          { to: '/gate-console', label: 'Gate', icon: ShieldCheck },
          { to: '/car-gate', label: 'Car QR', icon: ScanLine },
          { to: '/visitors', label: 'Visitors', icon: Users },
          { to: '/staff-attendance', label: 'Staff', icon: UserCheck },
        ]
      : [
          { to: '/', label: 'Home', icon: LayoutDashboard },
          { to: '/pre-approve', label: 'QR Pass', icon: QrCode },
          { to: '/my-bills', label: 'Bills', icon: ReceiptIndianRupee },
          { to: '/helpdesk', label: 'Help', icon: Wrench },
        ];

  return (
    <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-t border-slate-200 dark:border-slate-800 safe-pb no-print">
      <div className="grid grid-cols-5 h-16">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/' || item.to === '/super-admin'}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                  isActive
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`
              }
            >
              <Icon className="w-5 h-5" />
              <span className="leading-none">{item.label}</span>
            </NavLink>
          );
        })}
        <button
          type="button"
          onClick={onOpenMore}
          className="flex flex-col items-center justify-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 active:text-emerald-600"
        >
          <Menu className="w-5 h-5" />
          <span className="leading-none">More</span>
        </button>
      </div>
    </nav>
  );
}
