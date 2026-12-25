import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Building2, Compass, Utensils, Bell, Shield, MessageSquare, Printer } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDate, formatDateTime, formatInrFromPaise, statusBadgeClass } from '../lib/utils';

export function DashboardPage() {
  const { user, notify, logout } = useAuth();
  const qc = useQueryClient();
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');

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
        firebase?: { projectId: string; configured: boolean; mode: string; note: string };
      }>('/notifications'),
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

  const cancelTour = useMutation({
    mutationFn: (id: string) => api.post<{ refundedPaise: number }>(`/tours/bookings/${id}/cancel`),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['my-tour-bookings'] });
      qc.invalidateQueries({ queryKey: ['my-passes'] });
      qc.invalidateQueries({ queryKey: ['wallet'] });
      notify(`Tour cancelled! Refunded ${formatInrFromPaise(res.refundedPaise)} to wallet.`, 'success');
    },
    onError: (e) => notify(e instanceof ApiError ? e.message : 'Cancel failed', 'warning'),
  });

  const cancelHotel = useMutation({
    mutationFn: (id: string) => api.post<{ refundedPaise: number }>(`/hotels/bookings/${id}/cancel`),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['my-hotel-bookings'] });
      qc.invalidateQueries({ queryKey: ['wallet'] });
      notify(`Cancelled! Refunded ${formatInrFromPaise(res.refundedPaise)} to wallet.`, 'success');
    },
    onError: (e) => notify(e instanceof ApiError ? e.message : 'Cancel failed', 'warning'),
  });

  const createTicket = useMutation({
    mutationFn: () => api.post('/support', { subject, category: 'BOOKING', message }),
    onSuccess: () => {
      setSubject('');
      setMessage('');
      qc.invalidateQueries({ queryKey: ['my-tickets'] });
      notify('Support ticket created', 'success');
    },
  });

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="card-surface p-10">
          <h1 className="font-display text-2xl font-extrabold">Sign in to view your dashboard</h1>
          <Link to="/login" className="btn-accent mt-6">Sign In</Link>
        </div>
      </div>
    );
  }

  if (user.role === 'HOTEL_ADMIN') return <Navigate to="/hotel-portal" replace />;
  if (user.role === 'TOUR_OPERATOR') return <Navigate to="/tour-portal" replace />;

  return (
    <div className="mx-auto max-w-7xl px-3.5 py-6 sm:px-6 sm:py-10 lg:px-8 space-y-5 sm:space-y-8 overflow-x-clip">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <span className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-sky-600">{user.role}</span>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-navy-900 dark:text-white break-words">
            Welcome, {user.fullName}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 break-all">
            {user.email} · {user.emailVerified ? '✅ Email Verified' : '⚠️ Unverified Email'}
          </p>
        </div>
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 no-print w-full sm:w-auto">
          <Link to="/passes" className="btn-secondary !py-2.5 sm:!py-2 text-xs sm:text-sm">My QR Passes</Link>
          <Link to="/wallet" className="btn-accent !py-2.5 sm:!py-2 text-xs sm:text-sm">Digital Wallet</Link>
          <button onClick={() => window.print()} className="btn-secondary !py-2.5 sm:!py-2 text-xs sm:text-sm col-span-2 sm:col-span-1"><Printer className="h-4 w-4" /> Print</button>
        </div>
      </div>

      {/* Hotel Bookings */}
      <section className="card-surface p-4 sm:p-6 min-w-0 w-full">
        <h2 className="font-display text-base sm:text-lg font-bold flex items-center gap-2 mb-4">
          <Building2 className="h-5 w-5 text-sky-500 shrink-0" /> Hotel Bookings & Invoices
        </h2>

        {/* Mobile Card View */}
        <div className="md:hidden space-y-3">
          {(hotelBookingsQ.data?.bookings || []).map((b) => (
            <div key={String(b.id)} className="rounded-2xl border border-slate-200 p-3.5 text-xs space-y-2 dark:border-navy-700">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono font-bold text-sky-600">{String(b.booking_code)}</span>
                <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass(String(b.status))}`}>
                  {String(b.status)}
                </span>
              </div>
              <div>
                <div className="font-display text-sm font-bold text-navy-900 dark:text-white">{String(b.hotel_name)}</div>
                <div className="text-slate-500">{String(b.room_type)}</div>
              </div>
              <div className="text-slate-500">
                {formatDate(String(b.check_in_date))} → {formatDate(String(b.check_out_date))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-navy-800">
                <span className="font-display text-sm font-extrabold text-navy-900 dark:text-sky-300">
                  {formatInrFromPaise(b.total_paise as number)} <span className="text-[10px] font-normal text-slate-400">incl. GST</span>
                </span>
                {b.status === 'CONFIRMED' && (
                  <button onClick={() => cancelHotel.mutate(String(b.id))} className="text-rose-600 hover:underline font-semibold">
                    Cancel & Refund
                  </button>
                )}
              </div>
            </div>
          ))}
          {(hotelBookingsQ.data?.bookings || []).length === 0 && (
            <p className="py-4 text-center text-xs text-slate-400">No hotel bookings yet.</p>
          )}
        </div>

        {/* Desktop Table View */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full min-w-[600px] text-xs">
            <thead className="border-b border-slate-200 text-left text-slate-500 dark:border-navy-700">
              <tr>
                <th className="py-2 pr-3">Code</th>
                <th className="py-2 pr-3">Hotel / Room</th>
                <th className="py-2 pr-3">Dates</th>
                <th className="py-2 pr-3">Total (incl GST)</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
              {(hotelBookingsQ.data?.bookings || []).map((b) => (
                <tr key={String(b.id)}>
                  <td className="py-3 pr-3 font-mono font-bold text-sky-600">{String(b.booking_code)}</td>
                  <td className="py-3 pr-3">
                    <div className="font-semibold text-navy-900 dark:text-white">{String(b.hotel_name)}</div>
                    <div className="text-slate-500">{String(b.room_type)}</div>
                  </td>
                  <td className="py-3 pr-3">{formatDate(String(b.check_in_date))} → {formatDate(String(b.check_out_date))}</td>
                  <td className="py-3 pr-3 font-bold">{formatInrFromPaise(b.total_paise as number)}</td>
                  <td className="py-3 pr-3"><span className={`rounded-full border px-2 py-0.5 font-semibold ${statusBadgeClass(String(b.status))}`}>{String(b.status)}</span></td>
                  <td className="py-3">
                    {b.status === 'CONFIRMED' && (
                      <button onClick={() => cancelHotel.mutate(String(b.id))} className="text-rose-600 hover:underline font-semibold">
                        Cancel & Refund
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {(hotelBookingsQ.data?.bookings || []).length === 0 && (
                <tr><td colSpan={6} className="py-6 text-center text-slate-400">No hotel bookings yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Tour Bookings & Restaurant Reservations */}
      <div className="grid gap-5 sm:gap-6 lg:grid-cols-2 min-w-0">
        <section className="card-surface p-4 sm:p-6 min-w-0 w-full">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="font-display text-base sm:text-lg font-bold flex items-center gap-2">
              <Compass className="h-5 w-5 text-orange-500 shrink-0" /> Tour Bookings
            </h2>
            <Link to="/tours" className="text-xs font-semibold text-sky-600 hover:underline shrink-0">
              Browse Tours →
            </Link>
          </div>
          <div className="space-y-3">
            {(tourBookingsQ.data?.bookings || []).map((t) => (
              <div key={String(t.id)} className="rounded-2xl border border-slate-200 p-3.5 flex gap-3 text-xs dark:border-navy-700 min-w-0">
                {Boolean(t.image_url) && (
                  <img src={String(t.image_url)} alt={String(t.title)} className="h-20 w-24 rounded-xl object-cover shrink-0 hidden sm:block" />
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-bold text-sky-600 break-all">{String(t.booking_code)}</span>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold shrink-0 ${statusBadgeClass(String(t.status))}`}>
                      {String(t.status)}
                    </span>
                  </div>
                  <div className="mt-1 font-display text-sm font-bold text-navy-900 dark:text-white break-words">{String(t.title)}</div>
                  <div className="mt-0.5 text-slate-500">
                    {String(t.destination_name)} · {String(t.duration_days)} Days · {String(t.travelers)} Traveler(s)
                  </div>
                  <div className="mt-0.5 text-slate-500 break-words">{String(t.transport_info)}</div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-navy-800">
                    <div>
                      <span className="text-slate-400">Travel: </span>
                      <strong>{formatDate(String(t.travel_date))}</strong>
                      <span className="ml-2 font-bold text-navy-900 dark:text-sky-300">{formatInrFromPaise(t.total_paise as number)}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      {Boolean(t.entry_pass_code) && (
                        <Link to="/passes" className="font-bold text-sky-600 hover:underline">
                          QR: {String(t.entry_pass_code)}
                        </Link>
                      )}
                      {t.status === 'CONFIRMED' && (
                        <button onClick={() => cancelTour.mutate(String(t.id))} className="font-semibold text-rose-600 hover:underline">
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))}
            {(tourBookingsQ.data?.bookings || []).length === 0 && (
              <p className="text-xs text-slate-400">No tour bookings yet. Explore curated tours to book your first trip!</p>
            )}
          </div>
        </section>

        <section className="card-surface p-4 sm:p-6 min-w-0 w-full">
          <h2 className="font-display text-base sm:text-lg font-bold flex items-center gap-2 mb-4">
            <Utensils className="h-5 w-5 text-emerald-500 shrink-0" /> Restaurant Reservations
          </h2>
          <div className="space-y-3">
            {(restQ.data?.reservations || []).map((r) => (
              <div key={String(r.id)} className="rounded-xl border border-slate-200 p-3 flex flex-wrap items-start justify-between gap-2 text-xs dark:border-navy-700 min-w-0">
                <div className="min-w-0 flex-1">
                  <div className="font-mono font-bold text-sky-600 break-all">{String(r.reservation_code)}</div>
                  <div className="font-semibold text-navy-900 dark:text-white break-words">{String(r.restaurant_name)}</div>
                  <div className="text-slate-500">{formatDateTime(String(r.reservation_time))} · Party of {String(r.party_size)}</div>
                </div>
                <span className={`shrink-0 h-fit rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass(String(r.status))}`}>{String(r.status)}</span>
              </div>
            ))}
            {(restQ.data?.reservations || []).length === 0 && <p className="text-xs text-slate-400">No restaurant reservations yet.</p>}
          </div>
        </section>
      </div>

      {/* Notifications, Active Sessions & Support */}
      <div className="grid gap-5 sm:gap-6 lg:grid-cols-3 min-w-0">
        <section className="card-surface p-4 sm:p-5 min-w-0 w-full">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="font-display font-bold flex items-center gap-2"><Bell className="h-4 w-4 text-orange-500 shrink-0" /> Notifications</h3>
            <span
              className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                notifQ.data?.firebase?.configured
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 bg-slate-100 text-slate-600'
              }`}
            >
              {notifQ.data?.firebase?.configured ? 'Live' : 'In-App'}
            </span>
          </div>
          <button
            onClick={() => testPush.mutate()}
            disabled={testPush.isPending}
            className="btn-secondary w-full !py-2 sm:!py-1.5 !text-xs mb-3"
          >
            {testPush.isPending ? 'Sending...' : 'Send Test Notification'}
          </button>
          <div className="space-y-2 max-h-56 overflow-y-auto">
            {(notifQ.data?.notifications || []).map((n) => (
              <div key={String(n.id)} className="rounded-xl bg-slate-50 p-3 text-xs dark:bg-navy-950">
                <div className="font-bold text-navy-900 dark:text-white break-words">{String(n.title)}</div>
                <p className="mt-0.5 text-slate-500 break-words">{String(n.message)}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="card-surface p-4 sm:p-5 min-w-0 w-full">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="font-display font-bold flex items-center gap-2"><Shield className="h-4 w-4 text-sky-500 shrink-0" /> Active Sessions</h3>
            <button onClick={() => api.post('/auth/logout-all').then(logout)} className="text-[11px] font-bold text-rose-600 hover:underline shrink-0">
              Revoke All
            </button>
          </div>
          <div className="space-y-2">
            {(sessionsQ.data?.sessions || []).map((s) => (
              <div key={String(s.id)} className="rounded-xl bg-slate-50 p-3 text-xs dark:bg-navy-950 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] break-all min-w-0">{String(s.ip_address)}</span>
                  {Boolean(s.is_current) && <span className="text-emerald-600 font-bold text-[10px] shrink-0">Current</span>}
                </div>
                <div className="mt-0.5 text-[10px] text-slate-400 truncate">{String(s.user_agent)}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="card-surface p-4 sm:p-5 min-w-0 w-full">
          <h3 className="font-display font-bold flex items-center gap-2 mb-3"><MessageSquare className="h-4 w-4 text-emerald-500 shrink-0" /> Support Tickets</h3>
          <div className="space-y-2 mb-3">
            <input value={subject} onChange={(e) => setSubject(e.target.value)} className="input-field !py-2 text-xs" placeholder="Subject" />
            <textarea rows={2} value={message} onChange={(e) => setMessage(e.target.value)} className="input-field !py-2 text-xs" placeholder="Describe your issue..." />
            <button onClick={() => createTicket.mutate()} disabled={!subject || !message} className="btn-primary w-full !py-2 !text-xs">
              Submit Ticket
            </button>
          </div>
          <div className="space-y-1.5">
            {(ticketsQ.data?.tickets || []).map((t) => (
              <div key={String(t.id)} className="flex items-center justify-between gap-2 text-xs rounded-lg bg-slate-50 px-3 py-2 dark:bg-navy-950 min-w-0">
                <span className="truncate font-medium min-w-0">{String(t.subject)}</span>
                <span className={`shrink-0 rounded-full border px-2 text-[10px] ${statusBadgeClass(String(t.status))}`}>{String(t.status)}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
