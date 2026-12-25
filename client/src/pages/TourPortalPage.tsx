import { useEffect, useRef, useState } from 'react';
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
  XCircle,
  ShieldAlert,
  Bus,
  Wallet,
  ScanLine,
  Camera,
  CameraOff,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDate, formatInrFromPaise, statusBadgeClass } from '../lib/utils';

type Tab = 'tours' | 'requests' | 'scanner';

interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
}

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
      notify('Tour package published live!', 'success');
    },
    onError: (e) => notify(e instanceof ApiError ? e.message : 'Failed to create tour', 'warning'),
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
        setCameraError('Live auto-detect requires Chrome/Edge/Android. Paste the QR link below.');
        return;
      }
      const detector = new BD({ formats: ['qr_code'] });
      timerRef.current = window.setInterval(async () => {
        if (!videoRef.current || videoRef.current.readyState < 2) return;
        try {
          const codes = await detector.detect(videoRef.current);
          if (codes.length > 0 && codes[0].rawValue) {
            setQrInput(codes[0].rawValue);
            notify('Client QR scanned! Click Confirm & Get Paid.', 'success');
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
  const destinations = portalQ.data?.destinations || [];
  const walletBalancePaise = portalQ.data?.walletBalancePaise ?? 0;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Header + Live Tour Wallet */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-600">Tour Operator Console</span>
          <h1 className="mt-1 font-display text-3xl font-extrabold text-navy-900 dark:text-white flex items-center gap-2">
            <Compass className="h-8 w-8 text-sky-500" /> My Tour Portal
          </h1>
          <p className="text-sm text-slate-500">Manage tour details & pricing, client requests, QR check-ins, and wallet payouts.</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/wallet"
            className="flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs hover:border-emerald-400 dark:border-emerald-800/60 dark:bg-emerald-950/40"
          >
            <Wallet className="h-4 w-4 text-emerald-600" />
            <div>
              <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">Tour Wallet</div>
              <div className="font-display text-base font-extrabold text-navy-900 dark:text-white">
                {formatInrFromPaise(walletBalancePaise)}
              </div>
            </div>
          </Link>
          <button
            onClick={() => {
              stopCamera();
              setTab('tours');
            }}
            className={tab === 'tours' ? 'btn-primary !py-2' : 'btn-secondary !py-2'}
          >
            <Compass className="h-4 w-4" /> My Tours ({tours.length})
          </button>
          <button
            onClick={() => {
              stopCamera();
              setTab('requests');
            }}
            className={tab === 'requests' ? 'btn-primary !py-2' : 'btn-secondary !py-2'}
          >
            <Users className="h-4 w-4" /> Client Requests ({requests.length})
          </button>
          <button onClick={() => setTab('scanner')} className={tab === 'scanner' ? 'btn-accent !py-2' : 'btn-secondary !py-2'}>
            <ScanLine className="h-4 w-4" /> Scan QR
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
              <Plus className="h-5 w-5 text-orange-500" /> Add Tour Details & Price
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
                No tours yet. Add your first tour package on the left!
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'requests' && (
        <div className="mt-8 card-surface p-6">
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
              <p className="py-10 text-center text-sm text-slate-400">
                No client tour requests yet. Once clients book your tours, their details and QR pass will appear here.
              </p>
            )}
          </div>
        </div>
      )}

      {tab === 'scanner' && (
        <div className="mt-8 grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-6 card-surface p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-navy-900 dark:text-white flex items-center gap-2">
                <Camera className="h-5 w-5 text-sky-500" /> Scan Client Tour QR
              </h2>
              {cameraActive ? (
                <button onClick={stopCamera} className="btn-secondary !py-1.5 !px-3 !text-xs text-rose-600">
                  <CameraOff className="h-3.5 w-3.5" /> Stop Camera
                </button>
              ) : (
                <button onClick={startCamera} className="btn-primary !py-1.5 !px-3 !text-xs">
                  <Camera className="h-3.5 w-3.5" /> Open Camera
                </button>
              )}
            </div>
            {cameraActive && (
              <div className="overflow-hidden rounded-2xl border-2 border-emerald-500 bg-black">
                <video ref={videoRef} playsInline muted className="w-full h-64 object-cover" />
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
              placeholder="Paste TFY1.EP-... token or scanned Google Lens URL"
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

          <div className="lg:col-span-6 card-surface p-6 flex flex-col justify-center">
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
                <Wallet className="mx-auto h-12 w-12 mb-3 opacity-40 text-emerald-500" />
                <p className="font-semibold text-sm text-navy-900 dark:text-slate-200">
                  Instant Payout to Your Tour Wallet
                </p>
                <p className="mt-1 text-xs">
                  Scan a client’s tour QR pass and click <strong>Confirm & Credit Wallet</strong> to receive their booking payment.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
