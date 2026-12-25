import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ScanLine, ShieldAlert } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDateTime, formatInrFromPaise, statusBadgeClass } from '../lib/utils';
import { QrScannerPanel } from '../components/pass/QrScannerPanel';

export function CheckinPage() {
  const { user, isStaff } = useAuth();
  const qc = useQueryClient();
  const [selectedPayload, setSelectedPayload] = useState('');

  const logsQ = useQuery({
    queryKey: ['checkin-logs'],
    queryFn: () =>
      api.get<{
        checkinLogs: Array<Record<string, unknown>>;
        verifications: Array<Record<string, unknown>>;
        sampleActivePasses: Array<{ pass_code: string; holder_name: string; title: string; status: string; qr_payload: string; kind: string }>;
      }>('/checkin/logs'),
    enabled: Boolean(user && isStaff),
  });

  if (!user || !isStaff) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="card-surface p-10">
          <ShieldAlert className="mx-auto h-10 w-10 text-amber-500" />
          <h1 className="mt-4 font-display text-2xl font-extrabold">Staff Role Required</h1>
          <p className="mt-2 text-sm text-slate-500">
            Sign in as <strong>Hotel Admin</strong>, <strong>Tour Operator</strong>, or <strong>Super Admin</strong> to scan QR passes.
          </p>
          <Link to="/login" className="btn-accent mt-6">Sign in as Staff</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
      <div>
        <span className="text-xs font-bold uppercase tracking-wider text-emerald-600">Live Camera QR Desk</span>
        <h1 className="mt-1 font-display text-3xl font-extrabold text-navy-900 dark:text-white flex items-center gap-2">
          <ScanLine className="h-8 w-8 text-sky-500" /> QR Check-In / Check-Out Scanner
        </h1>
      </div>

      <QrScannerPanel
        allowCheckOut
        initialPayload={selectedPayload}
        walletLabel={user.role === 'HOTEL_ADMIN' ? 'Hostel Wallet' : user.role === 'TOUR_OPERATOR' ? 'Tour Wallet' : 'Wallet'}
        onSuccess={() => {
          qc.invalidateQueries({ queryKey: ['checkin-logs'] });
          qc.invalidateQueries({ queryKey: ['wallet'] });
          qc.invalidateQueries({ queryKey: ['partner-hotels'] });
          qc.invalidateQueries({ queryKey: ['operator-portal'] });
        }}
      />

      {/* Quick Pass Loader + Recent Activity */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-4 card-surface p-5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
            Active Passes (Tap to Load)
          </h3>
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {(logsQ.data?.sampleActivePasses || []).map((p) => (
              <button
                key={p.pass_code}
                onClick={() => setSelectedPayload(p.qr_payload)}
                className="w-full rounded-xl border border-slate-200 p-3 text-left hover:border-sky-500 dark:border-navy-700"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-bold text-sky-600">{p.pass_code}</span>
                  <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass(p.status)}`}>
                    {p.kind} · {p.status}
                  </span>
                </div>
                <div className="mt-1 text-xs font-medium text-navy-900 dark:text-white truncate">{p.title}</div>
                <div className="text-[11px] text-slate-500">{p.holder_name}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-8 card-surface p-4 sm:p-6">
          <h2 className="font-display font-bold text-navy-900 dark:text-white mb-4">Recent Check-In / Check-Out Log</h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-xs">
              <thead className="border-b border-slate-200 text-left text-slate-500 dark:border-navy-700">
                <tr>
                  <th className="py-2 pr-3">Pass</th>
                  <th className="py-2 pr-3">Action</th>
                  <th className="py-2 pr-3">Staff</th>
                  <th className="py-2 pr-3">Late Fee</th>
                  <th className="py-2">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
                {(logsQ.data?.checkinLogs || []).map((l) => (
                  <tr key={String(l.id)}>
                    <td className="py-2.5 pr-3 font-mono font-semibold text-sky-600">{String(l.pass_code)}</td>
                    <td className="py-2.5 pr-3"><span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass(String(l.action))}`}>{String(l.action)}</span></td>
                    <td className="py-2.5 pr-3">{String(l.staff_name)}</td>
                    <td className="py-2.5 pr-3">{Number(l.late_fee_paise) > 0 ? formatInrFromPaise(l.late_fee_paise as number) : '—'}</td>
                    <td className="py-2.5 text-slate-500">{formatDateTime(String(l.event_time))}</td>
                  </tr>
                ))}
                {(logsQ.data?.checkinLogs || []).length === 0 && (
                  <tr><td colSpan={5} className="py-6 text-center text-slate-400">No check-in/out events yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
