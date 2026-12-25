import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck, Users, CalendarCheck, IndianRupee, Building2, QrCode, Lock } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDateTime, formatInrFromPaise, statusBadgeClass } from '../lib/utils';

type Tab = 'overview' | 'users' | 'bookings' | 'ledger' | 'audit';

export function AdminPage() {
  const { user, isAdmin, notify } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>('overview');
  const [chainResult, setChainResult] = useState<{ valid: boolean; checked: number } | null>(null);

  const overviewQ = useQuery({
    queryKey: ['admin-overview'],
    queryFn: () => api.get<{ stats: Record<string, unknown> }>('/admin/overview'),
    enabled: Boolean(user && isAdmin),
  });
  const usersQ = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => api.get<{ users: Array<Record<string, unknown>> }>('/admin/users'),
    enabled: Boolean(user && user.role === 'SUPER_ADMIN' && tab === 'users'),
  });
  const bookingsQ = useQuery({
    queryKey: ['admin-bookings'],
    queryFn: () =>
      api.get<{
        hotelBookings: Array<Record<string, unknown>>;
        tourBookings: Array<Record<string, unknown>>;
      }>('/admin/bookings'),
    enabled: Boolean(user && isAdmin && tab === 'bookings'),
  });
  const ledgerQ = useQuery({
    queryKey: ['admin-ledger'],
    queryFn: () => api.get<{ ledger: Array<Record<string, unknown>> }>('/admin/wallet-ledger'),
    enabled: Boolean(user && user.role === 'SUPER_ADMIN' && tab === 'ledger'),
  });
  const auditQ = useQuery({
    queryKey: ['admin-audit'],
    queryFn: () => api.get<{ logs: Array<Record<string, unknown>> }>('/admin/audit-logs'),
    enabled: Boolean(user && user.role === 'SUPER_ADMIN' && tab === 'audit'),
  });

  const verifyChain = useMutation({
    mutationFn: () => api.get<{ valid: boolean; checked: number }>('/admin/audit-logs/verify'),
    onSuccess: (res) => {
      setChainResult(res);
      notify(res.valid ? `Hash chain intact (${res.checked} logs verified)!` : 'Hash chain integrity broken!', res.valid ? 'success' : 'warning');
    },
    onError: (e) => notify(e instanceof ApiError ? e.message : 'Verification failed', 'warning'),
  });

  const toggleUser = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      api.patch(`/admin/users/${id}/status`, { isActive }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      notify('User status updated', 'success');
    },
  });

  if (!user || !isAdmin) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="card-surface p-10">
          <Lock className="mx-auto h-10 w-10 text-rose-500" />
          <h1 className="mt-4 font-display text-2xl font-extrabold">Authorized Admins Only</h1>
          <p className="mt-2 text-sm text-slate-500">
            Please sign in with an administrator account to access this console.
          </p>
          <Link to="/login" className="btn-accent mt-6">Sign In</Link>
        </div>
      </div>
    );
  }

  const stats = overviewQ.data?.stats || {};

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-orange-500">RBAC Governance · {user.role}</span>
          <h1 className="mt-1 font-display text-3xl font-extrabold text-navy-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="h-8 w-8 text-sky-500" /> Admin Control Center
          </h1>
        </div>
        <div className="flex flex-nowrap overflow-x-auto no-scrollbar gap-2 pb-1 w-full sm:w-auto sm:flex-wrap sm:overflow-visible">
          {(['overview', 'bookings', 'users', 'ledger', 'audit'] as Tab[]).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`shrink-0 whitespace-nowrap rounded-xl px-4 py-2 text-xs font-bold uppercase tracking-wide transition ${
                tab === t ? 'bg-navy-900 text-white dark:bg-sky-500 dark:text-navy-950' : 'btn-secondary !py-2'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card-surface p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">Total Users <Users className="h-4 w-4 text-sky-500" /></div>
          <div className="mt-2 font-display text-3xl font-extrabold text-navy-900 dark:text-white">{String(stats.totalUsers ?? '—')}</div>
        </div>
        <div className="card-surface p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">Total Bookings <CalendarCheck className="h-4 w-4 text-orange-500" /></div>
          <div className="mt-2 font-display text-3xl font-extrabold text-navy-900 dark:text-white">{String(stats.totalBookings ?? '—')}</div>
        </div>
        <div className="card-surface p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">Booking Revenue <IndianRupee className="h-4 w-4 text-emerald-500" /></div>
          <div className="mt-2 font-display text-3xl font-extrabold text-emerald-600">{formatInrFromPaise(stats.totalRevenuePaise as number)}</div>
        </div>
        <div className="card-surface p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">Total Wallet Custody <Building2 className="h-4 w-4 text-navy-600" /></div>
          <div className="mt-2 font-display text-3xl font-extrabold text-navy-900 dark:text-sky-300">{formatInrFromPaise(stats.totalWalletBalancePaise as number)}</div>
        </div>
      </div>

      {tab === 'overview' && (
        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <div className="card-surface p-6">
            <h2 className="font-display font-bold mb-4">Active Inventory & Queues</h2>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-navy-950">Hotels: <strong>{String(stats.activeHotels ?? 0)}</strong></div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-navy-950">Restaurants: <strong>{String(stats.activeRestaurants ?? 0)}</strong></div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-navy-950">Tour Packages: <strong>{String(stats.activeTours ?? 0)}</strong></div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-navy-950">Pending Refunds: <strong>{String(stats.pendingRefunds ?? 0)}</strong></div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-navy-950">Pending Payments: <strong>{String(stats.pendingPayments ?? 0)}</strong></div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-navy-950">Open Tickets: <strong>{String(stats.openTickets ?? 0)}</strong></div>
            </div>
          </div>

          <div className="card-surface p-6">
            <h2 className="font-display font-bold flex items-center gap-2 mb-4">
              <QrCode className="h-5 w-5 text-sky-500" /> QR Verification Breakdown
            </h2>
            <div className="space-y-2">
              {((stats.qrVerificationStats as Array<{ result: string; count: number }>) || []).map((s) => (
                <div key={s.result} className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-2.5 text-sm dark:bg-navy-950">
                  <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass(s.result)}`}>{s.result}</span>
                  <span className="font-bold">{s.count}</span>
                </div>
              ))}
              {((stats.qrVerificationStats as Array<unknown>) || []).length === 0 && (
                <p className="text-xs text-slate-400">No QR scans logged yet. Visit the Scan Desk to verify passes.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'users' && (
        <div className="mt-6 card-surface p-4 sm:p-6 overflow-x-auto">
          <table className="w-full min-w-[600px] text-xs">
            <thead className="border-b border-slate-200 text-left text-slate-500">
              <tr><th className="py-2 pr-3">Name</th><th className="py-2 pr-3">Email</th><th className="py-2 pr-3">Role</th><th className="py-2 pr-3">Wallet</th><th className="py-2 pr-3">Status</th><th className="py-2">Action</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
              {(usersQ.data?.users || []).map((u) => (
                <tr key={String(u.id)}>
                  <td className="py-3 pr-3 font-semibold">{String(u.full_name)}</td>
                  <td className="py-3 pr-3 font-mono">{String(u.email)}</td>
                  <td className="py-3 pr-3 font-bold text-sky-600">{String(u.role)}</td>
                  <td className="py-3 pr-3">{formatInrFromPaise(u.wallet_balance_paise as number)}</td>
                  <td className="py-3 pr-3">{u.is_active ? 'Active' : 'Disabled'}</td>
                  <td className="py-3">
                    {u.role !== 'SUPER_ADMIN' && (
                      <button
                        onClick={() => toggleUser.mutate({ id: String(u.id), isActive: !u.is_active })}
                        className="text-orange-600 font-semibold hover:underline"
                      >
                        {u.is_active ? 'Disable' : 'Enable'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'bookings' && (
        <div className="mt-6 card-surface p-4 sm:p-6 overflow-x-auto">
          <h3 className="font-display font-bold mb-3">Hotel Bookings</h3>
          <table className="w-full min-w-[560px] text-xs">
            <thead className="border-b border-slate-200 text-left text-slate-500">
              <tr><th className="py-2 pr-3">Code</th><th className="py-2 pr-3">Guest</th><th className="py-2 pr-3">Hotel</th><th className="py-2 pr-3">Total</th><th className="py-2">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
              {(bookingsQ.data?.hotelBookings || []).map((b) => (
                <tr key={String(b.id)}>
                  <td className="py-2.5 pr-3 font-mono font-bold text-sky-600">{String(b.booking_code)}</td>
                  <td className="py-2.5 pr-3">{String(b.customer_name)}</td>
                  <td className="py-2.5 pr-3">{String(b.hotel_name)} ({String(b.room_type)})</td>
                  <td className="py-2.5 pr-3 font-bold">{formatInrFromPaise(b.total_paise as number)}</td>
                  <td className="py-2.5"><span className={`rounded-full border px-2 py-0.5 font-semibold ${statusBadgeClass(String(b.status))}`}>{String(b.status)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'ledger' && (
        <div className="mt-6 card-surface p-4 sm:p-6 overflow-x-auto">
          <h3 className="font-display font-bold mb-3">Global Double-Entry Ledger (Immutable)</h3>
          <table className="w-full min-w-[600px] text-xs">
            <thead className="border-b border-slate-200 text-left text-slate-500">
              <tr><th className="py-2 pr-3">Account</th><th className="py-2 pr-3">Type</th><th className="py-2 pr-3">Amount</th><th className="py-2 pr-3">Description</th><th className="py-2">Time</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
              {(ledgerQ.data?.ledger || []).map((l) => (
                <tr key={String(l.id)}>
                  <td className="py-2 pr-3 font-mono text-[11px]">{String(l.account_code).slice(0, 26)}</td>
                  <td className="py-2 pr-3 font-bold">{String(l.entry_type)}</td>
                  <td className="py-2 pr-3 font-mono">{formatInrFromPaise(l.amount_paise as number)}</td>
                  <td className="py-2 pr-3">{String(l.description)}</td>
                  <td className="py-2 text-slate-500">{formatDateTime(String(l.created_at))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'audit' && (
        <div className="mt-6 card-surface p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h3 className="font-display font-bold">Immutable Hash-Chained Audit Trail</h3>
            <button onClick={() => verifyChain.mutate()} className="btn-primary !py-2 !text-xs">
              Verify SHA-256 Chain Integrity
            </button>
          </div>
          {chainResult && (
            <div className={`mb-4 rounded-xl p-3 text-xs font-bold ${chainResult.valid ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
              {chainResult.valid
                ? `✅ Integrity Verified: All ${chainResult.checked} audit records form an unbroken SHA-256 hash chain.`
                : `⚠️ Integrity Failure detected!`}
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-xs">
              <thead className="border-b border-slate-200 text-left text-slate-500">
                <tr><th className="py-2 pr-3">Action</th><th className="py-2 pr-3">Actor</th><th className="py-2 pr-3">Status</th><th className="py-2 pr-3">IP</th><th className="py-2 pr-3">Hash</th><th className="py-2">Time</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
                {(auditQ.data?.logs || []).map((a) => (
                  <tr key={String(a.id)}>
                    <td className="py-2 pr-3 font-mono font-semibold text-navy-900 dark:text-sky-300">{String(a.action)}</td>
                    <td className="py-2 pr-3">{String(a.actor_email || 'system')}</td>
                    <td className="py-2 pr-3"><span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass(String(a.status))}`}>{String(a.status)}</span></td>
                    <td className="py-2 pr-3 font-mono text-slate-500">{String(a.ip_address || '—')}</td>
                    <td className="py-2 pr-3 font-mono text-[10px] text-slate-400">{String(a.record_hash).slice(0, 12)}…</td>
                    <td className="py-2 text-slate-500">{formatDateTime(String(a.created_at))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
