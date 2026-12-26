import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  Compass,
  Utensils,
  Bell,
  Shield,
  MessageSquare,
  Printer,
  Wallet,
  QrCode,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  Calendar,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDate, formatDateTime, formatInrFromPaise, statusBadgeClass } from '../lib/utils';

type DashTab = 'bookings' | 'notifications' | 'account';

export function DashboardPage() {
  const { user, notify, logout } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState<DashTab>('bookings');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');

  const walletQ = useQuery({
    queryKey: ['wallet'],
    queryFn: () => api.get<{ wallet: { balance_paise: number } }>('/wallet'),
    enabled: Boolean(user),
  });
  const hotelBookingsQ = useQuery({
    queryKey: ['my-hotel-bookings'],
    queryFn: () => api.get<{ bookings: Array<Record<string, unknown>> }>('/hotels/my-bookings'),
    enabled: Boolean(user),
  });
  const tourBookingsQ = useQuery({
    queryKey: ['my-tour-bookings'],
    queryFn: () => api.get<{ bookings: Array<Record<string, unknown>> }>('/tours/my-bookings'),
    enabled: Boolean(user),
  });
  const restQ = useQuery({
    queryKey: ['my-reservations'],
    queryFn: () => api.get<{ reservations: Array<Record<string, unknown>> }>('/restaurants/my-reservations'),
    enabled: Boolean(user),
  });
  const notifQ = useQuery({
    queryKey: ['notifications'],
    queryFn: () =>
      api.get<{
        notifications: Array<Record<string, unknown>>;
        firebase?: { configured: boolean; mode: string };
      }>('/notifications'),
    enabled: Boolean(user),
  });
  const sessionsQ = useQuery({
    queryKey: ['sessions'],
    queryFn: () => api.get<{ sessions: Array<Record<string, unknown>> }>('/auth/sessions'),
    enabled: Boolean(user),
  });
  const ticketsQ = useQuery({
    queryKey: ['my-tickets'],
    queryFn: () => api.get<{ tickets: Array<Record<string, unknown>> }>('/support/my'),
    enabled: Boolean(user),
  });

  const testPush = useMutation({
    mutationFn: () =>
      api.post<{ delivery: { delivered: number; mode: string } }>('/notifications/test-push'),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['notifications'] });
      notify(
        res.delivery.mode === 'live-fcm'
          ? `Push notification dispatched (${res.delivery.delivered} device(s)).`
          : 'Notification saved to your inbox.',
        res.delivery.mode === 'live-fcm' ? 'success' : 'info'
      );
    },
    onError: (e) => notify(e instanceof ApiError ? e.message : 'Test push failed', 'warning'),
  });

  const cancelTour = useMutation({
    mutationFn: (id: string) => api.post<{ refundedPaise: number }>(`/tours/bookings/${id}/cancel`),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['my-tour-bookings'] });
      qc.invalidateQueries({ queryKey: ['my-passes'] });
      qc.invalidateQueries({ queryKey: ['wallet'] });
      notify(`Tour cancelled. Refunded ${formatInrFromPaise(res.refundedPaise)} to wallet.`, 'success');
    },
    onError: (e) => notify(e instanceof ApiError ? e.message : 'Cancel failed', 'warning'),
  });

  const cancelHotel = useMutation({
    mutationFn: (id: string) => api.post<{ refundedPaise: number }>(`/hotels/bookings/${id}/cancel`),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['my-hotel-bookings'] });
      qc.invalidateQueries({ queryKey: ['wallet'] });
      notify(`Cancelled. Refunded ${formatInrFromPaise(res.refundedPaise)} to wallet.`, 'success');
    },
    onError: (e) => notify(e instanceof ApiError ? e.message : 'Cancel failed', 'warning'),
  });

  const cancelReservation = useMutation({
    mutationFn: (id: string) => api.post(`/restaurants/reservations/${id}/cancel`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['my-reservations'] });
      notify('Table reservation cancelled.', 'info');
    },
    onError: (e) => notify(e instanceof ApiError ? e.message : 'Cancel failed', 'warning'),
  });

  const createTicket = useMutation({
    mutationFn: () => api.post('/support', { subject, category: 'BOOKING', message }),
    onSuccess: () => {
      setSubject('');
      setMessage('');
      qc.invalidateQueries({ queryKey: ['my-tickets'] });
      notify('Support ticket submitted.', 'success');
    },
  });

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-10 dark:border-navy-800 dark:bg-navy-900">
          <h1 className="font-display text-2xl font-bold text-navy-900 dark:text-white">
            Sign in to view your dashboard
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Access your hotel stays, tours, restaurant tables, QR passes, and wallet.
          </p>
          <Link to="/login" className="btn-accent mt-6">Sign In</Link>
        </div>
      </div>
    );
  }

  if (user.role === 'HOTEL_ADMIN') return <Navigate to="/hotel-portal" replace />;
  if (user.role === 'TOUR_OPERATOR') return <Navigate to="/tour-portal" replace />;

  const hotelBookings = hotelBookingsQ.data?.bookings || [];
  const tourBookings = tourBookingsQ.data?.bookings || [];
  const reservations = restQ.data?.reservations || [];
  const notifications = notifQ.data?.notifications || [];
  const sessions = sessionsQ.data?.sessions || [];
  const tickets = ticketsQ.data?.tickets || [];
  const walletPaise = walletQ.data?.wallet?.balance_paise ?? 0;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 space-y-6 overflow-x-clip">
      {/* Refined Dark-Navy Welcome Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-navy-950 via-navy-900 to-navy-800 p-5 sm:p-7 text-white shadow-card">
        <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-sky-500/15 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-14 left-1/3 h-40 w-40 rounded-full bg-orange-500/10 blur-2xl" />

        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
              <span className="rounded-md bg-white/10 px-2 py-0.5 uppercase tracking-wider text-sky-200">
                Traveler Account
              </span>
              {user.emailVerified ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/20 px-2 py-0.5 text-emerald-200">
                  <CheckCircle2 className="h-3 w-3" /> Email verified
                </span>
              ) : (
                <Link
                  to="/verify-email"
                  className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 px-2 py-0.5 text-amber-200 hover:bg-amber-500/30 transition"
                >
                  <AlertCircle className="h-3 w-3" /> Verify email <ArrowRight className="h-3 w-3" />
                </Link>
              )}
            </div>
            <h1 className="mt-2.5 font-display text-2xl sm:text-3xl font-bold tracking-tight break-words">
              Welcome back, {user.fullName}
            </h1>
            <p className="mt-0.5 text-xs sm:text-sm text-slate-300 break-all">{user.email}</p>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 no-print w-full lg:w-auto shrink-0">
            <Link
              to="/passes"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/20"
            >
              <QrCode className="h-4 w-4 text-sky-300" /> QR Passes
            </Link>
            <Link
              to="/wallet"
              className="btn-accent !py-2.5 text-xs sm:text-sm"
            >
              <Wallet className="h-4 w-4" /> Wallet
            </Link>
            <button
              onClick={() => window.print()}
              className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/5 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-slate-200 transition hover:bg-white/15"
            >
              <Printer className="h-4 w-4" /> Print
            </button>
          </div>
        </div>
      </div>

      {/* 4 Crisp KPI Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-navy-800 dark:bg-navy-900">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Hotel stays</span>
            <Building2 className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-2 font-display text-2xl sm:text-3xl font-bold text-navy-900 dark:text-white tabular-nums">
            {hotelBookings.length}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-navy-800 dark:bg-navy-900">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Tour bookings</span>
            <Compass className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-2 font-display text-2xl sm:text-3xl font-bold text-navy-900 dark:text-white tabular-nums">
            {tourBookings.length}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-navy-800 dark:bg-navy-900">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Dining tables</span>
            <Utensils className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-2 font-display text-2xl sm:text-3xl font-bold text-navy-900 dark:text-white tabular-nums">
            {reservations.length}
          </div>
        </div>

        <Link
          to="/wallet"
          className="group rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 transition hover:border-slate-300 dark:border-navy-800 dark:bg-navy-900"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Wallet balance</span>
            <Wallet className="h-4 w-4 text-orange-500" />
          </div>
          <div className="mt-2 font-display text-xl sm:text-2xl font-bold text-navy-900 group-hover:text-orange-600 dark:text-white tabular-nums truncate">
            {formatInrFromPaise(walletPaise)}
          </div>
        </Link>
      </div>

      {/* Clean Underline Section Tabs */}
      <div className="border-b border-slate-200 dark:border-navy-800 no-print">
        <nav className="flex gap-6 overflow-x-auto no-scrollbar">
          {[
            { key: 'bookings' as DashTab, label: 'Trips & Bookings', count: hotelBookings.length + tourBookings.length + reservations.length },
            { key: 'notifications' as DashTab, label: 'Notifications', count: notifications.length },
            { key: 'account' as DashTab, label: 'Security & Support', count: tickets.length },
          ].map((t) => {
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`relative shrink-0 whitespace-nowrap pb-3 text-sm font-semibold transition flex items-center gap-2 ${
                  active
                    ? 'text-navy-900 dark:text-white'
                    : 'text-slate-500 hover:text-navy-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                {t.label}
                {t.count > 0 && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                      active
                        ? 'bg-navy-900 text-white dark:bg-sky-500 dark:text-navy-950'
                        : 'bg-slate-100 text-slate-500 dark:bg-navy-800 dark:text-slate-400'
                    }`}
                  >
                    {t.count}
                  </span>
                )}
                {active && (
                  <span className="absolute inset-x-0 bottom-0 h-0.5 bg-navy-900 dark:bg-sky-400 rounded-full" />
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* TAB 1: TRIPS & BOOKINGS */}
      {tab === 'bookings' && (
        <div className="space-y-6">
          {/* Hotel Bookings */}
          <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden dark:border-navy-800 dark:bg-navy-900">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4 sm:px-6 dark:border-navy-800">
              <h2 className="font-display text-base sm:text-lg font-bold text-navy-900 dark:text-white flex items-center gap-2">
                <Building2 className="h-4 w-4 text-slate-400" /> Hotel bookings
              </h2>
              <Link to="/hotels" className="text-xs font-semibold text-navy-900 hover:text-orange-600 dark:text-sky-400 inline-flex items-center gap-1">
                Book stay <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            {/* Mobile Card View */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-navy-800">
              {hotelBookings.map((b) => (
                <div key={String(b.id)} className="p-4 text-xs space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-slate-700 dark:text-sky-300">{String(b.booking_code)}</span>
                    <span className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass(String(b.status))}`}>
                      {String(b.status)}
                    </span>
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-navy-900 dark:text-white">{String(b.hotel_name)}</div>
                    <div className="text-slate-500">{String(b.room_type)}</div>
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-500">
                    <Calendar className="h-3.5 w-3.5 text-slate-400" />
                    {formatDate(String(b.check_in_date))} — {formatDate(String(b.check_out_date))}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-navy-800">
                    <span className="text-sm font-bold text-navy-900 dark:text-white tabular-nums">
                      {formatInrFromPaise(b.total_paise as number)}{' '}
                      <span className="text-[10px] font-normal text-slate-400">incl. GST</span>
                    </span>
                    <div className="flex items-center gap-3">
                      <Link to="/passes" className="font-semibold text-sky-600 hover:underline">QR Pass</Link>
                      {b.status === 'CONFIRMED' && (
                        <button onClick={() => cancelHotel.mutate(String(b.id))} className="text-slate-500 hover:text-rose-600 font-medium">
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
              {hotelBookings.length === 0 && (
                <div className="px-6 py-10 text-center">
                  <p className="text-sm font-medium text-slate-600 dark:text-slate-300">No hotel bookings yet</p>
                  <Link to="/hotels" className="btn-secondary mt-3 !py-1.5 !text-xs">Browse hotels</Link>
                </div>
              )}
            </div>

            {/* Desktop Clean Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="bg-slate-50/80 text-left text-xs font-semibold text-slate-500 dark:bg-navy-950/60 dark:text-slate-400">
                  <tr>
                    <th className="py-3 pl-6 pr-3">Booking ID</th>
                    <th className="py-3 pr-3">Property</th>
                    <th className="py-3 pr-3">Dates</th>
                    <th className="py-3 pr-3">Total (incl. GST)</th>
                    <th className="py-3 pr-3">Status</th>
                    <th className="py-3 pr-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
                  {hotelBookings.map((b) => (
                    <tr key={String(b.id)} className="hover:bg-slate-50/50 dark:hover:bg-navy-950/40 transition">
                      <td className="py-4 pl-6 pr-3 font-mono text-xs font-semibold text-navy-900 dark:text-sky-300">
                        {String(b.booking_code)}
                      </td>
                      <td className="py-4 pr-3">
                        <div className="font-semibold text-navy-900 dark:text-white">{String(b.hotel_name)}</div>
                        <div className="text-xs text-slate-500">{String(b.room_type)}</div>
                      </td>
                      <td className="py-4 pr-3 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                        {formatDate(String(b.check_in_date))} — {formatDate(String(b.check_out_date))}
                      </td>
                      <td className="py-4 pr-3 font-semibold text-navy-900 dark:text-white tabular-nums">
                        {formatInrFromPaise(b.total_paise as number)}
                      </td>
                      <td className="py-4 pr-3">
                        <span className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClass(String(b.status))}`}>
                          {String(b.status)}
                        </span>
                      </td>
                      <td className="py-4 pr-6 text-right text-xs whitespace-nowrap">
                        <div className="inline-flex items-center gap-3">
                          <Link to="/passes" className="font-semibold text-sky-600 hover:underline dark:text-sky-400">
                            QR Pass
                          </Link>
                          {b.status === 'CONFIRMED' && (
                            <button
                              onClick={() => cancelHotel.mutate(String(b.id))}
                              className="font-medium text-slate-500 hover:text-rose-600 transition"
                            >
                              Cancel &amp; refund
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {hotelBookings.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-6 py-10 text-center text-sm text-slate-400">
                        No hotel bookings yet. Explore verified stays to book your first trip.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Balanced 2-Column Grid: Tour Bookings + Restaurant Reservations */}
          <div className="grid gap-6 lg:grid-cols-2 min-w-0">
            <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col dark:border-navy-800 dark:bg-navy-900 min-w-0">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6 dark:border-navy-800">
                <h2 className="font-display text-base font-bold text-navy-900 dark:text-white flex items-center gap-2">
                  <Compass className="h-4 w-4 text-slate-400" /> Tour bookings
                </h2>
                <Link to="/tours" className="text-xs font-semibold text-navy-900 hover:text-orange-600 dark:text-sky-400 inline-flex items-center gap-1">
                  Explore tours <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
              <div className="flex-1 divide-y divide-slate-100 dark:divide-navy-800">
                {tourBookings.map((t) => (
                  <div key={String(t.id)} className="p-4 sm:p-5 flex gap-3.5 text-xs min-w-0">
                    {Boolean(t.image_url) && (
                      <img src={String(t.image_url)} alt={String(t.title)} className="h-16 w-20 rounded-xl object-cover shrink-0 hidden sm:block" />
                    )}
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-slate-600 dark:text-sky-300">{String(t.booking_code)}</span>
                        <span className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass(String(t.status))}`}>
                          {String(t.status)}
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-navy-900 dark:text-white truncate">{String(t.title)}</div>
                      <div className="text-slate-500">
                        {String(t.destination_name)} · {String(t.duration_days)} days · {String(t.travelers)} traveler(s)
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                        <span className="text-slate-600 dark:text-slate-300 tabular-nums">
                          {formatDate(String(t.travel_date))} · <strong className="text-navy-900 dark:text-white">{formatInrFromPaise(t.total_paise as number)}</strong>
                        </span>
                        <div className="flex items-center gap-3">
                          {Boolean(t.entry_pass_code) && (
                            <Link to="/passes" className="font-semibold text-sky-600 hover:underline">QR Pass</Link>
                          )}
                          {t.status === 'CONFIRMED' && (
                            <button onClick={() => cancelTour.mutate(String(t.id))} className="text-slate-500 hover:text-rose-600 font-medium">
                              Cancel
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
                {tourBookings.length === 0 && (
                  <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-400 dark:bg-navy-800">
                      <Compass className="h-5 w-5" />
                    </span>
                    <p className="mt-3 text-sm font-medium text-navy-900 dark:text-white">No tour bookings yet</p>
                    <p className="mt-1 text-xs text-slate-500">Discover guided tours with transport and instant QR passes.</p>
                    <Link to="/tours" className="btn-secondary mt-4 !py-1.5 !text-xs">
                      Browse tour packages
                    </Link>
                  </div>
                )}
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col dark:border-navy-800 dark:bg-navy-900 min-w-0">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6 dark:border-navy-800">
                <h2 className="font-display text-base font-bold text-navy-900 dark:text-white flex items-center gap-2">
                  <Utensils className="h-4 w-4 text-slate-400" /> Restaurant reservations
                </h2>
                <Link to="/restaurants" className="text-xs font-semibold text-navy-900 hover:text-orange-600 dark:text-sky-400 inline-flex items-center gap-1">
                  Find dining <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
              <div className="flex-1 divide-y divide-slate-100 dark:divide-navy-800">
                {reservations.map((r) => (
                  <div key={String(r.id)} className="p-4 sm:p-5 flex flex-wrap items-start justify-between gap-3 text-xs min-w-0">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="font-mono font-semibold text-slate-600 dark:text-sky-300">
                        {String(r.reservation_code)}
                      </div>
                      <div className="text-sm font-semibold text-navy-900 dark:text-white break-words">
                        {String(r.restaurant_name)}
                      </div>
                      <div className="text-slate-500">
                        {formatDateTime(String(r.reservation_time))} · Party of {String(r.party_size)}
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-2 shrink-0">
                      <span className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass(String(r.status))}`}>
                        {String(r.status)}
                      </span>
                      {r.status === 'CONFIRMED' && (
                        <button
                          onClick={() => cancelReservation.mutate(String(r.id))}
                          className="text-[11px] font-medium text-slate-400 hover:text-rose-600"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {reservations.length === 0 && (
                  <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-400 dark:bg-navy-800">
                      <Utensils className="h-5 w-5" />
                    </span>
                    <p className="mt-3 text-sm font-medium text-navy-900 dark:text-white">No table reservations</p>
                    <p className="mt-1 text-xs text-slate-500">Reserve local restaurants with no prepayment required.</p>
                    <Link to="/restaurants" className="btn-secondary mt-4 !py-1.5 !text-xs">
                      Explore restaurants
                    </Link>
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: NOTIFICATIONS */}
      {tab === 'notifications' && (
        <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden dark:border-navy-800 dark:bg-navy-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6 dark:border-navy-800">
            <div className="flex items-center gap-2.5">
              <Bell className="h-4 w-4 text-slate-400" />
              <h2 className="font-display text-base font-bold text-navy-900 dark:text-white">Notifications</h2>
              <span
                className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                  notifQ.data?.firebase?.configured
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'bg-slate-100 text-slate-600 dark:bg-navy-800 dark:text-slate-300'
                }`}
              >
                {notifQ.data?.firebase?.configured ? 'Push live' : 'In-app'}
              </span>
            </div>
            <button
              onClick={() => testPush.mutate()}
              disabled={testPush.isPending}
              className="btn-secondary !py-1.5 !px-3.5 !text-xs"
            >
              {testPush.isPending ? 'Sending…' : 'Send test notification'}
            </button>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-navy-800">
            {notifications.map((n) => (
              <div key={String(n.id)} className="px-5 py-4 sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-navy-900 dark:text-white break-words">
                    {String(n.title)}
                  </div>
                  <span className="text-[11px] text-slate-400">{formatDateTime(String(n.created_at))}</span>
                </div>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300 break-words leading-relaxed">
                  {String(n.message)}
                </p>
              </div>
            ))}
            {notifications.length === 0 && (
              <div className="px-6 py-12 text-center text-sm text-slate-400">
                You&apos;re all caught up — no notifications yet.
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB 3: SECURITY & SUPPORT */}
      {tab === 'account' && (
        <div className="grid gap-6 lg:grid-cols-2 min-w-0">
          <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden dark:border-navy-800 dark:bg-navy-900 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4 sm:px-6 dark:border-navy-800">
              <h2 className="font-display text-base font-bold text-navy-900 dark:text-white flex items-center gap-2">
                <Shield className="h-4 w-4 text-slate-400" /> Active sessions
              </h2>
              <button
                onClick={() => api.post('/auth/logout-all').then(logout)}
                className="text-xs font-semibold text-rose-600 hover:underline"
              >
                Sign out all devices
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-navy-800">
              {sessions.map((s) => (
                <div key={String(s.id)} className="px-5 py-3.5 sm:px-6 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-navy-900 dark:text-slate-200 break-all">
                      {String(s.ip_address)}
                    </span>
                    {Boolean(s.is_current) && (
                      <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                        This device
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-xs text-slate-400 truncate">{String(s.user_agent)}</div>
                </div>
              ))}
              {sessions.length === 0 && (
                <div className="p-6 text-center text-sm text-slate-400">No active sessions found.</div>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden dark:border-navy-800 dark:bg-navy-900 min-w-0">
            <div className="border-b border-slate-100 px-5 py-4 sm:px-6 dark:border-navy-800">
              <h2 className="font-display text-base font-bold text-navy-900 dark:text-white flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-slate-400" /> Support tickets
              </h2>
            </div>
            <div className="p-5 sm:p-6 space-y-4">
              <div className="space-y-2.5">
                <input
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="input-field text-sm"
                  placeholder="Subject"
                />
                <textarea
                  rows={2}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="input-field text-sm"
                  placeholder="Describe how we can help…"
                />
                <button
                  onClick={() => createTicket.mutate()}
                  disabled={!subject || !message || createTicket.isPending}
                  className="btn-primary w-full sm:w-auto !py-2 text-xs"
                >
                  {createTicket.isPending ? 'Submitting…' : 'Submit ticket'}
                </button>
              </div>

              {tickets.length > 0 && (
                <div className="divide-y divide-slate-100 border-t border-slate-100 pt-2 dark:divide-navy-800 dark:border-navy-800">
                  {tickets.map((t) => (
                    <div key={String(t.id)} className="flex items-center justify-between gap-3 py-2.5 text-xs min-w-0">
                      <span className="truncate font-medium text-navy-900 dark:text-white min-w-0">
                        {String(t.subject)}
                      </span>
                      <span className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass(String(t.status))}`}>
                        {String(t.status)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
