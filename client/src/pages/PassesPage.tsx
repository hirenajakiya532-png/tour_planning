import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { QrCode, Plus, Building2, Ticket, CheckCircle2, Sparkles } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { addDaysIso, formatInr, generateIdempotencyKey } from '../lib/utils';
import { DigitalPassCard } from '../components/pass/DigitalPassCard';

type Filter = 'ALL' | 'STAY' | 'ENTRY' | 'ACTIVE';

const PASS_PRICES: Record<'TOURIST_ENTRY' | 'ATTRACTION_ENTRY' | 'EVENT_ENTRY', number> = {
  TOURIST_ENTRY: 499,
  ATTRACTION_ENTRY: 350,
  EVENT_ENTRY: 799,
};

export function PassesPage() {
  const { user, notify } = useAuth();
  const qc = useQueryClient();
  const [filter, setFilter] = useState<Filter>('ALL');
  const [passType, setPassType] = useState<'TOURIST_ENTRY' | 'ATTRACTION_ENTRY' | 'EVENT_ENTRY'>('TOURIST_ENTRY');
  const [title, setTitle] = useState('All-City Heritage Explorer Pass');
  const [locationName, setLocationName] = useState('Jaipur, Rajasthan');
  const [validFrom, setValidFrom] = useState(addDaysIso(0));
  const [validDays, setValidDays] = useState(1);

  const passesQ = useQuery({
    queryKey: ['my-passes'],
    queryFn: () =>
      api.get<{
        entryPasses: Array<Record<string, unknown>>;
        stayPasses: Array<Record<string, unknown>>;
      }>('/passes/my'),
    enabled: Boolean(user),
  });

  const buyPass = useMutation({
    mutationFn: () =>
      api.post('/passes/purchase', {
        passType,
        title,
        locationName,
        validFrom,
        validDays,
        idempotencyKey: generateIdempotencyKey('pass'),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['my-passes'] });
      qc.invalidateQueries({ queryKey: ['wallet'] });
      notify('Your new digital pass is ready!', 'success');
    },
    onError: (e) => notify(e instanceof ApiError ? e.message : 'Purchase failed', 'warning'),
  });

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="card-surface p-10">
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-sky-50 text-sky-600 dark:bg-navy-800 dark:text-sky-400">
            <QrCode className="h-8 w-8" />
          </span>
          <h1 className="mt-5 font-display text-2xl font-extrabold text-navy-900 dark:text-white">
            Your Digital Travel Passes
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Sign in to view hotel stay passes, attraction tickets, and tour QR codes.
          </p>
          <Link to="/login" className="btn-accent mt-6">
            Sign In to View Passes
          </Link>
        </div>
      </div>
    );
  }

  const entryPasses = passesQ.data?.entryPasses || [];
  const stayPasses = passesQ.data?.stayPasses || [];
  const activeCount =
    entryPasses.filter((p) => p.status === 'ACTIVE').length +
    stayPasses.filter((p) => ['RESERVED', 'CHECKED_IN'].includes(String(p.stay_status))).length;

  const estimatedTotal = PASS_PRICES[passType] * Math.max(1, validDays);

  const visibleStay =
    filter === 'ALL' || filter === 'STAY'
      ? stayPasses
      : filter === 'ACTIVE'
      ? stayPasses.filter((p) => ['RESERVED', 'CHECKED_IN'].includes(String(p.stay_status)))
      : [];

  const visibleEntry =
    filter === 'ALL' || filter === 'ENTRY'
      ? entryPasses
      : filter === 'ACTIVE'
      ? entryPasses.filter((p) => p.status === 'ACTIVE')
      : [];

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Header Banner */}
      <div className="rounded-3xl bg-gradient-to-r from-navy-950 via-navy-900 to-sky-800 p-6 sm:p-8 text-white shadow-premium">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-sky-200">
              <Sparkles className="h-3.5 w-3.5 text-orange-400" /> Digital Ticket Wallet
            </span>
            <h1 className="mt-3 font-display text-3xl font-extrabold sm:text-4xl">My Digital Passes</h1>
            <p className="mt-1.5 text-sm text-slate-200/90 max-w-xl">
              Show these QR passes at hotel reception, attraction gates, or tour pickups for instant check-in.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:gap-4">
            <div className="rounded-2xl bg-white/10 px-2 py-2.5 sm:px-4 sm:py-3 backdrop-blur-sm text-center">
              <div className="font-display text-xl sm:text-2xl font-extrabold">{stayPasses.length + entryPasses.length}</div>
              <div className="text-[11px] text-sky-200">Total</div>
            </div>
            <div className="rounded-2xl bg-emerald-500/20 px-2 py-2.5 sm:px-4 sm:py-3 backdrop-blur-sm text-center border border-emerald-400/30">
              <div className="font-display text-xl sm:text-2xl font-extrabold text-emerald-300">{activeCount}</div>
              <div className="text-[11px] text-emerald-100">Active</div>
            </div>
            <div className="rounded-2xl bg-white/10 px-2 py-2.5 sm:px-4 sm:py-3 backdrop-blur-sm text-center">
              <div className="font-display text-xl sm:text-2xl font-extrabold text-orange-300">{stayPasses.length}</div>
              <div className="text-[11px] text-sky-200">Stays</div>
            </div>
          </div>
        </div>
      </div>

      {/* Purchase New Pass Card */}
      <section className="mt-8 card-surface p-6 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h2 className="font-display text-lg font-bold text-navy-900 dark:text-white flex items-center gap-2">
            <Plus className="h-5 w-5 text-orange-500" /> Buy a New Entry Pass
          </h2>
          <div className="rounded-xl bg-sky-50 px-3.5 py-1.5 text-xs font-bold text-navy-900 dark:bg-navy-800 dark:text-sky-200">
            Total: <span className="text-orange-600 dark:text-orange-400">{formatInr(estimatedTotal)}</span>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-12 items-end">
          <div className="md:col-span-3">
            <label className="text-[11px] font-semibold text-slate-500">Pass Type</label>
            <select
              value={passType}
              onChange={(e) => setPassType(e.target.value as typeof passType)}
              className="input-field mt-1 text-sm"
            >
              <option value="TOURIST_ENTRY">Tourist Entry (₹499/day)</option>
              <option value="ATTRACTION_ENTRY">Attraction Entry (₹350/day)</option>
              <option value="EVENT_ENTRY">Event Entry (₹799/day)</option>
            </select>
          </div>
          <div className="md:col-span-3">
            <label className="text-[11px] font-semibold text-slate-500">Pass Title</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="input-field mt-1 text-sm"
              placeholder="e.g. City Heritage Pass"
            />
          </div>
          <div className="md:col-span-2">
            <label className="text-[11px] font-semibold text-slate-500">City / Venue</label>
            <input
              value={locationName}
              onChange={(e) => setLocationName(e.target.value)}
              className="input-field mt-1 text-sm"
              placeholder="Jaipur"
            />
          </div>
          <div className="md:col-span-2 grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-semibold text-slate-500">Start</label>
              <input
                type="date"
                value={validFrom}
                onChange={(e) => setValidFrom(e.target.value)}
                className="input-field mt-1 !px-2 text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-500">Days</label>
              <input
                type="number"
                min={1}
                max={14}
                value={validDays}
                onChange={(e) => setValidDays(Math.max(1, Number(e.target.value) || 1))}
                className="input-field mt-1 !px-2 text-xs"
              />
            </div>
          </div>
          <div className="md:col-span-2">
            <button
              onClick={() => buyPass.mutate()}
              disabled={buyPass.isPending || !title.trim() || !locationName.trim()}
              className="btn-accent w-full !py-2.5"
            >
              {buyPass.isPending ? 'Issuing...' : 'Issue Pass'}
            </button>
          </div>
        </div>
      </section>

      {/* Filter Pills */}
      <div className="mt-8 flex flex-wrap items-center gap-2 no-print">
        {(
          [
            { key: 'ALL', label: `All Passes (${stayPasses.length + entryPasses.length})`, icon: QrCode },
            { key: 'ACTIVE', label: `Active (${activeCount})`, icon: CheckCircle2 },
            { key: 'STAY', label: `Hotel Stays (${stayPasses.length})`, icon: Building2 },
            { key: 'ENTRY', label: `Entry & Tours (${entryPasses.length})`, icon: Ticket },
          ] as const
        ).map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setFilter(key)}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition-all ${
              filter === key
                ? 'bg-navy-900 text-white shadow-sm dark:bg-sky-500 dark:text-navy-950'
                : 'border border-slate-200 bg-white text-slate-600 hover:border-sky-400 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-300'
            }`}
          >
            <Icon className="h-3.5 w-3.5" /> {label}
          </button>
        ))}
      </div>

      {/* Stay Passes Grid */}
      {visibleStay.length > 0 && (
        <section className="mt-8">
          <h2 className="font-display text-xl font-bold text-navy-900 dark:text-white flex items-center gap-2">
            <Building2 className="h-5 w-5 text-orange-500" /> Hotel Stay Passes
          </h2>
          <div className="mt-4 grid gap-6 lg:grid-cols-2">
            {visibleStay.map((p) => (
              <DigitalPassCard
                key={String(p.id)}
                kind="STAY"
                passCode={String(p.pass_code)}
                passType="STAY_PASS"
                title={`${String(p.hotel_name)} — ${String(p.room_type)}`}
                holderName={String(p.holder_name)}
                location={String(p.hotel_name)}
                validFrom={String(p.check_in_date)}
                validUntil={String(p.check_out_date)}
                status={String(p.stay_status)}
                qrPayload={String(p.qr_payload)}
                lateFeePaise={Number(p.late_fee_paise || 0)}
              />
            ))}
          </div>
        </section>
      )}

      {/* Entry & Tour Passes Grid */}
      {visibleEntry.length > 0 && (
        <section className="mt-10">
          <h2 className="font-display text-xl font-bold text-navy-900 dark:text-white flex items-center gap-2">
            <Ticket className="h-5 w-5 text-sky-500" /> Entry, Attraction & Tour Passes
          </h2>
          <div className="mt-4 grid gap-6 lg:grid-cols-2">
            {visibleEntry.map((p) => (
              <DigitalPassCard
                key={String(p.id)}
                kind="ENTRY"
                passCode={String(p.pass_code)}
                passType={String(p.pass_type)}
                title={String(p.title)}
                holderName={String(p.holder_name)}
                location={String(p.location_name)}
                validFrom={String(p.valid_from)}
                validUntil={String(p.valid_until)}
                status={String(p.status)}
                qrPayload={String(p.qr_payload)}
              />
            ))}
          </div>
        </section>
      )}

      {/* Empty State */}
      {visibleStay.length === 0 && visibleEntry.length === 0 && !passesQ.isLoading && (
        <div className="mt-8 card-surface p-12 text-center">
          <QrCode className="mx-auto h-10 w-10 text-slate-300 dark:text-navy-700" />
          <h3 className="mt-3 font-display text-lg font-bold text-navy-900 dark:text-white">
            No passes in this view
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Book a hotel stay, tour package, or purchase an entry pass above to generate your QR ticket.
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <Link to="/hotels" className="btn-secondary !py-2">Browse Hotels</Link>
            <Link to="/tours" className="btn-primary !py-2">Explore Tours</Link>
          </div>
        </div>
      )}
    </div>
  );
}
