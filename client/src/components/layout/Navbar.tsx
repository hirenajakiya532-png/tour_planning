import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Compass,
  Menu,
  X,
  Sun,
  Moon,
  Wallet,
  QrCode,
  ShieldCheck,
  LogOut,
  User as UserIcon,
  ScanLine,
} from 'lucide-react';
import { useTheme } from '../../lib/theme';
import { useAuth } from '../../lib/auth';

const navLinks = [
  { to: '/destinations', label: 'Destinations' },
  { to: '/planner', label: 'Plan Trip' },
  { to: '/hotels', label: 'Hotels' },
  { to: '/restaurants', label: 'Dining' },
  { to: '/tours', label: 'Tours' },
];

export function Navbar() {
  const [open, setOpen] = useState(false);
  const { theme, toggle } = useTheme();
  const { user, logout, isStaff, isAdmin } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-lg dark:border-navy-800 dark:bg-navy-950/85">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link to="/" className="flex items-center gap-2.5 group">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-navy-900 to-sky-500 text-white shadow-sm group-hover:scale-105 transition-transform">
            <Compass className="h-5 w-5" />
          </span>
          <span className="font-display text-xl font-extrabold tracking-tight text-navy-900 dark:text-white">
            TOUR<span className="text-orange-500">IFY</span>
          </span>
        </Link>

        <nav className="hidden lg:flex items-center gap-1">
          {navLinks.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              className={({ isActive }) =>
                `rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-sky-50 text-navy-900 dark:bg-navy-800 dark:text-sky-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-navy-900 dark:text-slate-300 dark:hover:bg-navy-900 dark:hover:text-white'
                }`
              }
            >
              {l.label}
            </NavLink>
          ))}
          {user && (
            <>
              <NavLink
                to="/passes"
                className={({ isActive }) =>
                  `rounded-lg px-3 py-2 text-sm font-medium transition-colors flex items-center gap-1.5 ${
                    isActive
                      ? 'bg-sky-50 text-navy-900 dark:bg-navy-800 dark:text-sky-300'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-navy-900'
                  }`
                }
              >
                <QrCode className="h-4 w-4 text-sky-500" /> Passes
              </NavLink>
              <NavLink
                to="/wallet"
                className={({ isActive }) =>
                  `rounded-lg px-3 py-2 text-sm font-medium transition-colors flex items-center gap-1.5 ${
                    isActive
                      ? 'bg-sky-50 text-navy-900 dark:bg-navy-800 dark:text-sky-300'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-navy-900'
                  }`
                }
              >
                <Wallet className="h-4 w-4 text-orange-500" /> Wallet
              </NavLink>
            </>
          )}
          {user && ['HOTEL_ADMIN', 'SUPER_ADMIN'].includes(user.role) && (
            <NavLink
              to="/hotel-portal"
              className={({ isActive }) =>
                `rounded-lg px-3 py-2 text-sm font-medium transition-colors flex items-center gap-1.5 ${
                  isActive
                    ? 'bg-orange-50 text-orange-700 dark:bg-navy-800 dark:text-orange-300'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-navy-900'
                }`
              }
            >
              Hotel Portal
            </NavLink>
          )}
          {user && ['TOUR_OPERATOR', 'SUPER_ADMIN'].includes(user.role) && (
            <NavLink
              to="/tour-portal"
              className={({ isActive }) =>
                `rounded-lg px-3 py-2 text-sm font-medium transition-colors flex items-center gap-1.5 ${
                  isActive
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-navy-800 dark:text-emerald-300'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-navy-900'
                }`
              }
            >
              Tour Portal
            </NavLink>
          )}
          {isStaff && (
            <NavLink
              to="/checkin"
              className={({ isActive }) =>
                `rounded-lg px-3 py-2 text-sm font-medium transition-colors flex items-center gap-1.5 ${
                  isActive
                    ? 'bg-sky-50 text-navy-900 dark:bg-navy-800 dark:text-sky-300'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-navy-900'
                }`
              }
            >
              <ScanLine className="h-4 w-4 text-emerald-500" /> Scan
            </NavLink>
          )}
          {isAdmin && (
            <NavLink
              to="/admin"
              className={({ isActive }) =>
                `rounded-lg px-3 py-2 text-sm font-medium transition-colors flex items-center gap-1.5 ${
                  isActive
                    ? 'bg-navy-900 text-white dark:bg-sky-500 dark:text-navy-950'
                    : 'text-navy-900 bg-navy-50 hover:bg-navy-100 dark:bg-navy-800 dark:text-sky-300'
                }`
              }
            >
              <ShieldCheck className="h-4 w-4" /> Admin
            </NavLink>
          )}
        </nav>

        <div className="flex items-center gap-2">
          <button
            onClick={toggle}
            aria-label="Toggle dark mode"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-navy-700 dark:text-slate-300 dark:hover:bg-navy-800"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
          </button>

          {user ? (
            <div className="hidden sm:flex items-center gap-2">
              <Link
                to="/dashboard"
                className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-1.5 text-sm font-medium text-navy-900 hover:bg-slate-50 dark:border-navy-700 dark:text-slate-100 dark:hover:bg-navy-800"
              >
                <UserIcon className="h-4 w-4 text-sky-500" />
                <span className="max-w-[110px] truncate">{user.fullName.split(' ')[0]}</span>
              </Link>
              <button
                onClick={handleLogout}
                title="Sign out"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:border-rose-300 hover:text-rose-600 dark:border-navy-700 dark:text-slate-300"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="hidden sm:flex items-center gap-2">
              <Link to="/login" className="btn-secondary !py-2">
                Sign In
              </Link>
              <Link to="/register" className="btn-accent !py-2">
                Get Started
              </Link>
            </div>
          )}

          <button
            onClick={() => setOpen((o) => !o)}
            className="lg:hidden flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-navy-700"
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {open && (
        <div className="lg:hidden border-t border-slate-200 bg-white px-4 pb-4 pt-2 dark:border-navy-800 dark:bg-navy-950">
          <div className="flex flex-col gap-1">
            {navLinks.map((l) => (
              <Link
                key={l.to}
                to={l.to}
                onClick={() => setOpen(false)}
                className="rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-navy-900"
              >
                {l.label}
              </Link>
            ))}
            {user ? (
              <>
                <Link to="/passes" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2.5 text-sm font-medium">
                  Digital Passes
                </Link>
                <Link to="/wallet" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2.5 text-sm font-medium">
                  Digital Wallet
                </Link>
                <Link to="/dashboard" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2.5 text-sm font-medium">
                  My Dashboard
                </Link>
                {user && ['HOTEL_ADMIN', 'SUPER_ADMIN'].includes(user.role) && (
                  <Link to="/hotel-portal" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2.5 text-sm font-medium">
                    Hotel / Hostel Portal
                  </Link>
                )}
                {user && ['TOUR_OPERATOR', 'SUPER_ADMIN'].includes(user.role) && (
                  <Link to="/tour-portal" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2.5 text-sm font-medium">
                    Tour Operator Portal
                  </Link>
                )}
                {isStaff && (
                  <Link to="/checkin" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2.5 text-sm font-medium">
                    QR Check-In Scanner
                  </Link>
                )}
                {isAdmin && (
                  <Link to="/admin" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2.5 text-sm font-medium">
                    Admin Console
                  </Link>
                )}
                <button
                  onClick={() => {
                    setOpen(false);
                    handleLogout();
                  }}
                  className="mt-2 btn-secondary w-full"
                >
                  Sign Out
                </button>
              </>
            ) : (
              <div className="mt-2 flex gap-2">
                <Link to="/login" onClick={() => setOpen(false)} className="btn-secondary flex-1">
                  Sign In
                </Link>
                <Link to="/register" onClick={() => setOpen(false)} className="btn-accent flex-1">
                  Register
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
