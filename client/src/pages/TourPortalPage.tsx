import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Compass,
  Plus,
  Users,
  Calendar,
  Phone,
  Mail,
  CheckCircle2,
  ShieldAlert,
  Bus,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDate, formatInrFromPaise, statusBadgeClass } from '../lib/utils';

type Tab = 'tours' | 'requests';

export function TourPortalPage() {
  const { user, notify } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>('tours');

  // Create Tour Form
  const [title, setTitle] = useState('');
  const [destinationSlug, setDestinationSlug] = useState('goa');
  const [durationDays, setDurationDays] = useState(3);
  const [priceInr, setPriceInr] = useState('7500');
  const [maxGroupSize, setMaxGroupSize] = useState(15);
  const [transportInfo, setTransportInfo] = useState('AC Coach + Local Guide');
  const [summary, setSummary] = useState('');
  const [highlightsText, setHighlightsText] = useState('');
  const [inclusionsText, setInclusionsText] = useState('');
  const [imageUrl, setImageUrl] = useState('');

  const canManage = Boolean(user && ['TOUR_OPERATOR', 'SUPER_ADMIN'].includes(user.role));

  const portalQ = useQuery({
    queryKey: ['operator-portal'],
    queryFn: () =>
      api.get<{
        tours: Array<Record<string, unknown>>;
        clientRequests: Array<Record<string, unknown>>;
        destinations: Array<{ slug: string; name: string; city: string }>;
      }>('/tours/operator/my-tours'),
    enabled: canManage,
  });

  const createTour = useMutation({
    mutationFn: () =>
      api.post('/tours', {
        destinationSlug,
        title,
        summary,
        durationDays,
        priceInr: Number(priceInr),
        maxGroupSize,
        transportInfo,
        highlights: highlightsText.split(',').map((s) => s.trim()).filter(Boolean),
        inclusions: inclusionsText.split(',').map((s) => s.trim()).filter(Boolean),
        imageUrl: imageUrl.trim() || undefined,
      }),
    onSuccess: () => {
      setTitle('');
      setSummary('');
      setHighlightsText('');
      setInclusionsText('');
      setImageUrl('');
      qc.invalidateQueries({ queryKey: ['operator-portal'] });
      qc.invalidateQueries({ queryKey: ['tours'] });
      notify('Tour package published live for clients!', 'success');
    },
    onError: (e) => notify(e instanceof ApiError ? e.message : 'Failed to create tour', 'warning'),
  });

  const confirmGuestQr = useMutation({
    mutationFn: (qrPayload: string) =>
      api.post<{ valid: boolean; message: string }>('/checkin/scan', {
        qrPayload,
        action: 'CHECK_IN',
        notes: 'Confirmed by Tour Operator',
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['operator-portal'] });
      notify(res.message, res.valid ? 'success' : 'warning');
    },
    onError: (e) => notify(e instanceof ApiError ? e.message : 'Verification failed', 'warning'),
  });

  if (!user || !canManage) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="card-surface p-10">
          <ShieldAlert className="mx-auto h-10 w-10 text-emerald-500" />
          <h1 className="mt-4 font-display text-2xl font-extrabold">Tour Operator Portal</h1>
          <p className="mt-2 text-sm text-slate-500">
            Create a <strong>Tour Operator</strong> account or sign in to publish tour packages and view client booking requests.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link to="/register" className="btn-accent">Register Tour Account</Link>
            <Link to="/login" className="btn-secondary">Sign In</Link>
          </div>
        </div>
      </div>
    );
  }

  const tours = portalQ.data?.tours || [];
  const requests = portalQ.data?.clientRequests || [];
  const destinations = portalQ.data?.destinations || [];

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-600">Tour Operator Console</span>
          <h1 className="mt-1 font-display text-3xl font-extrabold text-navy-900 dark:text-white flex items-center gap-2">
            <Compass className="h-8 w-8 text-sky-500" /> Tour Portal & Client Requests
          </h1>
          <p className="text-sm text-slate-500">Add your tour packages and manage client booking requisitions.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setTab('tours')} className={tab === 'tours' ? 'btn-primary !py-2' : 'btn-secondary !py-2'}>
            <Compass className="h-4 w-4" /> My Tours ({tours.length})
          </button>
          <button onClick={() => setTab('requests')} className={tab === 'requests' ? 'btn-accent !py-2' : 'btn-secondary !py-2'}>
            <Users className="h-4 w-4" /> Client Requests ({requests.length})
          </button>
        </div>
      </div>

      {tab === 'tours' && (
        <div className="mt-8 grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createTour.mutate();
            }}
            className="lg:col-span-5 card-surface p-6 space-y-3 h-fit"
          >
            <h2 className="font-display text-lg font-bold text-navy-900 dark:text-white flex items-center gap-2">
              <Plus className="h-5 w-5 text-orange-500" /> Add Tour Information
            </h2>
            <input required value={title} onChange={(e) => setTitle(e.target.value)} className="input-field text-sm" placeholder="Tour package title" />
            <div className="grid grid-cols-2 gap-2">
              <select value={destinationSlug} onChange={(e) => setDestinationSlug(e.target.value)} className="input-field text-xs">
                {destinations.map((d) => (
                  <option key={d.slug} value={d.slug}>{d.name}</option>
                ))}
              </select>
              <input type="number" min={1} max={30} value={durationDays} onChange={(e) => setDurationDays(Number(e.target.value))} className="input-field text-xs" placeholder="Days" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input type="number" min={100} value={priceInr} onChange={(e) => setPriceInr(e.target.value)} className="input-field text-xs" placeholder="Price ₹ / person" />
              <input type="number" min={1} max={100} value={maxGroupSize} onChange={(e) => setMaxGroupSize(Number(e.target.value))} className="input-field text-xs" placeholder="Max group" />
            </div>
            <input required value={transportInfo} onChange={(e) => setTransportInfo(e.target.value)} className="input-field text-xs" placeholder="Transport (e.g. AC Coach + Guide)" />
            <textarea required rows={2} value={summary} onChange={(e) => setSummary(e.target.value)} className="input-field text-xs" placeholder="Full tour itinerary / summary" />
            <input value={highlightsText} onChange={(e) => setHighlightsText(e.target.value)} className="input-field text-xs" placeholder="Highlights (comma-separated)" />
            <input value={inclusionsText} onChange={(e) => setInclusionsText(e.target.value)} className="input-field text-xs" placeholder="Inclusions (comma-separated)" />
            <input value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} className="input-field text-xs" placeholder="Photo URL (optional)" />
            <button disabled={createTour.isPending} className="btn-accent w-full">
              {createTour.isPending ? 'Publishing...' : 'Publish Tour Package'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-4">
            {tours.map((t) => (
              <div key={String(t.id)} className="card-surface p-4 flex flex-col sm:flex-row gap-4">
                <img src={String(t.image_url)} alt={String(t.title)} className="h-28 w-full sm:w-36 rounded-xl object-cover shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display font-bold text-navy-900 dark:text-white">{String(t.title)}</h3>
                    <span className="font-display font-extrabold text-orange-600 shrink-0">
                      {formatInrFromPaise(t.price_paise as number)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 line-clamp-2">{String(t.summary)}</p>
                  <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-500">
                    <span className="flex items-center gap-1"><Calendar className="h-3.5 w-3.5 text-sky-500" /> {String(t.duration_days)} Days</span>
                    <span className="flex items-center gap-1"><Bus className="h-3.5 w-3.5 text-orange-500" /> {String(t.transport_info)}</span>
                    <span className="flex items-center gap-1"><Users className="h-3.5 w-3.5 text-emerald-500" /> Max {String(t.max_group_size)}</span>
                  </div>
                </div>
              </div>
            ))}
            {tours.length === 0 && (
              <div className="card-surface p-10 text-center text-sm text-slate-400">
                No tour packages yet. Publish your first tour on the left!
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'requests' && (
        <div className="mt-8 card-surface p-6">
          <h2 className="font-display text-lg font-bold text-navy-900 dark:text-white mb-4">
            Client Tour Requests & Confirmed Bookings ({requests.length})
          </h2>
          <div className="space-y-3">
            {requests.map((r) => (
              <div key={String(r.id)} className="rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-4 dark:border-navy-700">
                <div className="space-y-1 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-sky-600">{String(r.booking_code)}</span>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(String(r.status))}`}>
                      {String(r.status)}
                    </span>
                    {Boolean(r.pass_status) && (
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(String(r.pass_status))}`}>
                        QR: {String(r.pass_status)}
                      </span>
                    )}
                  </div>
                  <div className="font-display text-base font-bold text-navy-900 dark:text-white">
                    {String(r.tour_title)}
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 flex flex-wrap gap-3">
                    <span><strong>Client:</strong> {String(r.client_name)}</span>
                    <span className="flex items-center gap-1"><Mail className="h-3.5 w-3.5 text-sky-500" /> {String(r.client_email)}</span>
                    {Boolean(r.client_phone) && (
                      <a href={`tel:${String(r.client_phone)}`} className="flex items-center gap-1 font-mono text-emerald-600 hover:underline">
                        <Phone className="h-3.5 w-3.5" /> {String(r.client_phone)}
                      </a>
                    )}
                  </div>
                  <div className="text-slate-500">
                    Travel Date: <strong>{formatDate(String(r.travel_date))}</strong> · Travelers: <strong>{String(r.travelers)}</strong> · Total: <strong>{formatInrFromPaise(r.total_paise as number)}</strong>
                  </div>
                </div>
                <div>
                  {Boolean(r.qr_payload) && r.pass_status === 'ACTIVE' && (
                    <button
                      onClick={() => confirmGuestQr.mutate(String(r.qr_payload))}
                      disabled={confirmGuestQr.isPending}
                      className="btn-primary !py-2 !px-4 !text-xs"
                    >
                      <CheckCircle2 className="h-4 w-4" /> Confirm Client QR
                    </button>
                  )}
                </div>
              </div>
            ))}
            {requests.length === 0 && (
              <p className="py-10 text-center text-sm text-slate-400">
                No client tour requests yet. Once travelers book your tours, their name, phone, email, date, and QR pass will appear here.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
