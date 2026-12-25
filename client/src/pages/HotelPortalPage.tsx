import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  Plus,
  ScanLine,
  Camera,
  CameraOff,
  CheckCircle2,
  XCircle,
  ShieldAlert,
  BedDouble,
  Calendar,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDate, formatInrFromPaise, statusBadgeClass } from '../lib/utils';

type Tab = 'properties' | 'scanner';

interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
}

export function HotelPortalPage() {
  const { user, notify } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>('properties');

  // Create Hotel/Hostel Form State
  const [name, setName] = useState('');
  const [destinationSlug, setDestinationSlug] = useState('goa');
  const [city, setCity] = useState('Panaji');
  const [address, setAddress] = useState('');
  const [description, setDescription] = useState('');
  const [starRating, setStarRating] = useState(4);
  const [checkInTime, setCheckInTime] = useState('14:00');
  const [checkOutTime, setCheckOutTime] = useState('11:00');
  const [roomType, setRoomType] = useState('Deluxe Room');
  const [pricePerNightInr, setPricePerNightInr] = useState('2500');
  const [maxGuests, setMaxGuests] = useState(2);
  const [totalInventory, setTotalInventory] = useState(8);
  const [photoUrl, setPhotoUrl] = useState('');

  // QR Scanner State
  const [qrInput, setQrInput] = useState('');
  const [notes, setNotes] = useState('');
  const [scanResult, setScanResult] = useState<Record<string, unknown> | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);

  const canManage = Boolean(user && ['HOTEL_ADMIN', 'SUPER_ADMIN'].includes(user.role));

  const portalQ = useQuery({
    queryKey: ['partner-hotels'],
    queryFn: () =>
      api.get<{
        hotels: Array<Record<string, unknown> & { rooms: Array<Record<string, unknown>> }>;
        bookings: Array<Record<string, unknown>>;
        destinations: Array<{ slug: string; name: string; city: string }>;
      }>('/hotels/partner/my-hotels'),
    enabled: canManage,
  });

  const createHotel = useMutation({
    mutationFn: () =>
      api.post('/hotels/partner/create', {
        destinationSlug,
        name,
        city,
        address,
        description,
        starRating,
        checkInTime,
        checkOutTime,
        photoUrl: photoUrl.trim() || undefined,
        roomType,
        pricePerNightInr: Number(pricePerNightInr),
        maxGuests,
        totalInventory,
      }),
    onSuccess: () => {
      setName('');
      setAddress('');
      setDescription('');
      setPhotoUrl('');
      qc.invalidateQueries({ queryKey: ['partner-hotels'] });
      notify('Hotel / Hostel profile published live!', 'success');
    },
    onError: (e) => notify(e instanceof ApiError ? e.message : 'Could not create hotel profile', 'warning'),
  });

  const scanQr = useMutation({
    mutationFn: (action: 'VERIFY' | 'CHECK_IN' | 'CHECK_OUT') =>
      api.post<Record<string, unknown>>('/checkin/scan', {
        qrPayload: qrInput,
        action,
        notes: notes || undefined,
      }),
    onSuccess: (res) => {
      setScanResult(res);
      qc.invalidateQueries({ queryKey: ['partner-hotels'] });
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
        setCameraError('Camera not available on this device. Paste the QR code token below.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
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
        setCameraError('Live QR auto-detect requires Chrome/Edge/Android. You can paste the scanned link below.');
        return;
      }
      const detector = new BD({ formats: ['qr_code'] });
      timerRef.current = window.setInterval(async () => {
        if (!videoRef.current || videoRef.current.readyState < 2) return;
        try {
          const codes = await detector.detect(videoRef.current);
          if (codes.length > 0 && codes[0].rawValue) {
            setQrInput(codes[0].rawValue);
            notify('QR code scanned! Review and click Confirm Check-In.', 'success');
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

  useEffect(() => {
    return () => stopCamera();
  }, []);

  if (!user || !canManage) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="card-surface p-10">
          <ShieldAlert className="mx-auto h-10 w-10 text-amber-500" />
          <h1 className="mt-4 font-display text-2xl font-extrabold">Hotel / Hostel Partner Portal</h1>
          <p className="mt-2 text-sm text-slate-500">
            Create a <strong>Hotel / Hostel Owner</strong> account or sign in to add your property profile and confirm guest QR passes.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link to="/register" className="btn-accent">Register Hotel</Link>
            <Link to="/login" className="btn-secondary">Sign In</Link>
          </div>
        </div>
      </div>
    );
  }

  const hotels = portalQ.data?.hotels || [];
  const bookings = portalQ.data?.bookings || [];
  const destinations = portalQ.data?.destinations || [];

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-orange-500">Partner Console</span>
          <h1 className="mt-1 font-display text-3xl font-extrabold text-navy-900 dark:text-white flex items-center gap-2">
            <Building2 className="h-8 w-8 text-sky-500" /> Hotel & Hostel Portal
          </h1>
          <p className="text-sm text-slate-500">Manage your property profile and confirm guest QR codes on arrival.</p>
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => {
              stopCamera();
              setTab('properties');
            }}
            className={tab === 'properties' ? 'btn-primary !py-2' : 'btn-secondary !py-2'}
          >
            <Building2 className="h-4 w-4" /> My Properties & Bookings
          </button>
          <button
            onClick={() => setTab('scanner')}
            className={tab === 'scanner' ? 'btn-accent !py-2' : 'btn-secondary !py-2'}
          >
            <ScanLine className="h-4 w-4" /> Scan & Confirm QR
          </button>
        </div>
      </div>

      {tab === 'properties' && (
        <div className="mt-8 grid gap-6 lg:grid-cols-12">
          {/* Add Hotel / Hostel Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createHotel.mutate();
            }}
            className="lg:col-span-5 card-surface p-6 space-y-3 h-fit"
          >
            <h2 className="font-display text-lg font-bold text-navy-900 dark:text-white flex items-center gap-2">
              <Plus className="h-5 w-5 text-orange-500" /> Add Hotel / Hostel Profile
            </h2>
            <div>
              <label className="text-[11px] font-semibold text-slate-500">Hotel / Hostel Name</label>
              <input required value={name} onChange={(e) => setName(e.target.value)} className="input-field mt-1" placeholder="e.g. Backpacker Nest Hostel" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-semibold text-slate-500">Destination</label>
                <select
                  value={destinationSlug}
                  onChange={(e) => {
                    const slug = e.target.value;
                    setDestinationSlug(slug);
                    const found = destinations.find((d) => d.slug === slug);
                    if (found) setCity(found.city);
                  }}
                  className="input-field mt-1 text-xs"
                >
                  {destinations.map((d) => (
                    <option key={d.slug} value={d.slug}>{d.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-500">City</label>
                <input required value={city} onChange={(e) => setCity(e.target.value)} className="input-field mt-1 text-xs" />
              </div>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-500">Full Address</label>
              <input required value={address} onChange={(e) => setAddress(e.target.value)} className="input-field mt-1 text-xs" placeholder="Street, landmark, city" />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-500">Description</label>
              <textarea required rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="input-field mt-1 text-xs" placeholder="Describe rooms, vibe, and nearby sights..." />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[11px] font-semibold text-slate-500">Stars</label>
                <input type="number" min={1} max={5} value={starRating} onChange={(e) => setStarRating(Number(e.target.value))} className="input-field mt-1 text-xs" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-500">Check-in</label>
                <input type="time" value={checkInTime} onChange={(e) => setCheckInTime(e.target.value)} className="input-field mt-1 text-xs" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-500">Check-out</label>
                <input type="time" value={checkOutTime} onChange={(e) => setCheckOutTime(e.target.value)} className="input-field mt-1 text-xs" />
              </div>
            </div>
            <div className="border-t border-slate-100 dark:border-navy-800 pt-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-sky-600 mb-2">Initial Room / Dorm Type</div>
              <div className="grid grid-cols-2 gap-2">
                <input required value={roomType} onChange={(e) => setRoomType(e.target.value)} className="input-field text-xs" placeholder="e.g. Private Room / 6-Bed Dorm" />
                <input required type="number" min={200} value={pricePerNightInr} onChange={(e) => setPricePerNightInr(e.target.value)} className="input-field text-xs" placeholder="Price ₹/night" />
                <input required type="number" min={1} max={12} value={maxGuests} onChange={(e) => setMaxGuests(Number(e.target.value))} className="input-field text-xs" placeholder="Max guests" />
                <input required type="number" min={1} max={100} value={totalInventory} onChange={(e) => setTotalInventory(Number(e.target.value))} className="input-field text-xs" placeholder="Total rooms" />
              </div>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-500">Photo URL (optional)</label>
              <input value={photoUrl} onChange={(e) => setPhotoUrl(e.target.value)} className="input-field mt-1 text-xs" placeholder="https://..." />
            </div>
            <button disabled={createHotel.isPending} className="btn-accent w-full">
              {createHotel.isPending ? 'Publishing...' : 'Publish Hotel / Hostel Profile'}
            </button>
          </form>

          {/* Listed Properties + Guest Bookings */}
          <div className="lg:col-span-7 space-y-6">
            <div className="card-surface p-6">
              <h2 className="font-display text-lg font-bold text-navy-900 dark:text-white mb-4">
                Your Listed Properties ({hotels.length})
              </h2>
              <div className="space-y-3">
                {hotels.map((h) => (
                  <div key={String(h.id)} className="rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row gap-4 dark:border-navy-700">
                    <img
                      src={((h.photos as string[]) || [])[0] || ''}
                      alt={String(h.name)}
                      className="h-24 w-full sm:w-32 rounded-xl object-cover shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-display font-bold text-navy-900 dark:text-white">{String(h.name)}</h3>
                        <span className="text-xs font-bold text-amber-500">{'★'.repeat(Number(h.star_rating || 4))}</span>
                      </div>
                      <p className="text-xs text-slate-500 truncate">{String(h.address)}</p>
                      <div className="mt-2 flex flex-wrap gap-2 text-xs">
                        {h.rooms.map((r) => (
                          <span key={String(r.id)} className="inline-flex items-center gap-1 rounded-lg bg-sky-50 px-2.5 py-1 text-sky-700 dark:bg-navy-800 dark:text-sky-300">
                            <BedDouble className="h-3.5 w-3.5" /> {String(r.room_type)} · {formatInrFromPaise(r.price_paise as number)} ({String(r.total_inventory)} units)
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
                {hotels.length === 0 && (
                  <p className="text-sm text-slate-400">No properties yet. Add your first hotel or hostel profile on the left!</p>
                )}
              </div>
            </div>

            <div className="card-surface p-6">
              <h2 className="font-display text-lg font-bold text-navy-900 dark:text-white mb-4">
                Incoming Guest Bookings & QR Passes ({bookings.length})
              </h2>
              <div className="space-y-2.5 max-h-96 overflow-y-auto">
                {bookings.map((b) => (
                  <div key={String(b.id)} className="rounded-xl border border-slate-200 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs dark:border-navy-700">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-sky-600">{String(b.pass_code || b.booking_code)}</span>
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(String(b.stay_status || b.status))}`}>
                          {String(b.stay_status || b.status)}
                        </span>
                      </div>
                      <div className="mt-1 font-semibold text-navy-900 dark:text-white">
                        {String(b.guest_name)} · {String(b.hotel_name)} ({String(b.room_type)})
                      </div>
                      <div className="mt-0.5 text-slate-500 flex items-center gap-1">
                        <Calendar className="h-3 w-3" /> {formatDate(String(b.check_in_date))} → {formatDate(String(b.check_out_date))}
                      </div>
                    </div>
                    {Boolean(b.qr_payload) && (
                      <button
                        onClick={() => {
                          setQrInput(String(b.qr_payload));
                          setScanResult(null);
                          setTab('scanner');
                        }}
                        className="btn-primary !py-1.5 !px-3 !text-xs"
                      >
                        <ScanLine className="h-3.5 w-3.5" /> Confirm QR
                      </button>
                    )}
                  </div>
                ))}
                {bookings.length === 0 && (
                  <p className="text-sm text-slate-400">No guest bookings yet for your properties.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'scanner' && (
        <div className="mt-8 grid gap-6 lg:grid-cols-12">
          {/* Live Camera + Manual QR Input */}
          <div className="lg:col-span-6 card-surface p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-navy-900 dark:text-white flex items-center gap-2">
                <Camera className="h-5 w-5 text-sky-500" /> Guest QR Scanner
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
              <div className="overflow-hidden rounded-2xl border-2 border-sky-500 bg-black">
                <video ref={videoRef} playsInline muted className="w-full h-64 object-cover" />
              </div>
            )}

            {cameraError && (
              <div className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                {cameraError}
              </div>
            )}

            <div>
              <label className="text-xs font-semibold text-slate-500">
                Scanned QR Token or Google Lens URL
              </label>
              <textarea
                rows={3}
                value={qrInput}
                onChange={(e) => setQrInput(e.target.value)}
                placeholder="Paste TFY1.SP-... token or https://.../pass-verify?token=..."
                className="input-field mt-1 font-mono text-xs"
              />
            </div>

            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional reception note (e.g. Room 204 key handed over)"
              className="input-field text-xs"
            />

            <div className="grid grid-cols-3 gap-2">
              <button onClick={() => scanQr.mutate('VERIFY')} disabled={!qrInput.trim() || scanQr.isPending} className="btn-secondary !text-xs">
                Verify
              </button>
              <button onClick={() => scanQr.mutate('CHECK_IN')} disabled={!qrInput.trim() || scanQr.isPending} className="btn-primary !text-xs">
                Confirm Check-In
              </button>
              <button onClick={() => scanQr.mutate('CHECK_OUT')} disabled={!qrInput.trim() || scanQr.isPending} className="btn-accent !text-xs">
                Check Out
              </button>
            </div>
          </div>

          {/* Live Confirmation Result */}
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
                  {scanResult.valid ? (
                    <CheckCircle2 className="h-7 w-7 text-emerald-600" />
                  ) : (
                    <XCircle className="h-7 w-7 text-rose-600" />
                  )}
                  {scanResult.valid ? 'QR Confirmed!' : String(scanResult.result)}
                </div>
                <p className="mt-2 text-sm">{String(scanResult.message)}</p>
                {Number(scanResult.lateFeePaise || 0) > 0 && (
                  <p className="mt-3 rounded-xl bg-white/70 p-3 text-xs font-bold text-rose-700">
                    Late Checkout Fee: {formatInrFromPaise(scanResult.lateFeePaise as number)} ({String(scanResult.lateMinutes)} mins late)
                  </p>
                )}
              </div>
            ) : (
              <div className="text-center text-slate-400 py-10">
                <ScanLine className="mx-auto h-12 w-12 mb-3 opacity-40" />
                <p className="font-semibold text-sm text-navy-900 dark:text-slate-200">
                  Ready to Confirm Guest QR Code
                </p>
                <p className="mt-1 text-xs">
                  Open the camera, scan a guest’s Stay Pass, and click <strong>Confirm Check-In</strong> to notify the guest immediately.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
