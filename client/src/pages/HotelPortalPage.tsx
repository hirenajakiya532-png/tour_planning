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
  Utensils,
  Wallet,
  Trash2,
  ImagePlus,
  Phone,
  Mail,
  Bell,
  Send,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDate, formatInrFromPaise, statusBadgeClass } from '../lib/utils';

type Tab = 'properties' | 'scanner' | 'notify';

interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
}

interface PartnerHotel {
  id: string;
  name: string;
  address: string;
  star_rating: number;
  photos: string[];
  contact_phone?: string | null;
  contact_email?: string | null;
  rooms: Array<Record<string, unknown>>;
  foodMenu: Array<Record<string, unknown>>;
}

export function HotelPortalPage() {
  const { user, notify } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>('properties');

  // Create Hotel/Hostel Form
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

  // Per-hotel Photo & Food Menu Drafts
  const [newPhotoByHotel, setNewPhotoByHotel] = useState<Record<string, string>>({});
  const [menuDraftByHotel, setMenuDraftByHotel] = useState<
    Record<string, { itemName: string; category: string; priceInr: string; isVeg: boolean; imageUrl: string }>
  >({});

  // QR Scanner State (both CHECK_IN and CHECK_OUT via Camera!)
  const [qrInput, setQrInput] = useState('');
  const [scanMode, setScanMode] = useState<'CHECK_IN' | 'CHECK_OUT'>('CHECK_IN');
  const [notes, setNotes] = useState('');
  const [scanResult, setScanResult] = useState<Record<string, unknown> | null>(null);

  // Guest Notification State (Hotel Clients ONLY)
  const [notifyHotelId, setNotifyHotelId] = useState('');
  const [notifyGuestId, setNotifyGuestId] = useState('');
  const [notifyTitle, setNotifyTitle] = useState('');
  const [notifyMessage, setNotifyMessage] = useState('');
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
        hotels: PartnerHotel[];
        bookings: Array<Record<string, unknown>>;
        destinations: Array<{ slug: string; name: string; city: string }>;
        walletBalancePaise: number;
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

  const addPhoto = useMutation({
    mutationFn: ({ hotelId, url }: { hotelId: string; url: string }) =>
      api.post(`/hotels/partner/${hotelId}/photos`, { photoUrl: url }),
    onSuccess: (_res, vars) => {
      setNewPhotoByHotel((p) => ({ ...p, [vars.hotelId]: '' }));
      qc.invalidateQueries({ queryKey: ['partner-hotels'] });
      notify('Hotel photo added to gallery!', 'success');
    },
    onError: (e) => notify(e instanceof ApiError ? e.message : 'Invalid photo URL', 'warning'),
  });

  const addMenuItem = useMutation({
    mutationFn: ({
      hotelId,
      item,
    }: {
      hotelId: string;
      item: { itemName: string; category: string; priceInr: number; isVeg: boolean; imageUrl?: string };
    }) => api.post(`/hotels/partner/${hotelId}/food-menu`, item),
    onSuccess: (_res, vars) => {
      setMenuDraftByHotel((p) => ({
        ...p,
        [vars.hotelId]: { itemName: '', category: 'Breakfast', priceInr: '250', isVeg: true, imageUrl: '' },
      }));
      qc.invalidateQueries({ queryKey: ['partner-hotels'] });
      notify('Food menu item added!', 'success');
    },
    onError: (e) => notify(e instanceof ApiError ? e.message : 'Failed to add menu item', 'warning'),
  });

  const removeMenuItem = useMutation({
    mutationFn: ({ hotelId, itemId }: { hotelId: string; itemId: string }) =>
      api.delete(`/hotels/partner/${hotelId}/food-menu/${itemId}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['partner-hotels'] });
      notify('Menu item removed', 'info');
    },
  });

  const sendGuestAlert = useMutation({
    mutationFn: () =>
      api.post<{ notifiedCount: number; hotelName: string }>('/hotels/partner/notify-guests', {
        hotelId: notifyHotelId || hotels[0]?.id,
        title: notifyTitle.trim(),
        message: notifyMessage.trim(),
        guestUserId: notifyGuestId || undefined,
      }),
    onSuccess: (res) => {
      setNotifyTitle('');
      setNotifyMessage('');
      notify(`Notification sent to ${res.notifiedCount} guest(s) of ${res.hotelName}!`, 'success');
    },
    onError: (e) => notify(e instanceof ApiError ? e.message : 'Failed to notify guests', 'warning'),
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
        setCameraError('Camera not available on this device. Paste the QR code token below.');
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
          // ignore frame errors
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
          <ShieldAlert className="mx-auto h-10 w-10 text-amber-500" />
          <h1 className="mt-4 font-display text-2xl font-extrabold">Hotel / Hostel Partner Portal</h1>
          <p className="mt-2 text-sm text-slate-500">
            Sign in with a <strong>Hotel / Hostel Owner</strong> account to manage rooms, photos, food menu, wallet payouts, and guest QR check-ins.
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
  const walletBalancePaise = portalQ.data?.walletBalancePaise ?? 0;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Header + Live Wallet Balance */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-orange-500">Hotel & Hostel Console</span>
          <h1 className="mt-1 font-display text-3xl font-extrabold text-navy-900 dark:text-white flex items-center gap-2">
            <Building2 className="h-8 w-8 text-sky-500" /> My Hotel / Hostel Portal
          </h1>
          <p className="text-sm text-slate-500">Manage photos, in-house food menu, client requests, and QR wallet payouts.</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/wallet"
            className="flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs hover:border-emerald-400 dark:border-emerald-800/60 dark:bg-emerald-950/40"
          >
            <Wallet className="h-4 w-4 text-emerald-600" />
            <div>
              <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">Hostel Wallet</div>
              <div className="font-display text-base font-extrabold text-navy-900 dark:text-white">
                {formatInrFromPaise(walletBalancePaise)}
              </div>
            </div>
          </Link>
          <button
            onClick={() => {
              stopCamera();
              setTab('properties');
            }}
            className={tab === 'properties' ? 'btn-primary !py-2' : 'btn-secondary !py-2'}
          >
            <Building2 className="h-4 w-4" /> My Hotel & Menu
          </button>
          <button
            onClick={() => {
              stopCamera();
              setTab('notify');
            }}
            className={tab === 'notify' ? 'btn-primary !py-2' : 'btn-secondary !py-2'}
          >
            <Bell className="h-4 w-4" /> Notify Guests
          </button>
          <button onClick={() => setTab('scanner')} className={tab === 'scanner' ? 'btn-accent !py-2' : 'btn-secondary !py-2'}>
            <ScanLine className="h-4 w-4" /> Scan In / Out
          </button>
        </div>
      </div>

      {/* Always-visible Quick QR Camera Action Bar */}
      {tab !== 'scanner' && (
        <div className="mt-6 rounded-2xl bg-gradient-to-r from-navy-900 via-navy-800 to-sky-700 p-4 sm:p-5 text-white flex flex-wrap items-center justify-between gap-4 shadow-card">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-orange-500 text-white shrink-0">
              <Camera className="h-6 w-6" />
            </span>
            <div>
              <h2 className="font-display text-base sm:text-lg font-extrabold">Scan Guest QR Code (Check-In & Check-Out)</h2>
              <p className="text-xs text-sky-100/90">
                Open your camera to check guests in (credits your Hostel Wallet) or check them out on departure.
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => {
                setScanMode('CHECK_IN');
                setTab('scanner');
                setTimeout(() => startCamera(), 100);
              }}
              className="btn-accent !py-2 !px-4 !text-xs"
            >
              <Camera className="h-4 w-4" /> Scan Check-In
            </button>
            <button
              onClick={() => {
                setScanMode('CHECK_OUT');
                setTab('scanner');
                setTimeout(() => startCamera(), 100);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/30 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20"
            >
              <ScanLine className="h-4 w-4" /> Scan Check-Out
            </button>
          </div>
        </div>
      )}

      {tab === 'properties' && (
        <div className="mt-8 grid gap-6 lg:grid-cols-12">
          {/* Add Hotel / Hostel Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createHotel.mutate();
            }}
            className="lg:col-span-4 card-surface p-6 space-y-3 h-fit"
          >
            <h2 className="font-display text-lg font-bold text-navy-900 dark:text-white flex items-center gap-2">
              <Plus className="h-5 w-5 text-orange-500" /> Add Hotel / Hostel
            </h2>
            <input required value={name} onChange={(e) => setName(e.target.value)} className="input-field text-sm" placeholder="Hotel / Hostel Name" />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={destinationSlug}
                onChange={(e) => {
                  setDestinationSlug(e.target.value);
                  const found = destinations.find((d) => d.slug === e.target.value);
                  if (found) setCity(found.city);
                }}
                className="input-field text-xs"
              >
                {destinations.map((d) => (
                  <option key={d.slug} value={d.slug}>{d.name}</option>
                ))}
              </select>
              <input required value={city} onChange={(e) => setCity(e.target.value)} className="input-field text-xs" placeholder="City" />
            </div>
            <input required value={address} onChange={(e) => setAddress(e.target.value)} className="input-field text-xs" placeholder="Full Location / Address" />
            <textarea required rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="input-field text-xs" placeholder="About your hotel/hostel..." />
            <div className="grid grid-cols-3 gap-2">
              <input type="number" min={1} max={5} value={starRating} onChange={(e) => setStarRating(Number(e.target.value))} className="input-field text-xs" placeholder="Stars" />
              <input type="time" value={checkInTime} onChange={(e) => setCheckInTime(e.target.value)} className="input-field text-xs" />
              <input type="time" value={checkOutTime} onChange={(e) => setCheckOutTime(e.target.value)} className="input-field text-xs" />
            </div>
            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-navy-800">
              <input required value={roomType} onChange={(e) => setRoomType(e.target.value)} className="input-field text-xs" placeholder="Room / Dorm Type" />
              <input required type="number" min={200} value={pricePerNightInr} onChange={(e) => setPricePerNightInr(e.target.value)} className="input-field text-xs" placeholder="₹ / night" />
              <input required type="number" min={1} max={12} value={maxGuests} onChange={(e) => setMaxGuests(Number(e.target.value))} className="input-field text-xs" placeholder="Max guests" />
              <input required type="number" min={1} max={100} value={totalInventory} onChange={(e) => setTotalInventory(Number(e.target.value))} className="input-field text-xs" placeholder="Total rooms" />
            </div>
            <input value={photoUrl} onChange={(e) => setPhotoUrl(e.target.value)} className="input-field text-xs" placeholder="Main Photo URL (optional)" />
            <button disabled={createHotel.isPending} className="btn-accent w-full">
              {createHotel.isPending ? 'Publishing...' : 'Publish Hotel / Hostel'}
            </button>
          </form>

          {/* Hotel Cards (Photos + Food Menu) + Client Requests */}
          <div className="lg:col-span-8 space-y-6">
            {hotels.map((h) => {
              const draft = menuDraftByHotel[h.id] || {
                itemName: '',
                category: 'Breakfast',
                priceInr: '250',
                isVeg: true,
                imageUrl: '',
              };
              const pDraft = newPhotoByHotel[h.id] || '';
              return (
                <div key={h.id} className="card-surface p-5 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display text-xl font-extrabold text-navy-900 dark:text-white">{h.name}</h3>
                      <p className="text-xs text-slate-500">{h.address}</p>
                    </div>
                    <span className="text-xs font-bold text-amber-500">{'★'.repeat(Number(h.star_rating || 4))}</span>
                  </div>

                  {/* Rooms Summary */}
                  <div className="flex flex-wrap gap-2 text-xs">
                    {h.rooms.map((r) => (
                      <span key={String(r.id)} className="inline-flex items-center gap-1 rounded-lg bg-sky-50 px-2.5 py-1 text-sky-700 dark:bg-navy-800 dark:text-sky-300">
                        <BedDouble className="h-3.5 w-3.5" /> {String(r.room_type)} · {formatInrFromPaise(r.price_paise as number)} ({String(r.total_inventory)} left)
                      </span>
                    ))}
                  </div>

                  {/* Hotel Photo Gallery Manager */}
                  <div className="border-t border-slate-100 pt-4 dark:border-navy-800">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5 mb-2">
                      <ImagePlus className="h-4 w-4 text-sky-500" /> Hotel Photos ({(h.photos || []).length})
                    </div>
                    <div className="flex flex-wrap gap-2 mb-3">
                      {(h.photos || []).map((src, i) => (
                        <img key={`${src}-${i}`} src={src} alt={h.name} className="h-16 w-24 rounded-xl object-cover border border-slate-200 dark:border-navy-700" />
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <input
                        value={pDraft}
                        onChange={(e) => setNewPhotoByHotel((p) => ({ ...p, [h.id]: e.target.value }))}
                        placeholder="Paste hotel photo URL (https://...)"
                        className="input-field !py-2 text-xs flex-1"
                      />
                      <button
                        type="button"
                        disabled={!pDraft.trim() || addPhoto.isPending}
                        onClick={() => addPhoto.mutate({ hotelId: h.id, url: pDraft.trim() })}
                        className="btn-secondary !py-2 !text-xs"
                      >
                        Add Photo
                      </button>
                    </div>
                  </div>

                  {/* In-House Hostel Food Menu Manager */}
                  <div className="border-t border-slate-100 pt-4 dark:border-navy-800">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5 mb-2">
                      <Utensils className="h-4 w-4 text-orange-500" /> In-House Food Menu ({(h.foodMenu || []).length})
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2 mb-3">
                      {(h.foodMenu || []).map((item) => (
                        <div key={String(item.id)} className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-navy-950">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${item.is_veg ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                            <div className="truncate">
                              <span className="font-semibold text-navy-900 dark:text-white">{String(item.item_name)}</span>
                              <span className="ml-1.5 text-slate-400">{String(item.category)}</span>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-bold text-navy-900 dark:text-sky-300">{formatInrFromPaise(item.price_paise as number)}</span>
                            <button
                              type="button"
                              onClick={() => removeMenuItem.mutate({ hotelId: h.id, itemId: String(item.id) })}
                              className="text-slate-400 hover:text-rose-500"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="grid gap-2 sm:grid-cols-6">
                      <input
                        value={draft.itemName}
                        onChange={(e) => setMenuDraftByHotel((p) => ({ ...p, [h.id]: { ...draft, itemName: e.target.value } }))}
                        placeholder="Dish name"
                        className="input-field !py-1.5 text-xs sm:col-span-2"
                      />
                      <select
                        value={draft.category}
                        onChange={(e) => setMenuDraftByHotel((p) => ({ ...p, [h.id]: { ...draft, category: e.target.value } }))}
                        className="input-field !py-1.5 text-xs"
                      >
                        <option>Breakfast</option>
                        <option>Lunch</option>
                        <option>Dinner</option>
                        <option>Snacks</option>
                        <option>Beverages</option>
                      </select>
                      <input
                        type="number"
                        min={0}
                        value={draft.priceInr}
                        onChange={(e) => setMenuDraftByHotel((p) => ({ ...p, [h.id]: { ...draft, priceInr: e.target.value } }))}
                        placeholder="₹"
                        className="input-field !py-1.5 text-xs"
                      />
                      <select
                        value={draft.isVeg ? 'veg' : 'nonveg'}
                        onChange={(e) => setMenuDraftByHotel((p) => ({ ...p, [h.id]: { ...draft, isVeg: e.target.value === 'veg' } }))}
                        className="input-field !py-1.5 text-xs"
                      >
                        <option value="veg">Veg</option>
                        <option value="nonveg">Non-Veg</option>
                      </select>
                      <button
                        type="button"
                        disabled={!draft.itemName.trim() || addMenuItem.isPending}
                        onClick={() =>
                          addMenuItem.mutate({
                            hotelId: h.id,
                            item: {
                              itemName: draft.itemName.trim(),
                              category: draft.category,
                              priceInr: Number(draft.priceInr || 0),
                              isVeg: draft.isVeg,
                            },
                          })
                        }
                        className="btn-primary !py-1.5 !text-xs"
                      >
                        Add Dish
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Client Booking Requests for This Hotel/Hostel */}
            <div className="card-surface p-6">
              <h2 className="font-display text-lg font-bold text-navy-900 dark:text-white mb-4">
                Client Requests & Stay QR Passes ({bookings.length})
              </h2>
              <div className="space-y-3 max-h-96 overflow-y-auto">
                {bookings.map((b) => (
                  <div key={String(b.id)} className="rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3 text-xs dark:border-navy-700">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-sky-600">{String(b.pass_code || b.booking_code)}</span>
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(String(b.stay_status || b.status))}`}>
                          {String(b.stay_status || b.status)}
                        </span>
                        <span className="font-bold text-emerald-600">
                          Payout: {formatInrFromPaise(b.total_paise as number)}
                        </span>
                      </div>
                      <div className="font-semibold text-navy-900 dark:text-white">
                        {String(b.guest_name)} · {String(b.hotel_name)} ({String(b.room_type)})
                      </div>
                      <div className="flex flex-wrap gap-3 text-slate-500">
                        <span className="flex items-center gap-1"><Calendar className="h-3 w-3" /> {formatDate(String(b.check_in_date))} → {formatDate(String(b.check_out_date))}</span>
                        {Boolean(b.guest_email) && <span className="flex items-center gap-1"><Mail className="h-3 w-3 text-sky-500" /> {String(b.guest_email)}</span>}
                        {Boolean(b.guest_phone) && (
                          <a href={`tel:${String(b.guest_phone)}`} className="flex items-center gap-1 font-mono text-emerald-600 hover:underline">
                            <Phone className="h-3 w-3" /> {String(b.guest_phone)}
                          </a>
                        )}
                      </div>
                    </div>
                    {Boolean(b.qr_payload) && b.stay_status === 'RESERVED' && (
                      <button
                        onClick={() => {
                          setQrInput(String(b.qr_payload));
                          setScanMode('CHECK_IN');
                          setScanResult(null);
                          setTab('scanner');
                        }}
                        className="btn-accent !py-1.5 !px-3 !text-xs"
                      >
                        <ScanLine className="h-3.5 w-3.5" /> Scan Check-In
                      </button>
                    )}
                    {Boolean(b.qr_payload) && b.stay_status === 'CHECKED_IN' && (
                      <button
                        onClick={() => {
                          setQrInput(String(b.qr_payload));
                          setScanMode('CHECK_OUT');
                          setScanResult(null);
                          setTab('scanner');
                        }}
                        className="btn-primary !py-1.5 !px-3 !text-xs"
                      >
                        <ScanLine className="h-3.5 w-3.5" /> Scan Check-Out
                      </button>
                    )}
                  </div>
                ))}
                {bookings.length === 0 && (
                  <p className="text-sm text-slate-400">No guest requests yet for your hotels.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'notify' && (
        <div className="mt-8 mx-auto max-w-2xl card-surface p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Bell className="h-5 w-5 text-orange-500" />
            <h2 className="font-display text-xl font-bold text-navy-900 dark:text-white">
              Send Notification to Your Hotel Guests Only
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Messages are delivered exclusively to guests who booked your selected hotel/hostel (saved in-app + Firebase push).
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-semibold text-slate-500">Select Your Hotel / Hostel</label>
              <select
                value={notifyHotelId || hotels[0]?.id || ''}
                onChange={(e) => {
                  setNotifyHotelId(e.target.value);
                  setNotifyGuestId('');
                }}
                className="input-field mt-1 text-xs"
              >
                {hotels.map((h) => (
                  <option key={h.id} value={h.id}>{h.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-500">Recipient</label>
              <select
                value={notifyGuestId}
                onChange={(e) => setNotifyGuestId(e.target.value)}
                className="input-field mt-1 text-xs"
              >
                <option value="">All Guests of This Hotel</option>
                {Array.from(
                  new Map(
                    bookings
                      .filter((b) => b.hotel_id === (notifyHotelId || hotels[0]?.id))
                      .map((b) => [String(b.user_id), String(b.guest_name)])
                  ).entries()
                ).map(([uid, gname]) => (
                  <option key={uid} value={uid}>{gname}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-500">Notification Title</label>
            <input
              value={notifyTitle}
              onChange={(e) => setNotifyTitle(e.target.value)}
              placeholder="e.g. Check-in desk open / Dinner menu ready"
              className="input-field mt-1 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-500">Message</label>
            <textarea
              rows={3}
              value={notifyMessage}
              onChange={(e) => setNotifyMessage(e.target.value)}
              placeholder="Write your update for your hotel guests..."
              className="input-field mt-1 text-sm"
            />
          </div>
          <button
            onClick={() => sendGuestAlert.mutate()}
            disabled={sendGuestAlert.isPending || !notifyTitle.trim() || !notifyMessage.trim() || hotels.length === 0}
            className="btn-accent w-full"
          >
            <Send className="h-4 w-4" />
            {sendGuestAlert.isPending ? 'Sending...' : 'Send Notification to Hotel Guests'}
          </button>
        </div>
      )}

      {tab === 'scanner' && (
        <div className="mt-8 grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-6 card-surface p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-navy-900 dark:text-white flex items-center gap-2">
                <Camera className="h-5 w-5 text-sky-500" /> Guest QR Camera ({scanMode === 'CHECK_IN' ? 'Check-In' : 'Check-Out'})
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
            {/* Check-In / Check-Out Camera Mode Toggle */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setScanMode('CHECK_IN')}
                className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  scanMode === 'CHECK_IN'
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : 'border-slate-200 text-slate-500 dark:border-navy-700'
                }`}
              >
                Check-In Mode (Credit Wallet)
              </button>
              <button
                type="button"
                onClick={() => setScanMode('CHECK_OUT')}
                className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  scanMode === 'CHECK_OUT'
                    ? 'border-orange-500 bg-orange-50 text-orange-700 dark:bg-orange-950/40 dark:text-orange-300'
                    : 'border-slate-200 text-slate-500 dark:border-navy-700'
                }`}
              >
                Check-Out Mode (Complete Stay)
              </button>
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
            <textarea
              rows={3}
              value={qrInput}
              onChange={(e) => setQrInput(e.target.value)}
              placeholder="Paste TFY1.SP-... token or scanned Google Lens URL"
              className="input-field font-mono text-xs"
            />
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional reception note (e.g. Room key handed over)"
              className="input-field text-xs"
            />
            <div className="grid grid-cols-3 gap-2">
              <button onClick={() => scanQr.mutate('VERIFY')} disabled={!qrInput.trim() || scanQr.isPending} className="btn-secondary !text-xs">
                Verify
              </button>
              <button onClick={() => scanQr.mutate(scanMode)} disabled={!qrInput.trim() || scanQr.isPending} className="btn-accent !text-xs col-span-2">
                {scanMode === 'CHECK_IN' ? 'Confirm Check-In & Credit Wallet' : 'Confirm Check-Out'}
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
                  {scanResult.valid ? 'QR Confirmed!' : String(scanResult.result)}
                </div>
                <p className="mt-2 text-sm">{String(scanResult.message)}</p>
                {Number(scanResult.ownerPayoutPaise || 0) > 0 && (
                  <div className="mt-3 flex items-center gap-2 rounded-xl bg-white/80 p-3 text-sm font-bold text-emerald-700">
                    <Wallet className="h-5 w-5" /> +{formatInrFromPaise(scanResult.ownerPayoutPaise as number)} settled to your Hostel Wallet!
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center text-slate-400 py-10">
                <Wallet className="mx-auto h-12 w-12 mb-3 opacity-40 text-emerald-500" />
                <p className="font-semibold text-sm text-navy-900 dark:text-slate-200">
                  Instant Wallet Payout on Guest QR Confirmation
                </p>
                <p className="mt-1 text-xs">
                  When you scan and confirm a guest’s Stay Pass, the booking payment is automatically credited to your hostel wallet.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
