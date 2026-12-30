import { Menu, Sun, Moon, LogOut, Search, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth, UserRole } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';

export function Header({
  onOpenMenu,
  desktopSidebarOpen,
  onToggleDesktopSidebar,
  onOpenCommand,
}: {
  onOpenMenu: () => void;
  desktopSidebarOpen: boolean;
  onToggleDesktopSidebar: () => void;
  onOpenCommand: () => void;
}) {
  const { user, logout, switchDemoRole } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { notify } = useToast();
  const navigate = useNavigate();

  const handleSwitch = async (role: UserRole) => {
    try {
      await switchDemoRole(role);
      notify(`Switched view to ${role.replace('_', ' ').toUpperCase()}`, 'info');
      navigate(
        role === 'super_admin'
          ? '/super-admin'
          : role === 'gatekeeper'
          ? '/gate-console'
          : '/'
      );
    } catch {
      notify('Could not switch role right now', 'error');
    }
  };

  const initials = (user?.name || 'SM')
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <header className="sticky top-0 z-20 h-14 sm:h-16 bg-white/85 dark:bg-[#0d1322]/85 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/80 px-3 sm:px-4 lg:px-6 flex items-center justify-between gap-2 sm:gap-4 no-print">
      <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
        <button
          onClick={onOpenMenu}
          className="lg:hidden p-2 rounded-xl text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 shrink-0"
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={onToggleDesktopSidebar}
          className="hidden lg:inline-flex items-center justify-center p-2 rounded-xl text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 shrink-0 transition-colors"
          title={desktopSidebarOpen ? 'Hide sidebar menu' : 'Show sidebar menu'}
          aria-label={desktopSidebarOpen ? 'Hide sidebar menu' : 'Show sidebar menu'}
        >
          {desktopSidebarOpen ? (
            <PanelLeftClose className="w-5 h-5" />
          ) : (
            <PanelLeftOpen className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
          )}
        </button>

        {/* Mobile brand + compact role selector */}
        <div className="flex lg:hidden items-center gap-2 min-w-0">
          <img src="/logo.svg" alt="SocietyMitra" className="w-7 h-7 shrink-0" />
          <select
            aria-label="Switch demo role"
            value={user?.role || 'admin'}
            onChange={(e) => handleSwitch(e.target.value as UserRole)}
            className="text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2 py-1.5 capitalize"
          >
            <option value="super_admin">Super Admin</option>
            <option value="admin">Admin View</option>
            <option value="resident">Resident View</option>
            <option value="gatekeeper">Gatekeeper</option>
          </select>
        </div>

        {/* Desktop Command Search Pill */}
        <button
          type="button"
          onClick={onOpenCommand}
          className="hidden md:flex items-center justify-between gap-4 w-64 lg:w-72 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/90 dark:bg-slate-800/60 hover:border-emerald-400 text-slate-400 text-xs transition-colors"
        >
          <span className="flex items-center gap-2">
            <Search className="w-3.5 h-3.5" />
            Quick jump to module...
          </span>
          <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-mono font-semibold text-slate-500">
            Ctrl K
          </kbd>
        </button>

        {/* Desktop segmented role switcher */}
        <div className="hidden xl:flex items-center gap-0.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/60">
          {(['super_admin', 'admin', 'resident', 'gatekeeper'] as UserRole[]).map((role) => (
            <button
              key={role}
              onClick={() => handleSwitch(role)}
              className={`px-2.5 py-1 rounded-lg text-xs capitalize font-semibold transition-all whitespace-nowrap ${
                user?.role === role
                  ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              {role === 'super_admin' ? 'Super Admin' : role}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-1 sm:gap-2 shrink-0">
        <button
          onClick={onOpenCommand}
          className="md:hidden p-2 rounded-xl text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          aria-label="Quick search"
        >
          <Search className="w-5 h-5" />
        </button>
        <button
          onClick={toggleTheme}
          className="p-2 rounded-xl text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          title="Toggle light / dark mode"
          aria-label="Toggle theme"
        >
          {theme === 'light' ? <Moon className="w-4 h-4 sm:w-5 sm:h-5" /> : <Sun className="w-4 h-4 sm:w-5 sm:h-5" />}
        </button>
        <Link
          to="/profile"
          title="Profile"
          aria-label="Profile"
          className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-500 to-teal-700 text-white font-display font-bold text-[11px] flex items-center justify-center shadow-sm hover:opacity-90 transition-opacity"
        >
          {initials}
        </Link>
        <button
          onClick={() => {
            logout();
            navigate('/login');
          }}
          className="inline-flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50"
          aria-label="Logout"
        >
          <LogOut className="w-4 h-4" />
          <span className="hidden sm:inline">Logout</span>
        </button>
      </div>
    </header>
  );
}
