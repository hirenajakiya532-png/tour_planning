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
  Building2,
} from 'lucide-react';
import { useTheme } from '../../lib/theme';
import { useAuth } from '../../lib/auth';

const customerNavLinks = [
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

  const isHotelOnly = user?.role === 'HOTEL_ADMIN';
  const isTourOnly = user?.role === 'TOUR_OPERATOR';
  const isPartner = isHotelOnly || isTourOnly;

  const homeTarget = isHotelOnly ? '/hotel-portal' : isTourOnly ? '/tour-portal' : '/';

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-lg dark:border-navy-800 dark:bg-navy-950/85">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link to={homeTarget} className="flex items-center gap-2.5 group">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-navy-900 to-sky-500 text-white shadow-sm group-hover:scale-105 transition-transform">
            <Compass className="h-5 w-5" />
          </span>
          <span className="font-display text-xl font-extrabold tracking-tight text-navy-900 dark:text-white">
            TOUR<span className="text-orange-500">IFY</span>
          </span>
        </Link>

        {/* Strict Role-Based Desktop Navigation */}
        <nav className="hidden lg:flex items-center gap-1">
          {isHotelOnly ? (
            <>
              <NavLink
                to="/hotel-portal"
                className={({ isActive }) =>
                  `rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors flex items-center gap-1.5 ${
                    isActive
                      ? 'bg-orange-50 text-orange-700 dark:bg-navy-800 dark:text-orange-300'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-navy-900'
                  }`
                }
              >
                <Building2 className="h-4 w-4 text-orange-500" /> Hotel Portal
              </NavLink>
              <NavLink
                to="/checkin"
                className={({ isActive }) =>
                  `rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors flex items-center gap-1.5 ${
                    isActive
                      ? 'bg-sky-50 text-navy-900 dark:bg-navy-800 dark:text-sky-300'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-navy-900'
                  }`
                }
              >
                <ScanLine className="h-4 w-4 text-emerald-500" /> Scan QR
              </NavLink>
              <NavLink
                to="/wallet"
                className={({ isActive }) =>
                  `rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors flex items-center gap-1.5 ${
                    isActive
                      ? 'bg-sky-50 text-navy-900 dark:bg-navy-800 dark:text-sky-300'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-navy-900'
                  }`
                }
              >
                <Wallet className="h-4 w-4 text-orange-500" /> Hostel Wallet
              </NavLink>
            </>
          ) : isTourOnly ? (
            <>
              <NavLink
                to="/tour-portal"
                className={({ isActive }) =>
                  `rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors flex items-center gap-1.5 ${
                    isActive
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-navy-800 dark:text-emerald-300'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-navy-900'
                  }`
                }
              >
                <Compass className="h-4 w-4 text-emerald-500" /> Tour Portal
              </NavLink>
              <NavLink
                to="/checkin"
                className={({ isActive }) =>
                  `rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors flex items-center gap-1.5 ${
                    isActive
                      ? 'bg-sky-50 text-navy-900 dark:bg-navy-800 dark:text-sky-300'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-navy-900'
                  }`
                }
              >
                <ScanLine className="h-4 w-4 text-sky-500" /> Scan QR
              </NavLink>
              <NavLink
                to="/wallet"
                className={({ isActive }) =>
                  `rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors flex items-center gap-1.5 ${
                    isActive
                      ? 'bg-sky-50 text-navy-900 dark:bg-navy-800 dark:text-sky-300'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-navy-900'
                  }`
                }
              >
                <Wallet className="h-4 w-4 text-orange-500" /> Tour Wallet
              </NavLink>
            </>
          ) : (
            <>
              {customerNavLinks.map((l) => (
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
              {isStaff && !isPartner && (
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
              {isAdmin && !isPartner && (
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
            </>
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
                to={isHotelOnly ? '/hotel-portal' : isTourOnly ? '/tour-portal' : '/dashboard'}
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
            aria-label={open ? 'Close menu' : 'Open menu'}
            className="lg:hidden flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-navy-700"
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Strict Role-Based Mobile Menu */}
      {open && (
        <div className="lg:hidden max-h-[calc(100vh-4rem)] overflow-y-auto border-t border-slate-200 bg-white px-4 pb-5 pt-3 shadow-lg dark:border-navy-800 dark:bg-navy-950">
          {user && (
            <div className="mb-2.5 flex items-center gap-2.5 rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-navy-900">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-navy-900 text-xs font-extrabold text-white dark:bg-sky-500 dark:text-navy-950">
                {user.fullName.charAt(0).toUpperCase()}
              </span>
              <div className="min-w-0">
                <div className="text-sm font-bold text-navy-900 dark:text-white truncate">{user.fullName}</div>
                <div className="text-[11px] text-slate-500 truncate">{user.email}</div>
              </div>
            </div>
          )}
          <div className="flex flex-col gap-1">
            {isHotelOnly ? (
              <>
                <Link to="/hotel-portal" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2.5 text-sm font-semibold">Hotel Portal</Link>
                <Link to="/checkin" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2.5 text-sm font-semibold">Scan Guest QR</Link>
                <Link to="/wallet" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2.5 text-sm font-semibold">Hostel Wallet</Link>
              </>
            ) : isTourOnly ? (
              <>
                <Link to="/tour-portal" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2.5 text-sm font-semibold">Tour Portal</Link>
                <Link to="/checkin" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2.5 text-sm font-semibold">Scan Client QR</Link>
                <Link to="/wallet" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2.5 text-sm font-semibold">Tour Wallet</Link>
              </>
            ) : (
              <>
                {customerNavLinks.map((l) => (
                  <Link
                    key={l.to}
                    to={l.to}
                    onClick={() => setOpen(false)}
                    className="rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-navy-900"
                  >
                    {l.label}
                  </Link>
                ))}
                {user && (
                  <>
                    <Link to="/passes" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2.5 text-sm font-medium">Digital Passes</Link>
                    <Link to="/wallet" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2.5 text-sm font-medium">Digital Wallet</Link>
                    <Link to="/dashboard" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2.5 text-sm font-medium">My Dashboard</Link>
                    {isStaff && <Link to="/checkin" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2.5 text-sm font-medium">QR Scan Desk</Link>}
                    {isAdmin && <Link to="/admin" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2.5 text-sm font-medium">Admin Console</Link>}
                  </>
                )}
              </>
            )}

            {user ? (
              <button
                onClick={() => {
                  setOpen(false);
                  handleLogout();
                }}
                className="mt-2 btn-secondary w-full"
              >
                Sign Out
              </button>
            ) : (
              <div className="mt-2 flex gap-2">
                <Link to="/login" onClick={() => setOpen(false)} className="btn-secondary flex-1">Sign In</Link>
                <Link to="/register" onClick={() => setOpen(false)} className="btn-accent flex-1">Register</Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
