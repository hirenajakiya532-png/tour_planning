import { Link } from 'react-router-dom';
import { Compass, ShieldCheck, Lock, QrCode, Wallet } from 'lucide-react';

export function Footer() {
  return (
    <footer className="mt-14 sm:mt-20 border-t border-slate-200 bg-navy-950 text-slate-300 dark:border-navy-800">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <div className="grid gap-8 sm:grid-cols-2 md:grid-cols-4 md:gap-10">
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
              Your complete platform to plan trips, book verified hotels and tours, reserve top dining,
              and manage digital QR travel passes in one place.
            </p>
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
            <h4 className="font-display text-sm font-bold uppercase tracking-wider text-white">Trust & Safety</h4>
            <ul className="mt-4 space-y-2.5 text-xs text-slate-400">
              <li className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-400" /> Verified stays & instant confirmation</li>
              <li className="flex items-center gap-2"><Lock className="h-4 w-4 text-sky-400" /> Encrypted accounts & secure sessions</li>
              <li className="flex items-center gap-2"><QrCode className="h-4 w-4 text-orange-400" /> Tamper-resistant QR travel passes</li>
              <li className="flex items-center gap-2"><Wallet className="h-4 w-4 text-amber-400" /> Transparent wallet & GST invoices</li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-navy-800 pt-6 text-xs text-slate-500 sm:flex-row">
          <p>© {new Date().getFullYear()} TOURIFY. All rights reserved.</p>
          <p>Support · Privacy · Terms</p>
        </div>
      </div>
    </footer>
  );
}
