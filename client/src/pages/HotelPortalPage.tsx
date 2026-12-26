import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  LayoutDashboard,
  Building2,
  Plus,
  ScanLine,
  Camera,
  CheckCircle2,
  ShieldAlert,
  BedDouble,
  Calendar,
  Utensils,
  Trash2,
  ImagePlus,
  Phone,
  Mail,
  Bell,
  Send,
  Users,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDate, formatInrFromPaise, statusBadgeClass } from '../lib/utils';
import { PartnerShell } from '../components/layout/PartnerShell';
import { QrScannerPanel } from '../components/pass/QrScannerPanel';
import { ImageInput } from '../components/ui/ImageInput';
import { SmartImage } from '../components/ui/SmartImage';

type Tab = 'overview' | 'properties' | 'requests' | 'scanner' | 'notify';

interface PartnerHotel {
  id: string;
  name: string;
  address: string;
  star_rating: number;
  photos: string[];
  rooms: Array<Record<string, unknown>>;
  foodMenu: Array<Record<string, unknown>>;
}

export function HotelPortalPage() {
  const { user, notify } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>('overview');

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
    Record<string, { itemName: string; category: string; priceInr: string; isVeg: boolean }>
  >({});

  // QR Scanner State
  const [qrInput, setQrInput] = useState('');
  const [scanMode, setScanMode] = useState<'CHECK_IN' | 'CHECK_OUT'>('CHECK_IN');
  const [autoCam, setAutoCam] = useState(false);

  // Guest Notification State
  const [notifyHotelId, setNotifyHotelId] = useState('');
  const [notifyGuestId, setNotifyGuestId] = useState('');
  const [notifyTitle, setNotifyTitle] = useState('');
  const [notifyMessage, setNotifyMessage] = useState('');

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
      qc.invalidateQueries({ queryKey: ['hotels'] });
      qc.invalidateQueries({ queryKey: ['home-hotels'] });
      qc.invalidateQueries({ queryKey: ['hotel-detail'] });
      qc.invalidateQueries({ queryKey: ['destinations'] });
      notify('Hotel / Hostel profile published live! Clients can now see it on Hotels & Home.', 'success');
    },
    onError: (e) => notify(e instanceof ApiError ? e.message : 'Could not create hotel profile', 'warning'),
  });

  const addPhoto = useMutation({
    mutationFn: ({ hotelId, url }: { hotelId: string; url: string }) =>
      api.post(`/hotels/partner/${hotelId}/photos`, { photoUrl: url }),
    onSuccess: (_res, vars) => {
      setNewPhotoByHotel((p) => ({ ...p, [vars.hotelId]: '' }));
      qc.invalidateQueries({ queryKey: ['partner-hotels'] });
      qc.invalidateQueries({ queryKey: ['hotels'] });
      qc.invalidateQueries({ queryKey: ['home-hotels'] });
      qc.invalidateQueries({ queryKey: ['hotel-detail'] });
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
      item: { itemName: string; category: string; priceInr: number; isVeg: boolean };
    }) => api.post(`/hotels/partner/${hotelId}/food-menu`, item),
    onSuccess: (_res, vars) => {
      setMenuDraftByHotel((p) => ({
        ...p,
        [vars.hotelId]: { itemName: '', category: 'Breakfast', priceInr: '250', isVeg: true },
      }));
      qc.invalidateQueries({ queryKey: ['partner-hotels'] });
      qc.invalidateQueries({ queryKey: ['hotel-detail'] });
      notify('Food menu item added!', 'success');
    },
    onError: (e) => notify(e instanceof ApiError ? e.message : 'Failed to add menu item', 'warning'),
  });

  const removeMenuItem = useMutation({
    mutationFn: ({ hotelId, itemId }: { hotelId: string; itemId: string }) =>
      api.delete(`/hotels/partner/${hotelId}/food-menu/${itemId}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['partner-hotels'] });
      qc.invalidateQueries({ queryKey: ['hotel-detail'] });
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

  if (!user || !canManage) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="card-surface p-10">
          <ShieldAlert className="mx-auto h-10 w-10 text-amber-500" />
          <h1 className="mt-4 font-display text-2xl font-extrabold">Hotel / Hostel Partner Portal</h1>
          <p className="mt-2 text-sm text-slate-500">
            Sign in with a <strong>Hotel / Hostel Owner</strong> account to manage rooms, photos, food menu, QR check-in/out, and payouts.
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
  const checkedInCount = bookings.filter((b) => b.stay_status === 'CHECKED_IN').length;
  const reservedCount = bookings.filter((b) => b.stay_status === 'RESERVED').length;

  const openScanner = (mode: 'CHECK_IN' | 'CHECK_OUT', payload = '', launchCam = false) => {
    setScanMode(mode);
    setQrInput(payload);
    setAutoCam(launchCam);
    setTab('scanner');
  };

  return (
    <PartnerShell
      badgeText="Hotel & Hostel Partner"
      title="Hostel Management Dashboard"
      subtitle="Manage your property photos, food menu, guest requests, QR check-in/out, and wallet withdrawals."
      gradientClass="from-navy-950 via-navy-900 to-orange-700"
      walletLabel="Hostel Wallet"
      walletBalancePaise={walletBalancePaise}
      activeTab={tab}
      onSelectTab={(k) => {
        setAutoCam(false);
        setTab(k as Tab);
      }}
      kpis={[
        { label: 'My Properties', value: hotels.length, icon: Building2, accentClass: 'bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300' },
        { label: 'Guest Requests', value: bookings.length, icon: Users, accentClass: 'bg-orange-50 text-orange-600 dark:bg-orange-500/15 dark:text-orange-300' },
        { label: 'Checked-In Now', value: checkedInCount, icon: CheckCircle2, accentClass: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300' },
        { label: 'Pending Check-In', value: reservedCount, icon: ScanLine, accentClass: 'bg-navy-50 text-navy-700 dark:bg-navy-800 dark:text-sky-200' },
      ]}
      tabs={[
        { key: 'overview', label: 'Overview', icon: LayoutDashboard },
        { key: 'properties', label: 'Hotel & Food Menu', icon: Building2, badge: hotels.length },
        { key: 'requests', label: 'Client Requests', icon: Users, badge: bookings.length },
        { key: 'scanner', label: 'Scan QR (In / Out)', icon: ScanLine },
        { key: 'notify', label: 'Notify Guests', icon: Bell },
      ]}
    >
      {/* OVERVIEW TAB */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <button
              onClick={() => openScanner('CHECK_IN', '', true)}
              className="card-surface p-5 text-left flex items-center gap-4 hover:border-emerald-400 group"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500 text-white shrink-0 group-hover:scale-105 transition-transform">
                <Camera className="h-6 w-6" />
              </span>
              <div>
                <div className="font-display font-bold text-navy-900 dark:text-white">Scan Guest Check-In</div>
                <div className="text-xs text-slate-500">Confirm arrival & credit Hostel Wallet</div>
              </div>
            </button>

            <button
              onClick={() => openScanner('CHECK_OUT', '', true)}
              className="card-surface p-5 text-left flex items-center gap-4 hover:border-orange-400 group"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-500 text-white shrink-0 group-hover:scale-105 transition-transform">
                <ScanLine className="h-6 w-6" />
              </span>
              <div>
                <div className="font-display font-bold text-navy-900 dark:text-white">Scan Guest Check-Out</div>
                <div className="text-xs text-slate-500">Complete stay & check late fee</div>
              </div>
            </button>

            <button onClick={() => setTab('properties')} className="card-surface p-5 text-left flex items-center gap-4 hover:border-sky-400">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500 text-white shrink-0">
                <Utensils className="h-6 w-6" />
              </span>
              <div>
                <div className="font-display font-bold text-navy-900 dark:text-white">Manage Photos & Food Menu</div>
                <div className="text-xs text-slate-500">Update gallery images & room dishes</div>
              </div>
            </button>

            <button onClick={() => setTab('notify')} className="card-surface p-5 text-left flex items-center gap-4 hover:border-navy-400">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-navy-900 text-white shrink-0 dark:bg-sky-600">
                <Bell className="h-6 w-6" />
              </span>
              <div>
                <div className="font-display font-bold text-navy-900 dark:text-white">Notify My Guests</div>
                <div className="text-xs text-slate-500">Send alerts only to your hotel guests</div>
              </div>
            </button>
          </div>

          <div className="card-surface p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <h2 className="font-display text-base sm:text-lg font-bold text-navy-900 dark:text-white">Recent Guest Requests</h2>
              <button onClick={() => setTab('requests')} className="text-xs font-bold text-sky-600 hover:underline shrink-0">
                View All →
              </button>
            </div>
            <div className="space-y-2.5">
              {bookings.slice(0, 4).map((b) => (
                <div key={String(b.id)} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 sm:p-3.5 flex flex-wrap items-center justify-between gap-2.5 text-xs dark:border-navy-800 dark:bg-navy-950/60">
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-navy-900 dark:text-white truncate">
                      {String(b.guest_name)} · <span className="text-slate-500 font-normal">{String(b.room_type)}</span>
                    </div>
                    <div className="text-slate-500 mt-0.5">{formatDate(String(b.check_in_date))} → {formatDate(String(b.check_out_date))}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-emerald-600">{formatInrFromPaise(b.total_paise as number)}</span>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(String(b.stay_status || b.status))}`}>
                      {String(b.stay_status || b.status)}
                    </span>
                  </div>
                </div>
              ))}
              {bookings.length === 0 && (
                <p className="text-sm text-slate-400 py-4 text-center">No guest bookings yet for your properties.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* PROPERTIES, PHOTOS & FOOD MENU TAB */}
      {tab === 'properties' && (
        <div className="space-y-6">
          {hotels.map((h) => {
            const draft = menuDraftByHotel[h.id] || {
              itemName: '',
              category: 'Breakfast',
              priceInr: '250',
              isVeg: true,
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

                <div className="flex flex-wrap gap-2 text-xs">
                  {h.rooms.map((r) => (
                    <span key={String(r.id)} className="inline-flex items-center gap-1 rounded-lg bg-sky-50 px-2.5 py-1 text-sky-700 dark:bg-navy-800 dark:text-sky-300">
                      <BedDouble className="h-3.5 w-3.5" /> {String(r.room_type)} · {formatInrFromPaise(r.price_paise as number)} ({String(r.total_inventory)} units)
                    </span>
                  ))}
                </div>

                {/* Photos */}
                <div className="border-t border-slate-100 pt-4 dark:border-navy-800">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5 mb-2">
                    <ImagePlus className="h-4 w-4 text-sky-500" /> Photo Gallery ({(h.photos || []).length})
                  </div>
                  <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1 mb-3">
                    {(h.photos || []).map((src, i) => (
                      <SmartImage key={`${src}-${i}`} src={src} alt={h.name} location={h.address} category="hotel" className="h-16 w-24 shrink-0 rounded-xl object-cover border border-slate-200 dark:border-navy-700" />
                    ))}
                  </div>
                  <div className="space-y-2">
                    <ImageInput
                      compact
                      value={pDraft}
                      onChange={(val) => setNewPhotoByHotel((p) => ({ ...p, [h.id]: val }))}
                      placeholder="Paste direct hotel photo URL or use AI Recommend Photos"
                      recommendContext={{
                        title: h.name,
                        location: h.address,
                        kind: 'hotel',
                      }}
                    />
                    <button
                      type="button"
                      disabled={!pDraft.trim() || addPhoto.isPending}
                      onClick={() => addPhoto.mutate({ hotelId: h.id, url: pDraft.trim() })}
                      className="btn-secondary !py-2 !text-xs w-full sm:w-auto"
                    >
                      {addPhoto.isPending ? 'Saving Photo…' : 'Save Photo to Gallery'}
                    </button>
                  </div>
                </div>

                {/* Food Menu */}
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
                          <button type="button" onClick={() => removeMenuItem.mutate({ hotelId: h.id, itemId: String(item.id) })} className="text-slate-400 hover:text-rose-500">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
                    <input value={draft.itemName} onChange={(e) => setMenuDraftByHotel((p) => ({ ...p, [h.id]: { ...draft, itemName: e.target.value } }))} placeholder="Dish name" className="input-field !py-2 sm:!py-1.5 text-xs col-span-2" />
                    <select value={draft.category} onChange={(e) => setMenuDraftByHotel((p) => ({ ...p, [h.id]: { ...draft, category: e.target.value } }))} className="input-field !py-2 sm:!py-1.5 text-xs">
                      <option>Breakfast</option><option>Lunch</option><option>Dinner</option><option>Snacks</option><option>Beverages</option>
                    </select>
                    <input type="number" min={0} value={draft.priceInr} onChange={(e) => setMenuDraftByHotel((p) => ({ ...p, [h.id]: { ...draft, priceInr: e.target.value } }))} placeholder="₹" className="input-field !py-2 sm:!py-1.5 text-xs" />
                    <select value={draft.isVeg ? 'veg' : 'nonveg'} onChange={(e) => setMenuDraftByHotel((p) => ({ ...p, [h.id]: { ...draft, isVeg: e.target.value === 'veg' } }))} className="input-field !py-2 sm:!py-1.5 text-xs col-span-2 sm:col-span-1">
                      <option value="veg">Veg</option><option value="nonveg">Non-Veg</option>
                    </select>
                    <button
                      type="button"
                      disabled={!draft.itemName.trim() || addMenuItem.isPending}
                      onClick={() =>
                        addMenuItem.mutate({
                          hotelId: h.id,
                          item: { itemName: draft.itemName.trim(), category: draft.category, priceInr: Number(draft.priceInr || 0), isVeg: draft.isVeg },
                        })
                      }
                      className="btn-primary !py-2 sm:!py-1.5 !text-xs col-span-2 sm:col-span-1"
                    >
                      Add Dish
                    </button>
                  </div>
                </div>
              </div>
            );
          })}

          {/* Add New Hotel / Hostel Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createHotel.mutate();
            }}
            className="card-surface p-6 space-y-3"
          >
            <h2 className="font-display text-lg font-bold text-navy-900 dark:text-white flex items-center gap-2">
              <Plus className="h-5 w-5 text-orange-500" /> Add Another Hotel / Hostel
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <input required value={name} onChange={(e) => setName(e.target.value)} className="input-field text-sm" placeholder="Hotel / Hostel Name" />
              <select
                value={destinationSlug}
                onChange={(e) => {
                  setDestinationSlug(e.target.value);
                  const found = destinations.find((d) => d.slug === e.target.value);
                  if (found) setCity(found.city);
                }}
                className="input-field text-sm"
              >
                {destinations.map((d) => <option key={d.slug} value={d.slug}>{d.name}</option>)}
              </select>
              <input required value={city} onChange={(e) => setCity(e.target.value)} className="input-field text-sm" placeholder="City" />
              <input required value={address} onChange={(e) => setAddress(e.target.value)} className="input-field text-sm" placeholder="Full Location / Address" />
              <textarea required rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="input-field text-sm sm:col-span-2" placeholder="About your hotel/hostel..." />
              <input required value={roomType} onChange={(e) => setRoomType(e.target.value)} className="input-field text-sm" placeholder="Room / Dorm Type" />
              <input required type="number" min={200} value={pricePerNightInr} onChange={(e) => setPricePerNightInr(e.target.value)} className="input-field text-sm" placeholder="Price ₹ / night" />
              <input type="number" min={1} max={12} value={maxGuests} onChange={(e) => setMaxGuests(Number(e.target.value))} className="input-field text-sm" placeholder="Max guests" />
              <input type="number" min={1} max={100} value={totalInventory} onChange={(e) => setTotalInventory(Number(e.target.value))} className="input-field text-sm" placeholder="Total rooms" />
              <input type="number" min={1} max={5} value={starRating} onChange={(e) => setStarRating(Number(e.target.value))} className="input-field text-sm" placeholder="Stars (1-5)" />
              <div className="sm:col-span-2">
                <ImageInput
                  label="Main Hotel Photo URL (optional)"
                  value={photoUrl}
                  onChange={setPhotoUrl}
                  recommendContext={{
                    title: name,
                    location: city,
                    region: address,
                    description,
                    kind: 'hotel',
                  }}
                />
              </div>
              <input type="time" value={checkInTime} onChange={(e) => setCheckInTime(e.target.value)} className="input-field text-sm" />
              <input type="time" value={checkOutTime} onChange={(e) => setCheckOutTime(e.target.value)} className="input-field text-sm" />
            </div>
            <button disabled={createHotel.isPending} className="btn-accent">
              {createHotel.isPending ? 'Publishing...' : 'Publish Hotel / Hostel'}
            </button>
          </form>
        </div>
      )}

      {/* CLIENT REQUESTS TAB */}
      {tab === 'requests' && (
        <div className="card-surface p-4 sm:p-6">
          <h2 className="font-display text-base sm:text-lg font-bold text-navy-900 dark:text-white mb-4">
            Client Requests & Stay QR Passes ({bookings.length})
          </h2>
          <div className="space-y-3">
            {bookings.map((b) => (
              <div key={String(b.id)} className="rounded-2xl border border-slate-200 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 text-xs dark:border-navy-700">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-sky-600">{String(b.pass_code || b.booking_code)}</span>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(String(b.stay_status || b.status))}`}>
                      {String(b.stay_status || b.status)}
                    </span>
                    <span className="font-bold text-emerald-600">Payout: {formatInrFromPaise(b.total_paise as number)}</span>
                  </div>
                  <div className="font-display text-sm font-bold text-navy-900 dark:text-white break-words">
                    {String(b.guest_name)} · {String(b.hotel_name)} ({String(b.room_type)})
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-slate-500">
                    <span className="flex items-center gap-1"><Calendar className="h-3.5 w-3.5 shrink-0" /> {formatDate(String(b.check_in_date))} → {formatDate(String(b.check_out_date))}</span>
                    {Boolean(b.guest_email) && <span className="flex items-center gap-1 break-all"><Mail className="h-3.5 w-3.5 text-sky-500 shrink-0" /> {String(b.guest_email)}</span>}
                    {Boolean(b.guest_phone) && (
                      <a href={`tel:${String(b.guest_phone)}`} className="flex items-center gap-1 font-mono text-emerald-600 hover:underline">
                        <Phone className="h-3.5 w-3.5 shrink-0" /> {String(b.guest_phone)}
                      </a>
                    )}
                  </div>
                </div>
                {Boolean(b.qr_payload) && b.stay_status === 'RESERVED' && (
                  <button onClick={() => openScanner('CHECK_IN', String(b.qr_payload))} className="btn-accent !py-2 !px-4 !text-xs w-full sm:w-auto shrink-0">
                    <ScanLine className="h-4 w-4" /> Scan Check-In
                  </button>
                )}
                {Boolean(b.qr_payload) && b.stay_status === 'CHECKED_IN' && (
                  <button onClick={() => openScanner('CHECK_OUT', String(b.qr_payload))} className="btn-primary !py-2 !px-4 !text-xs w-full sm:w-auto shrink-0">
                    <ScanLine className="h-4 w-4" /> Scan Check-Out
                  </button>
                )}
              </div>
            ))}
            {bookings.length === 0 && (
              <p className="py-10 text-center text-sm text-slate-400">No guest requests yet for your hotels.</p>
            )}
          </div>
        </div>
      )}

      {/* SCAN QR (IN / OUT) TAB */}
      {tab === 'scanner' && (
        <QrScannerPanel
          allowCheckOut
          defaultMode={scanMode}
          initialPayload={qrInput}
          autoStartCamera={autoCam}
          walletLabel="Hostel Wallet"
          onSuccess={() => {
            qc.invalidateQueries({ queryKey: ['partner-hotels'] });
            qc.invalidateQueries({ queryKey: ['wallet'] });
          }}
        />
      )}

      {/* NOTIFY GUESTS TAB */}
      {tab === 'notify' && (
        <div className="card-surface p-4 sm:p-6 space-y-4">
          <div className="flex items-start gap-2">
            <Bell className="h-5 w-5 text-orange-500 shrink-0 mt-0.5" />
            <h2 className="font-display text-lg sm:text-xl font-bold text-navy-900 dark:text-white leading-snug">
              Send Notification to Your Hotel Guests Only
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Delivered exclusively to guests who booked your selected hotel/hostel (saved in-app + Firebase push).
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-semibold text-slate-500">Hotel / Hostel</label>
              <select
                value={notifyHotelId || hotels[0]?.id || ''}
                onChange={(e) => {
                  setNotifyHotelId(e.target.value);
                  setNotifyGuestId('');
                }}
                className="input-field mt-1 text-xs"
              >
                {hotels.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-500">Recipient</label>
              <select value={notifyGuestId} onChange={(e) => setNotifyGuestId(e.target.value)} className="input-field mt-1 text-xs">
                <option value="">All Guests of This Hotel</option>
                {Array.from(
                  new Map(
                    bookings
                      .filter((b) => b.hotel_id === (notifyHotelId || hotels[0]?.id))
                      .map((b) => [String(b.user_id), String(b.guest_name)])
                  ).entries()
                ).map(([uid, gname]) => <option key={uid} value={uid}>{gname}</option>)}
              </select>
            </div>
          </div>
          <input value={notifyTitle} onChange={(e) => setNotifyTitle(e.target.value)} placeholder="Notification title (e.g. Breakfast Ready)" className="input-field text-sm" />
          <textarea rows={3} value={notifyMessage} onChange={(e) => setNotifyMessage(e.target.value)} placeholder="Write your message for your hotel guests..." className="input-field text-sm" />
          <button
            onClick={() => sendGuestAlert.mutate()}
            disabled={sendGuestAlert.isPending || !notifyTitle.trim() || !notifyMessage.trim() || hotels.length === 0}
            className="btn-accent w-full sm:w-auto"
          >
            <Send className="h-4 w-4" />
            {sendGuestAlert.isPending ? 'Sending...' : 'Send Notification'}
          </button>
        </div>
      )}
    </PartnerShell>
  );
}
