import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Wallet, Plus, Download, ShieldCheck, ArrowUpRight, ArrowDownLeft, AlertTriangle } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDateTime, formatInrFromPaise, generateIdempotencyKey, statusBadgeClass } from '../lib/utils';

export function WalletPage() {
  const { user, notify } = useAuth();
  const qc = useQueryClient();
  const [amountInr, setAmountInr] = useState('5000');
  const [method, setMethod] = useState<'UPI' | 'CARD' | 'NETBANKING'>('UPI');
  const [withdrawAmount, setWithdrawAmount] = useState('1000');
  const [payoutDestination, setPayoutDestination] = useState('');
  const [busy, setBusy] = useState(false);

  const isPartnerWallet = Boolean(user && ['HOTEL_ADMIN', 'TOUR_OPERATOR'].includes(user.role));

  const walletQ = useQuery({
    queryKey: ['wallet'],
    queryFn: () =>
      api.get<{
        wallet: { balance_paise: number; currency: string; is_frozen: boolean };
        transactions: Array<Record<string, unknown>>;
        payments: Array<Record<string, unknown>>;
        refunds: Array<Record<string, unknown>>;
      }>('/wallet'),
    enabled: Boolean(user),
  });

  const configQ = useQuery({
    queryKey: ['payment-config'],
    queryFn: () => api.get<{ mode: string; notice: string }>('/payments/config'),
  });

  const withdrawMutation = useMutation({
    mutationFn: () =>
      api.post<{ message: string; newBalancePaise: number }>('/wallet/withdraw', {
        amountInr: Number(withdrawAmount),
        payoutDestination: payoutDestination.trim(),
        idempotencyKey: generateIdempotencyKey('wd'),
      }),
    onSuccess: (res) => {
      setPayoutDestination('');
      qc.invalidateQueries({ queryKey: ['wallet'] });
      notify(res.message, 'success');
    },
    onError: (e) => notify(e instanceof ApiError ? e.message : 'Withdrawal failed', 'warning'),
  });

  const topUpMutation = useMutation({
    mutationFn: async () => {
      setBusy(true);
      try {
        const amt = Number(amountInr);
        const order = await api.post<{ orderId: string; mode: string; amountPaise: number }>(
          '/payments/create-order',
          {
            amountInr: amt,
            method,
            idempotencyKey: generateIdempotencyKey('topup'),
          }
        );

        if (order.mode === 'sandbox') {
          // Clearly labeled Sandbox HMAC flow
          const sbx = await api.post<{ orderId: string; paymentId: string; signature: string }>(
            '/payments/sandbox/complete-order',
            { orderId: order.orderId }
          );
          return await api.post<{ newBalancePaise: number; mode: string }>('/payments/verify', {
            orderId: sbx.orderId,
            paymentId: sbx.paymentId,
            signature: sbx.signature,
          });
        }

        throw new Error('Live Razorpay Checkout modal requires configuring RAZORPAY_KEY_ID in .env.');
      } finally {
        setBusy(false);
      }
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['wallet'] });
      notify(`Sandbox top-up verified via HMAC! Balance: ${formatInrFromPaise(res.newBalancePaise)}`, 'success');
    },
    onError: (e) => notify(e instanceof ApiError || e instanceof Error ? e.message : 'Top-up failed', 'warning'),
  });

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="card-surface p-10">
          <Wallet className="mx-auto h-10 w-10 text-orange-500" />
          <h1 className="mt-4 font-display text-2xl font-extrabold">Sign in to access your Digital Wallet</h1>
          <Link to="/login" className="btn-accent mt-6">Sign In</Link>
        </div>
      </div>
    );
  }

  const wallet = walletQ.data?.wallet;
  const txs = walletQ.data?.transactions || [];
  const payments = walletQ.data?.payments || [];

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-orange-500">Travel Balance & Receipts</span>
          <h1 className="mt-1 font-display text-3xl font-extrabold text-navy-900 dark:text-white">
            TOURIFY Digital Wallet
          </h1>
        </div>
        <a href="/api/wallet/statement" download="tourify-wallet-statement.pdf" className="btn-secondary !py-2">
          <Download className="h-4 w-4" /> Download PDF Statement
        </a>
      </div>

      {configQ.data?.mode === 'sandbox' && (
        <div className="mt-5 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
          <span>
            {isPartnerWallet
              ? 'Payouts are credited automatically when you confirm guest QR codes. Withdrawals are currently recorded in Test Mode (no live bank transfer).'
              : <>Payment gateway is currently in <strong>Test Mode</strong> — no real money is charged.</>}
          </span>
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        {/* Balance Card */}
        <div className="lg:col-span-5 rounded-3xl bg-gradient-to-br from-navy-900 via-navy-800 to-sky-700 p-7 text-white shadow-premium flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-sky-200">
                {isPartnerWallet ? 'Earned Payout Balance' : 'Available Balance'}
              </span>
              <ShieldCheck className="h-5 w-5 text-emerald-300" />
            </div>
            <div className="mt-3 font-display text-3xl sm:text-4xl font-extrabold tracking-tight">
              {formatInrFromPaise(wallet?.balance_paise)}
            </div>
            <p className="mt-1 text-xs text-sky-100/80">
              {isPartnerWallet
                ? 'Currency: INR · Received from verified guest QR bookings'
                : 'Currency: INR · Instant refunds & GST receipts'}
            </p>
          </div>
          {!isPartnerWallet && (
            <div className="mt-6 grid grid-cols-3 gap-2 text-[11px] sm:text-xs">
              {['1000', '5000', '10000'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmountInr(preset)}
                  className={`rounded-xl py-2 font-bold border transition ${
                    amountInr === preset ? 'bg-orange-500 border-orange-400 text-white' : 'border-white/25 bg-white/10 hover:bg-white/20'
                  }`}
                >
                  +₹{Number(preset).toLocaleString('en-IN')}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Partner: WITHDRAW ONLY | Traveler: ADD MONEY */}
        {isPartnerWallet ? (
          <div className="lg:col-span-7 card-surface p-6">
            <h2 className="font-display text-lg font-bold text-navy-900 dark:text-white flex items-center gap-2">
              <ArrowUpRight className="h-5 w-5 text-orange-500" /> Withdraw Earnings to Bank / UPI
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Partner wallets cannot manually add funds — earnings are added automatically when guests check in via QR.
            </p>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <div>
                <label className="text-xs font-semibold text-slate-500">Amount (₹)</label>
                <input
                  type="number"
                  min={100}
                  max={Math.max(100, Math.floor((wallet?.balance_paise || 0) / 100))}
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(e.target.value)}
                  className="input-field mt-1"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-500">UPI ID / Bank Account</label>
                <input
                  value={payoutDestination}
                  onChange={(e) => setPayoutDestination(e.target.value)}
                  placeholder="yourhostel@upi"
                  className="input-field mt-1 font-mono text-xs"
                />
              </div>
              <div className="flex items-end">
                <button
                  onClick={() => withdrawMutation.mutate()}
                  disabled={withdrawMutation.isPending || !payoutDestination.trim() || Number(withdrawAmount) < 100}
                  className="btn-accent w-full"
                >
                  {withdrawMutation.isPending ? 'Processing...' : 'Withdraw'}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="lg:col-span-7 card-surface p-6">
            <h2 className="font-display text-lg font-bold text-navy-900 dark:text-white flex items-center gap-2">
              <Plus className="h-5 w-5 text-orange-500" /> Add Money (Razorpay {configQ.data?.mode === 'live' ? 'Live' : 'Sandbox'})
            </h2>
            <p className="mt-1 text-xs text-slate-500">Zero raw card details are ever stored on TOURIFY servers.</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <div>
                <label className="text-xs font-semibold text-slate-500">Amount (₹100 – ₹5,00,000)</label>
                <input type="number" min={100} max={500000} value={amountInr} onChange={(e) => setAmountInr(e.target.value)} className="input-field mt-1" />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-500">Payment Method</label>
                <select value={method} onChange={(e) => setMethod(e.target.value as typeof method)} className="input-field mt-1">
                  <option value="UPI">UPI (GPay / PhonePe / BHIM)</option>
                  <option value="CARD">Debit / Credit Card</option>
                  <option value="NETBANKING">Net Banking</option>
                </select>
              </div>
              <div className="flex items-end">
                <button onClick={() => topUpMutation.mutate()} disabled={busy} className="btn-accent w-full">
                  {busy ? 'Verifying...' : `Add ₹${Number(amountInr || 0).toLocaleString('en-IN')}`}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Double-Entry Ledger Table */}
      <div className="mt-8 card-surface p-6">
        <h2 className="font-display text-lg font-bold text-navy-900 dark:text-white mb-4">
          Wallet Ledger Statement ({txs.length} entries)
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-xs">
            <thead className="border-b border-slate-200 text-left text-slate-500 dark:border-navy-700">
              <tr>
                <th className="py-2 pr-3">Entry</th>
                <th className="py-2 pr-3">Description</th>
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 pr-3">Amount</th>
                <th className="py-2 pr-3">Balance After</th>
                <th className="py-2">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
              {txs.map((t) => {
                const isCredit = t.entry_type === 'CREDIT';
                return (
                  <tr key={String(t.id)}>
                    <td className="py-3 pr-3">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-bold ${isCredit ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' : 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'}`}>
                        {isCredit ? <ArrowDownLeft className="h-3 w-3" /> : <ArrowUpRight className="h-3 w-3" />}
                        {String(t.entry_type)}
                      </span>
                    </td>
                    <td className="py-3 pr-3 font-medium text-navy-900 dark:text-white">{String(t.description)}</td>
                    <td className="py-3 pr-3 text-slate-500">{String(t.category)}</td>
                    <td className={`py-3 pr-3 font-mono font-bold ${isCredit ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {isCredit ? '+' : '-'}{formatInrFromPaise(t.amount_paise as number)}
                    </td>
                    <td className="py-3 pr-3 font-mono font-semibold">{formatInrFromPaise(t.balance_after_paise as number)}</td>
                    <td className="py-3 text-slate-500">{formatDateTime(String(t.created_at))}</td>
                  </tr>
                );
              })}
              {txs.length === 0 && (
                <tr><td colSpan={6} className="py-8 text-center text-slate-400">No ledger transactions yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Payment Receipts */}
      {payments.length > 0 && (
        <div className="mt-8 card-surface p-4 sm:p-6">
          <h2 className="font-display text-lg font-bold text-navy-900 dark:text-white mb-4">Payment Receipts</h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-xs">
              <thead className="border-b border-slate-200 text-left text-slate-500 dark:border-navy-700">
                <tr>
                  <th className="py-2 pr-3">Order ID</th>
                  <th className="py-2 pr-3">Mode</th>
                  <th className="py-2 pr-3">Method</th>
                  <th className="py-2 pr-3">Amount</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
                {payments.map((p) => (
                  <tr key={String(p.id)}>
                    <td className="py-2.5 pr-3 font-mono">{String(p.provider_order_id)}</td>
                    <td className="py-2.5 pr-3 uppercase font-bold">{String(p.mode)}</td>
                    <td className="py-2.5 pr-3">{String(p.method || '—')}</td>
                    <td className="py-2.5 pr-3 font-bold">{formatInrFromPaise(p.amount_paise as number)}</td>
                    <td className="py-2.5 pr-3"><span className={`rounded-full border px-2 py-0.5 font-semibold ${statusBadgeClass(String(p.status))}`}>{String(p.status)}</span></td>
                    <td className="py-2.5 text-slate-500">{formatDateTime(String(p.created_at))}</td>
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
