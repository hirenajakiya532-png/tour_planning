import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { QrCode, Plus } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { addDaysIso, generateIdempotencyKey } from '../lib/utils';
import { DigitalPassCard } from '../components/pass/DigitalPassCard';

export function PassesPage() {
  const { user, notify } = useAuth();
  const qc = useQueryClient();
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
      notify('New HMAC-signed digital pass generated!', 'success');
    },
    onError: (e) => notify(e instanceof ApiError ? e.message : 'Purchase failed', 'warning'),
  });

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="card-surface p-10">
          <QrCode className="mx-auto h-10 w-10 text-sky-500" />
          <h1 className="mt-4 font-display text-2xl font-extrabold">Sign in to view your Digital Passes</h1>
          <Link to="/login" className="btn-accent mt-6">Sign In</Link>
        </div>
      </div>
    );
  }

  const entryPasses = passesQ.data?.entryPasses || [];
  const stayPasses = passesQ.data?.stayPasses || [];

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div>
        <span className="text-xs font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">HMAC-SHA256 Signed QR Codes</span>
        <h1 className="mt-1 font-display text-3xl font-extrabold text-navy-900 dark:text-white">
          My Digital Passes
        </h1>
      </div>

      {/* Purchase New Pass */}
      <div className="mt-6 card-surface p-6">
        <h2 className="font-display font-bold text-navy-900 dark:text-white flex items-center gap-2">
          <Plus className="h-5 w-5 text-orange-500" /> Purchase Digital Entry Pass (Server-Priced via Wallet)
        </h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-5">
          <select value={passType} onChange={(e) => setPassType(e.target.value as typeof passType)} className="input-field text-xs">
            <option value="TOURIST_ENTRY">Tourist Entry (₹499/day)</option>
            <option value="ATTRACTION_ENTRY">Attraction Entry (₹350/day)</option>
            <option value="EVENT_ENTRY">Event Entry (₹799/day)</option>
          </select>
          <input value={title} onChange={(e) => setTitle(e.target.value)} className="input-field text-xs" placeholder="Pass title" />
          <input value={locationName} onChange={(e) => setLocationName(e.target.value)} className="input-field text-xs" placeholder="City / Venue" />
          <div className="grid grid-cols-2 gap-2">
            <input type="date" value={validFrom} onChange={(e) => setValidFrom(e.target.value)} className="input-field text-xs" />
            <input type="number" min={1} max={14} value={validDays} onChange={(e) => setValidDays(Number(e.target.value))} className="input-field text-xs" placeholder="Days" />
          </div>
          <button onClick={() => buyPass.mutate()} disabled={buyPass.isPending} className="btn-accent !text-xs">
            {buyPass.isPending ? 'Issuing...' : 'Issue QR Pass'}
          </button>
        </div>
      </div>

      {/* Stay Passes */}
      <h2 className="mt-10 font-display text-xl font-bold text-navy-900 dark:text-white">
        Hotel Stay Passes ({stayPasses.length})
      </h2>
      <div className="mt-4 grid gap-5 lg:grid-cols-2">
        {stayPasses.map((p) => (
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
        {stayPasses.length === 0 && (
          <p className="text-sm text-slate-500">No stay passes yet. Book a hotel room to generate one automatically.</p>
        )}
      </div>

      {/* Entry Passes */}
      <h2 className="mt-10 font-display text-xl font-bold text-navy-900 dark:text-white">
        Entry, Attraction & Tour Passes ({entryPasses.length})
      </h2>
      <div className="mt-4 grid gap-5 lg:grid-cols-2">
        {entryPasses.map((p) => (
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
        {entryPasses.length === 0 && (
          <p className="text-sm text-slate-500">No entry passes yet.</p>
        )}
      </div>
    </div>
  );
}
