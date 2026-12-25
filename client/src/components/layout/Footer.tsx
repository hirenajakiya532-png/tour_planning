import { Link } from 'react-router-dom';
import { Compass, ShieldCheck, Lock, QrCode, Wallet } from 'lucide-react';

export function Footer() {
  return (
    <footer className="mt-20 border-t border-slate-200 bg-navy-950 text-slate-300 dark:border-navy-800">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-4">
          <div className="md:col-span-1">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500 text-navy-950">
                <Compass className="h-5 w-5" />
              </span>
              <span className="font-display text-xl font-extrabold text-white">
                TOUR<span className="text-orange-400">IFY</span>
              </span>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-slate-400">
              End-to-end smart tour planning, hotel bookings, curated dining, HMAC-signed digital passes,
              and a double-entry ledger wallet built on PostgreSQL.
            </p>
            <div className="mt-4 inline-flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-300">
              Development Sandbox · Sample Catalog
            </div>
          </div>

          <div>
            <h4 className="font-display text-sm font-bold uppercase tracking-wider text-white">Explore</h4>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li><Link to="/destinations" className="hover:text-sky-400 transition-colors">Destinations</Link></li>
              <li><Link to="/planner" className="hover:text-sky-400 transition-colors">Trip Planner & Map</Link></li>
              <li><Link to="/hotels" className="hover:text-sky-400 transition-colors">Hotels & Stays</Link></li>
              <li><Link to="/restaurants" className="hover:text-sky-400 transition-colors">Restaurants & Dining</Link></li>
              <li><Link to="/tours" className="hover:text-sky-400 transition-colors">Tour Packages</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="font-display text-sm font-bold uppercase tracking-wider text-white">Traveler Tools</h4>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li><Link to="/passes" className="hover:text-sky-400 transition-colors">Digital Entry & Stay Passes</Link></li>
              <li><Link to="/wallet" className="hover:text-sky-400 transition-colors">Double-Entry Wallet</Link></li>
              <li><Link to="/dashboard" className="hover:text-sky-400 transition-colors">Bookings & Invoices</Link></li>
              <li><Link to="/checkin" className="hover:text-sky-400 transition-colors">QR Check-In Desk</Link></li>
              <li><Link to="/admin" className="hover:text-sky-400 transition-colors">Admin & Audit Logs</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="font-display text-sm font-bold uppercase tracking-wider text-white">Security Architecture</h4>
            <ul className="mt-4 space-y-2.5 text-xs text-slate-400">
              <li className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-400" /> OWASP Top 10 layered defenses</li>
              <li className="flex items-center gap-2"><Lock className="h-4 w-4 text-sky-400" /> Scrypt + CSRF + RBAC sessions</li>
              <li className="flex items-center gap-2"><QrCode className="h-4 w-4 text-orange-400" /> HMAC-SHA256 single-use QR passes</li>
              <li className="flex items-center gap-2"><Wallet className="h-4 w-4 text-amber-400" /> Immutable double-entry ledger</li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-navy-800 pt-6 text-xs text-slate-500 sm:flex-row">
          <p>© {new Date().getFullYear()} TOURIFY Platform. Live Razorpay & SMTP require production credentials.</p>
          <p className="font-mono">API Docs: /api/docs · Health: /api/health</p>
        </div>
      </div>
    </footer>
  );
}
