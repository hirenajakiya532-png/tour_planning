import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  LayoutDashboard,
  Compass,
  Plus,
  Users,
  Calendar,
  Phone,
  Mail,
  CheckCircle2,
  ShieldAlert,
  Bus,
  ScanLine,
  Camera,
  Ticket,
  Bell,
  Send,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDate, formatInrFromPaise, statusBadgeClass } from '../lib/utils';
import { PartnerShell } from '../components/layout/PartnerShell';
import { QrScannerPanel } from '../components/pass/QrScannerPanel';
import { ImageInput } from '../components/ui/ImageInput';
import { SmartImage } from '../components/ui/SmartImage';

type Tab = 'overview' | 'tours' | 'requests' | 'scanner' | 'notify';

export function TourPortalPage() {
  const { user, notify } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>('overview');

  // Create Tour Form (Free-text destination name — no dropdown restriction!)
  const [title, setTitle] = useState('');
  const [destinationName, setDestinationName] = useState('');
  const [region, setRegion] = useState('');
  const [durationDays, setDurationDays] = useState(3);
  const [priceInr, setPriceInr] = useState('7500');
  const [maxGroupSize, setMaxGroupSize] = useState(15);
  const [transportInfo, setTransportInfo] = useState('AC Coach + Local Guide');
  const [summary, setSummary] = useState('');
  const [highlightsText, setHighlightsText] = useState('');
  const [inclusionsText, setInclusionsText] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [photoAttribution, setPhotoAttribution] = useState('');
  const [autoPickPhoto, setAutoPickPhoto] = useState(true);

  // Notify Clients State (Tour Operator's own clients ONLY)
  const [notifyTourId, setNotifyTourId] = useState('');
  const [notifyClientId, setNotifyClientId] = useState('');
  const [notifyTitle, setNotifyTitle] = useState('');
  const [notifyMessage, setNotifyMessage] = useState('');

  // QR Scanner State
  const [qrInput, setQrInput] = useState('');
  const [autoCam, setAutoCam] = useState(false);

  const canManage = Boolean(user && ['TOUR_OPERATOR', 'SUPER_ADMIN'].includes(user.role));

  const portalQ = useQuery({
    queryKey: ['operator-portal'],
    queryFn: () =>
      api.get<{
        tours: Array<Record<string, unknown>>;
        clientRequests: Array<Record<string, unknown>>;
        destinations: Array<{ slug: string; name: string; city: string }>;
        walletBalancePaise: number;
      }>('/tours/operator/my-tours'),
    enabled: canManage,
  });

  const createTour = useMutation({
    mutationFn: () =>
      api.post('/tours', {
        destinationName: destinationName.trim(),
        title,
        summary,
        durationDays,
        priceInr: Number(priceInr),
        maxGroupSize,
        transportInfo,
        highlights: highlightsText.split(',').map((s) => s.trim()).filter(Boolean),
        inclusions: inclusionsText.split(',').map((s) => s.trim()).filter(Boolean),
        imageUrl: imageUrl.trim() || undefined,
        region: region.trim(),
        autoPickPhoto,
        photoAttribution,
      }),
    onSuccess: () => {
      setTitle('');
      setDestinationName('');
      setRegion('');
      setSummary('');
      setHighlightsText('');
      setInclusionsText('');
      setImageUrl('');
      setPhotoAttribution('');
      qc.invalidateQueries({ queryKey: ['operator-portal'] });
      qc.invalidateQueries({ queryKey: ['tours'] });
      qc.invalidateQueries({ queryKey: ['home-tours'] });
      qc.invalidateQueries({ queryKey: ['destinations'] });
      qc.invalidateQueries({ queryKey: ['home-destinations'] });
      notify('Tour package published live! Clients can now see it on Tours & Home.', 'success');
    },
    onError: (e) => notify(e instanceof ApiError ? e.message : 'Failed to create tour', 'warning'),
  });

  const sendClientAlert = useMutation({
    mutationFn: () =>
      api.post<{ notifiedCount: number; tourTitle: string }>('/tours/operator/notify-clients', {
        tourPackageId: notifyTourId || String(tours[0]?.id || ''),
        title: notifyTitle.trim(),
        message: notifyMessage.trim(),
        clientUserId: notifyClientId || undefined,
      }),
    onSuccess: (res) => {
      setNotifyTitle('');
      setNotifyMessage('');
      notify(`Notification sent to ${res.notifiedCount} client(s) of ${res.tourTitle}!`, 'success');
    },
    onError: (e) => notify(e instanceof ApiError ? e.message : 'Failed to notify clients', 'warning'),
  });

  if (!user || !canManage) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="card-surface p-10">
          <ShieldAlert className="mx-auto h-10 w-10 text-emerald-500" />
          <h1 className="mt-4 font-display text-2xl font-extrabold">Tour Operator Portal</h1>
          <p className="mt-2 text-sm text-slate-500">
            Sign in with a <strong>Tour Operator</strong> account to manage tour details, client requests, QR scans, and wallet payouts.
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
  const walletBalancePaise = portalQ.data?.walletBalancePaise ?? 0;
  const activeQrCount = requests.filter((r) => r.pass_status === 'ACTIVE').length;
  const completedCount = requests.filter((r) => r.pass_status === 'USED').length;

  return (
    <PartnerShell
      badgeText="Tour Operator Partner"
      title="Tour Operator Dashboard"
      subtitle="Publish tour packages and pricing, review client booking requests, scan QR passes, and withdraw earnings."
      gradientClass="from-navy-950 via-sky-900 to-emerald-700"
      walletLabel="Tour Wallet"
      walletBalancePaise={walletBalancePaise}
      activeTab={tab}
      onSelectTab={(k) => {
        setAutoCam(false);
        setTab(k as Tab);
      }}
      kpis={[
        { label: 'Published Tours', value: tours.length, icon: Compass, accentClass: 'bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300' },
        { label: 'Client Requests', value: requests.length, icon: Users, accentClass: 'bg-orange-50 text-orange-600 dark:bg-orange-500/15 dark:text-orange-300' },
        { label: 'Active QR Passes', value: activeQrCount, icon: Ticket, accentClass: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300' },
        { label: 'Verified Tours', value: completedCount, icon: CheckCircle2, accentClass: 'bg-navy-50 text-navy-700 dark:bg-navy-800 dark:text-sky-200' },
      ]}
      tabs={[
        { key: 'overview', label: 'Overview', icon: LayoutDashboard },
        { key: 'tours', label: 'My Tours & Pricing', icon: Compass, badge: tours.length },
        { key: 'requests', label: 'Client Requests', icon: Users, badge: requests.length },
        { key: 'scanner', label: 'Scan Client QR', icon: ScanLine },
        { key: 'notify', label: 'Notify Clients', icon: Bell },
      ]}
    >
      {/* OVERVIEW TAB */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <button
              onClick={() => {
                setQrInput('');
                setAutoCam(true);
                setTab('scanner');
              }}
              className="card-surface p-5 text-left flex items-center gap-4 hover:border-emerald-400 group"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500 text-white shrink-0 group-hover:scale-105 transition-transform">
                <Camera className="h-6 w-6" />
              </span>
              <div>
                <div className="font-display font-bold text-navy-900 dark:text-white">Scan Client Tour QR</div>
                <div className="text-xs text-slate-500">Confirm pickup & credit Tour Wallet</div>
              </div>
            </button>

            <button onClick={() => setTab('tours')} className="card-surface p-5 text-left flex items-center gap-4 hover:border-sky-400">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500 text-white shrink-0">
                <Plus className="h-6 w-6" />
              </span>
              <div>
                <div className="font-display font-bold text-navy-900 dark:text-white">Add Tour Package & Price</div>
                <div className="text-xs text-slate-500">Type any location, add photo & inclusions</div>
              </div>
            </button>

            <button onClick={() => setTab('notify')} className="card-surface p-5 text-left flex items-center gap-4 hover:border-orange-400">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-500 text-white shrink-0">
                <Bell className="h-6 w-6" />
              </span>
              <div>
                <div className="font-display font-bold text-navy-900 dark:text-white">Notify My Clients</div>
                <div className="text-xs text-slate-500">Send pickup alerts & tour updates</div>
              </div>
            </button>
          </div>

          <div className="card-surface p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-bold text-navy-900 dark:text-white">Recent Client Requests</h2>
              <button onClick={() => setTab('requests')} className="text-xs font-bold text-sky-600 hover:underline">
                View All →
              </button>
            </div>
            <div className="space-y-2.5">
              {requests.slice(0, 4).map((r) => (
                <div key={String(r.id)} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs dark:border-navy-800 dark:bg-navy-950/60">
                  <div>
                    <div className="font-semibold text-navy-900 dark:text-white">{String(r.client_name)} · {String(r.tour_title)}</div>
                    <div className="text-slate-500 mt-0.5">{formatDate(String(r.travel_date))} · {String(r.travelers)} traveler(s)</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-emerald-600">{formatInrFromPaise(r.total_paise as number)}</span>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(String(r.pass_status || r.status))}`}>
                      {String(r.pass_status || r.status)}
                    </span>
                  </div>
                </div>
              ))}
              {requests.length === 0 && (
                <p className="py-4 text-center text-sm text-slate-400">No client tour requests yet.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MY TOURS & ADD TOUR TAB */}
      {tab === 'tours' && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createTour.mutate();
            }}
            className="card-surface p-6 space-y-3"
          >
            <h2 className="font-display text-lg font-bold text-navy-900 dark:text-white flex items-center gap-2">
              <Plus className="h-5 w-5 text-orange-500" /> Add Tour Details & Price
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <input required value={title} onChange={(e) => setTitle(e.target.value)} className="input-field text-sm" placeholder="Tour package title" />
              <input required value={destinationName} onChange={(e) => setDestinationName(e.target.value)} className="input-field text-sm" placeholder="Type any destination / city name (e.g. Dwarka, Goa, Manali)" />
              <input type="number" min={1} max={30} value={durationDays} onChange={(e) => setDurationDays(Number(e.target.value))} className="input-field text-sm" placeholder="Duration (days)" />
              <input type="number" min={100} value={priceInr} onChange={(e) => setPriceInr(e.target.value)} className="input-field text-sm" placeholder="Price ₹ / person" />
              <input type="number" min={1} max={100} value={maxGroupSize} onChange={(e) => setMaxGroupSize(Number(e.target.value))} className="input-field text-sm" placeholder="Max group size" />
              <input required value={transportInfo} onChange={(e) => setTransportInfo(e.target.value)} className="input-field text-sm" placeholder="Transport (e.g. AC Coach + Guide)" />
              <textarea required rows={2} value={summary} onChange={(e) => setSummary(e.target.value)} className="input-field text-sm sm:col-span-2" placeholder="Full tour itinerary / summary" />
              <input value={highlightsText} onChange={(e) => setHighlightsText(e.target.value)} className="input-field text-sm" placeholder="Highlights (comma-separated)" />
              <input value={inclusionsText} onChange={(e) => setInclusionsText(e.target.value)} className="input-field text-sm" placeholder="Inclusions (comma-separated)" />
              <input value={region} onChange={(e) => setRegion(e.target.value)} className="input-field text-sm sm:col-span-2" placeholder="District / State / Region (optional, e.g. Gujarat, Rajasthan — improves AI photo match)" />
              <div className="sm:col-span-2">
                <ImageInput
                  label="Tour Photo URL (optional)"
                  value={imageUrl}
                  onChange={setImageUrl}
                  recommendContext={{
                    title,
                    location: destinationName,
                    region,
                    description: summary,
                    kind: 'tour',
                  }}
                  autoPick={autoPickPhoto}
                  onAutoPickChange={setAutoPickPhoto}
                  onAttributionChange={setPhotoAttribution}
                />
              </div>
            </div>
            <button disabled={createTour.isPending} className="btn-accent">
              {createTour.isPending ? 'Publishing...' : 'Publish Tour Package'}
            </button>
          </form>

          <div className="grid gap-4 sm:grid-cols-2">
            {tours.map((t) => (
              <div key={String(t.id)} className="card-surface overflow-hidden">
                <SmartImage
                  src={String(t.image_url || '')}
                  alt={String(t.title)}
                  location={String(t.destination_name || t.city || t.title)}
                  category="tour"
                  className="h-40 w-full object-cover"
                />
                <div className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display font-bold text-navy-900 dark:text-white">{String(t.title)}</h3>
                    <span className="font-display font-extrabold text-orange-600 shrink-0">
                      {formatInrFromPaise(t.price_paise as number)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 line-clamp-2">{String(t.summary)}</p>
                  <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-500">
                    <span className="flex items-center gap-1"><Calendar className="h-3.5 w-3.5 text-sky-500" /> {String(t.duration_days)} Days</span>
                    <span className="flex items-center gap-1"><Bus className="h-3.5 w-3.5 text-orange-500" /> {String(t.transport_info)}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* CLIENT REQUESTS TAB */}
      {tab === 'requests' && (
        <div className="card-surface p-6">
          <h2 className="font-display text-lg font-bold text-navy-900 dark:text-white mb-4">
            Client Requests & Tour Bookings ({requests.length})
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
                    <span className="font-bold text-emerald-600">Payout: {formatInrFromPaise(r.total_paise as number)}</span>
                  </div>
                  <div className="font-display text-base font-bold text-navy-900 dark:text-white">{String(r.tour_title)}</div>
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
                    Date: <strong>{formatDate(String(r.travel_date))}</strong> · Travelers: <strong>{String(r.travelers)}</strong>
                  </div>
                </div>
                {Boolean(r.qr_payload) && r.pass_status === 'ACTIVE' && (
                  <button
                    onClick={() => {
                      setQrInput(String(r.qr_payload));
                      setAutoCam(false);
                      setTab('scanner');
                    }}
                    className="btn-accent !py-2 !px-4 !text-xs"
                  >
                    <ScanLine className="h-4 w-4" /> Scan QR & Get Paid
                  </button>
                )}
              </div>
            ))}
            {requests.length === 0 && (
              <p className="py-10 text-center text-sm text-slate-400">No client tour requests yet.</p>
            )}
          </div>
        </div>
      )}

      {/* SCAN CLIENT QR TAB */}
      {tab === 'scanner' && (
        <QrScannerPanel
          allowCheckOut={false}
          defaultMode="CHECK_IN"
          initialPayload={qrInput}
          autoStartCamera={autoCam}
          walletLabel="Tour Wallet"
          onSuccess={() => {
            qc.invalidateQueries({ queryKey: ['operator-portal'] });
            qc.invalidateQueries({ queryKey: ['wallet'] });
          }}
        />
      )}
      {/* NOTIFY CLIENTS TAB */}
      {tab === 'notify' && (
        <div className="card-surface p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Bell className="h-5 w-5 text-orange-500" />
            <h2 className="font-display text-xl font-bold text-navy-900 dark:text-white">
              Send Notification to Your Tour Clients Only
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Messages are sent exclusively to clients who booked your selected tour (saved in-app + Firebase push).
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-semibold text-slate-500">Select Tour Package</label>
              <select
                value={notifyTourId || String(tours[0]?.id || '')}
                onChange={(e) => {
                  setNotifyTourId(e.target.value);
                  setNotifyClientId('');
                }}
                className="input-field mt-1 text-xs"
              >
                {tours.map((t) => (
                  <option key={String(t.id)} value={String(t.id)}>{String(t.title)}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-500">Recipient</label>
              <select value={notifyClientId} onChange={(e) => setNotifyClientId(e.target.value)} className="input-field mt-1 text-xs">
                <option value="">All Clients of This Tour</option>
                {Array.from(
                  new Map(
                    requests
                      .filter((r) => String(r.tour_package_id) === (notifyTourId || String(tours[0]?.id || '')))
                      .map((r) => [String(r.user_id), String(r.client_name)])
                  ).entries()
                ).map(([uid, cname]) => <option key={uid} value={uid}>{cname}</option>)}
              </select>
            </div>
          </div>
          <input value={notifyTitle} onChange={(e) => setNotifyTitle(e.target.value)} placeholder="Notification title (e.g. Pickup time updated to 7:00 AM)" className="input-field text-sm" />
          <textarea rows={3} value={notifyMessage} onChange={(e) => setNotifyMessage(e.target.value)} placeholder="Write your message for your tour clients..." className="input-field text-sm" />
          <button
            onClick={() => sendClientAlert.mutate()}
            disabled={sendClientAlert.isPending || !notifyTitle.trim() || !notifyMessage.trim() || tours.length === 0}
            className="btn-accent"
          >
            <Send className="h-4 w-4" />
            {sendClientAlert.isPending ? 'Sending...' : 'Send Notification'}
          </button>
        </div>
      )}
    </PartnerShell>
  );
}
