import { useEffect, useRef, useState } from 'react';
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
  XCircle,
  ShieldAlert,
  Bus,
  Wallet,
  ScanLine,
  Camera,
  CameraOff,
  Ticket,
  Bell,
  Send,
  ImagePlus,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDate, formatInrFromPaise, statusBadgeClass } from '../lib/utils';
import { PartnerShell } from '../components/layout/PartnerShell';

type Tab = 'overview' | 'tours' | 'requests' | 'scanner' | 'notify';

interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
}

export function TourPortalPage() {
  const { user, notify } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>('overview');

  // Create Tour Form (Free-text destination name — no dropdown restriction!)
  const [title, setTitle] = useState('');
  const [destinationName, setDestinationName] = useState('');
  const [durationDays, setDurationDays] = useState(3);
  const [priceInr, setPriceInr] = useState('7500');
  const [maxGroupSize, setMaxGroupSize] = useState(15);
  const [transportInfo, setTransportInfo] = useState('AC Coach + Local Guide');
  const [summary, setSummary] = useState('');
  const [highlightsText, setHighlightsText] = useState('');
  const [inclusionsText, setInclusionsText] = useState('');
  const [imageUrl, setImageUrl] = useState('');

  // Notify Clients State (Tour Operator's own clients ONLY)
  const [notifyTourId, setNotifyTourId] = useState('');
  const [notifyClientId, setNotifyClientId] = useState('');
  const [notifyTitle, setNotifyTitle] = useState('');
  const [notifyMessage, setNotifyMessage] = useState('');

  // QR Scanner State
  const [qrInput, setQrInput] = useState('');
  const [scanResult, setScanResult] = useState<Record<string, unknown> | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);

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
      }),
    onSuccess: () => {
      setTitle('');
      setDestinationName('');
      setSummary('');
      setHighlightsText('');
      setInclusionsText('');
      setImageUrl('');
      qc.invalidateQueries({ queryKey: ['operator-portal'] });
      qc.invalidateQueries({ queryKey: ['tours'] });
      notify('Tour package published live!', 'success');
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

  const scanQr = useMutation({
    mutationFn: (action: 'VERIFY' | 'CHECK_IN') =>
      api.post<Record<string, unknown>>('/checkin/scan', {
        qrPayload: qrInput,
        action,
        notes: 'Verified by Tour Operator',
      }),
    onSuccess: (res) => {
      setScanResult(res);
      qc.invalidateQueries({ queryKey: ['operator-portal'] });
      qc.invalidateQueries({ queryKey: ['wallet'] });
      notify(String(res.message), res.valid ? 'success' : 'warning');
    },
    onError: (e) => notify(e instanceof ApiError ? e.message : 'QR verification failed', 'warning'),
  });

  const stopCamera = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const startCamera = async () => {
    setCameraError('');
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Camera not available on this device. Paste the QR code below.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 50);

      const BD = (window as unknown as { BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike })
        .BarcodeDetector;
      if (!BD) {
        setCameraError('Live auto-detect requires Chrome, Edge, or Android. Paste the scanned link below.');
        return;
      }
      const detector = new BD({ formats: ['qr_code'] });
      timerRef.current = window.setInterval(async () => {
        if (!videoRef.current || videoRef.current.readyState < 2) return;
        try {
          const codes = await detector.detect(videoRef.current);
          if (codes.length > 0 && codes[0].rawValue) {
            setQrInput(codes[0].rawValue);
            notify('Client QR scanned! Click Confirm & Credit Wallet.', 'success');
            stopCamera();
          }
        } catch {
          // ignore frame read errors
        }
      }, 500);
    } catch {
      setCameraError('Camera permission denied. Allow camera access or paste the QR token below.');
    }
  };

  useEffect(() => () => stopCamera(), []);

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
        if (k !== 'scanner') stopCamera();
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
                setTab('scanner');
                setTimeout(() => startCamera(), 120);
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
              <div className="sm:col-span-2 space-y-2">
                <label className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                  <ImagePlus className="h-4 w-4 text-sky-500" /> Tour Photo URL (optional)
                </label>
                <input value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} className="input-field text-sm" placeholder="https://example.com/tour-photo.jpg" />
                {imageUrl.trim() && (
                  <img
                    src={imageUrl.trim()}
                    alt="Tour preview"
                    className="h-36 w-full max-w-sm rounded-2xl object-cover border border-slate-200 dark:border-navy-700"
                    onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                  />
                )}
              </div>
            </div>
            <button disabled={createTour.isPending} className="btn-accent">
              {createTour.isPending ? 'Publishing...' : 'Publish Tour Package'}
            </button>
          </form>

          <div className="grid gap-4 sm:grid-cols-2">
            {tours.map((t) => (
              <div key={String(t.id)} className="card-surface overflow-hidden">
                <img src={String(t.image_url)} alt={String(t.title)} className="h-40 w-full object-cover" />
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
                      setScanResult(null);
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
        <div className="grid gap-6 xl:grid-cols-2">
          <div className="card-surface p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-navy-900 dark:text-white flex items-center gap-2">
                <Camera className="h-5 w-5 text-sky-500" /> Scan Client Tour QR
              </h2>
              {cameraActive ? (
                <button onClick={stopCamera} className="btn-secondary !py-1.5 !px-3 !text-xs text-rose-600">
                  <CameraOff className="h-4 w-4" /> Stop Camera
                </button>
              ) : (
                <button onClick={startCamera} className="btn-primary !py-1.5 !px-3 !text-xs">
                  <Camera className="h-4 w-4" /> Open Camera
                </button>
              )}
            </div>
            {cameraActive && (
              <div className="overflow-hidden rounded-2xl border-2 border-emerald-500 bg-black">
                <video ref={videoRef} playsInline muted className="w-full h-60 object-cover" />
              </div>
            )}
            {cameraError && (
              <div className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                {cameraError}
              </div>
            )}
            <textarea
              rows={3}
              value={qrInput}
              onChange={(e) => setQrInput(e.target.value)}
              placeholder="Scan with camera or paste TFY1.EP-... / Google Lens URL"
              className="input-field font-mono text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => scanQr.mutate('VERIFY')} disabled={!qrInput.trim() || scanQr.isPending} className="btn-secondary !text-xs">
                Verify Only
              </button>
              <button onClick={() => scanQr.mutate('CHECK_IN')} disabled={!qrInput.trim() || scanQr.isPending} className="btn-accent !text-xs">
                Confirm & Credit Wallet
              </button>
            </div>
          </div>

          <div className="card-surface p-6 flex flex-col justify-center">
            {scanResult ? (
              <div
                className={`rounded-2xl border p-6 ${
                  scanResult.valid
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-100'
                    : 'border-rose-300 bg-rose-50 text-rose-900 dark:bg-rose-950/60 dark:text-rose-100'
                }`}
              >
                <div className="flex items-center gap-2 font-display text-xl font-extrabold">
                  {scanResult.valid ? <CheckCircle2 className="h-7 w-7 text-emerald-600" /> : <XCircle className="h-7 w-7 text-rose-600" />}
                  {scanResult.valid ? 'Tour QR Confirmed!' : String(scanResult.result)}
                </div>
                <p className="mt-2 text-sm">{String(scanResult.message)}</p>
                {Number(scanResult.ownerPayoutPaise || 0) > 0 && (
                  <div className="mt-3 flex items-center gap-2 rounded-xl bg-white/80 p-3 text-sm font-bold text-emerald-700">
                    <Wallet className="h-5 w-5" /> +{formatInrFromPaise(scanResult.ownerPayoutPaise as number)} credited to your Tour Wallet!
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center text-slate-400 py-10">
                <ScanLine className="mx-auto h-12 w-12 mb-3 opacity-40 text-emerald-500" />
                <p className="font-semibold text-sm text-navy-900 dark:text-slate-200">Ready to Scan Client Tour Pass</p>
                <p className="mt-1 text-xs">Confirming a client’s QR pass instantly credits their booking payment to your Tour Wallet.</p>
              </div>
            )}
          </div>
        </div>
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
