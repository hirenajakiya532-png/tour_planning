import { useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Search, Star, MapPin, BedDouble, ShieldCheck, ArrowLeft, Phone, Mail, Clock, Utensils } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { addDaysIso, formatInrFromPaise, generateIdempotencyKey } from '../lib/utils';
import { ReviewsSection } from '../components/reviews/ReviewsSection';
import { SmartImage } from '../components/ui/SmartImage';

interface Hotel {
  id: string;
  slug: string;
  name: string;
  city: string;
  address: string;
  description: string;
  star_rating: number;
  rating: string;
  review_count: number;
  min_price_paise: number;
  amenities: string[];
  photos: string[];
  contact_phone?: string | null;
  contact_email?: string | null;
  check_in_time?: string | null;
  check_out_time?: string | null;
}

interface Room {
  id: string;
  room_type: string;
  description: string;
  price_paise: number;
  max_guests: number;
  total_inventory: number;
  available_rooms: number;
  photo_url: string;
}

export function HotelsPage() {
  const [params, setParams] = useSearchParams();
  const slug = params.get('slug');
  const [q, setQ] = useState(params.get('city') || '');
  const [sort, setSort] = useState('rating');
  const [checkIn, setCheckIn] = useState(addDaysIso(7));
  const [checkOut, setCheckOut] = useState(addDaysIso(9));
  const [guests, setGuests] = useState(2);
  const { user, notify } = useAuth();
  const qc = useQueryClient();

  const listQ = useQuery({
    queryKey: ['hotels', q, sort],
    queryFn: () =>
      api.get<{ hotels: Hotel[]; dataSourceNotice: string }>(
        `/hotels?q=${encodeURIComponent(q)}&sort=${sort}`
      ),
    refetchOnMount: 'always',
  });

  const detailQ = useQuery({
    queryKey: ['hotel-detail', slug, checkIn, checkOut],
    queryFn: () =>
      api.get<{ hotel: Hotel; rooms: Room[]; foodMenu?: Array<Record<string, unknown>> }>(
        `/hotels/${slug}?checkIn=${checkIn}&checkOut=${checkOut}`
      ),
    enabled: Boolean(slug),
  });

  const bookMutation = useMutation({
    mutationFn: (room: Room) =>
      api.post<{ booking: { booking_code: string; total_paise: number }; stayPass: { pass_code: string } }>(
        '/hotels/book',
        {
          hotelId: detailQ.data!.hotel.id,
          roomId: room.id,
          checkInDate: checkIn,
          checkOutDate: checkOut,
          guests,
          roomsCount: 1,
          idempotencyKey: generateIdempotencyKey('hotel'),
        }
      ),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['hotel-detail', slug] });
      notify(`Confirmed ${res.booking.booking_code}! Stay Pass ${res.stayPass.pass_code} ready.`, 'success');
    },
    onError: (err) => notify(err instanceof ApiError ? err.message : 'Booking failed', 'warning'),
  });

  if (slug && detailQ.data) {
    const { hotel, rooms, foodMenu = [] } = detailQ.data;
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <button onClick={() => setParams({})} className="btn-secondary !py-2 mb-6">
          <ArrowLeft className="h-4 w-4" /> Back to Hotels
        </button>

        <div className="card-surface overflow-hidden">
          <SmartImage src={hotel.photos?.[0]} alt={hotel.name} location={hotel.city} category="hotel" className="h-56 sm:h-72 w-full object-cover" />
          {(hotel.photos || []).length > 1 && (
            <div className="flex gap-2 overflow-x-auto p-3 bg-slate-50 dark:bg-navy-950">
              {hotel.photos.map((p, idx) => (
                <img key={`${p}-${idx}`} src={p} alt={`${hotel.name} ${idx + 1}`} className="h-20 w-32 rounded-xl object-cover shrink-0 border border-slate-200 dark:border-navy-700" />
              ))}
            </div>
          )}
          <div className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-amber-500 text-sm font-bold">{'★'.repeat(hotel.star_rating)} Luxury Stay</div>
                <h1 className="mt-1 font-display text-3xl font-extrabold text-navy-900 dark:text-white">{hotel.name}</h1>
                <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-500">
                  <MapPin className="h-4 w-4 text-orange-500" /> {hotel.address}
                </p>
              </div>
              <div className="rounded-xl bg-sky-50 px-4 py-2 text-right dark:bg-navy-800">
                <div className="text-xs text-slate-500">Guest Rating</div>
                <div className="font-display text-xl font-extrabold text-navy-900 dark:text-white flex items-center gap-1">
                  <Star className="h-5 w-5 fill-amber-400 text-amber-400" /> {hotel.rating}
                </div>
              </div>
            </div>
            <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">{hotel.description}</p>
            <div className="mt-5 grid gap-3 rounded-2xl border border-slate-100 bg-slate-50 p-4 text-xs sm:grid-cols-3 dark:border-navy-800 dark:bg-navy-950/70">
              <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                <Phone className="h-4 w-4 text-emerald-500 shrink-0" />
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-400">Contact Phone</div>
                  {hotel.contact_phone ? (
                    <a href={`tel:${hotel.contact_phone}`} className="font-mono font-bold text-sky-600 hover:underline">
                      {hotel.contact_phone}
                    </a>
                  ) : (
                    <span className="text-slate-400">Available after booking</span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                <Mail className="h-4 w-4 text-sky-500 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Contact Email</div>
                  {hotel.contact_email ? (
                    <a href={`mailto:${hotel.contact_email}`} className="font-semibold text-sky-600 hover:underline truncate block">
                      {hotel.contact_email}
                    </a>
                  ) : (
                    <span className="text-slate-400">Available after booking</span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                <Clock className="h-4 w-4 text-orange-500 shrink-0" />
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-400">Check-In / Out</div>
                  <span className="font-bold">
                    {hotel.check_in_time || '14:00'} / {hotel.check_out_time || '11:00'}
                  </span>
                </div>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {hotel.amenities.map((a) => (
                <span key={a} className="rounded-full border border-slate-200 px-3 py-1 text-xs font-medium dark:border-navy-700">
                  {a}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Date Picker */}
        <div className="mt-6 card-surface p-5 grid gap-3 sm:grid-cols-4 items-end">
          <div>
            <label className="text-xs font-semibold text-slate-500">Check-in</label>
            <input type="date" value={checkIn} onChange={(e) => setCheckIn(e.target.value)} className="input-field mt-1" />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-500">Check-out</label>
            <input type="date" value={checkOut} onChange={(e) => setCheckOut(e.target.value)} className="input-field mt-1" />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-500">Guests</label>
            <input type="number" min={1} max={10} value={guests} onChange={(e) => setGuests(Number(e.target.value))} className="input-field mt-1" />
          </div>
          <div className="text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5 font-medium pb-2">
            <ShieldCheck className="h-4 w-4" /> Real-time row-locked availability
          </div>
        </div>

        {/* Rooms */}
        <h2 className="mt-8 font-display text-xl font-bold text-navy-900 dark:text-white">Available Rooms & Stays</h2>
        <div className="mt-4 grid gap-5 md:grid-cols-2">
          {rooms.map((r) => (
            <div key={r.id} className="card-surface overflow-hidden flex flex-col">
              <img src={r.photo_url} alt={r.room_type} className="h-44 w-full object-cover" />
              <div className="p-5 flex-1 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display font-bold text-lg text-navy-900 dark:text-white">{r.room_type}</h3>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${r.available_rooms > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                      {r.available_rooms} / {r.total_inventory} left
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{r.description}</p>
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-1">
                    <BedDouble className="h-4 w-4 text-sky-500" /> Max {r.max_guests} guests
                  </p>
                </div>
                <div className="mt-4 pt-4 border-t border-slate-100 dark:border-navy-800 flex items-center justify-between">
                  <div>
                    <div className="font-display text-xl font-extrabold text-navy-900 dark:text-white">
                      {formatInrFromPaise(r.price_paise)}
                    </div>
                    <div className="text-[11px] text-slate-400">+ 12% GST per night</div>
                  </div>
                  {user ? (
                    <button
                      onClick={() => bookMutation.mutate(r)}
                      disabled={r.available_rooms <= 0 || bookMutation.isPending}
                      className="btn-accent"
                    >
                      {bookMutation.isPending ? 'Booking...' : 'Book w/ Wallet'}
                    </button>
                  ) : (
                    <Link to="/login" className="btn-primary !py-2">Sign in</Link>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Hotel In-House Food Menu */}
        {foodMenu.length > 0 && (
          <section className="mt-10 card-surface p-6">
            <h2 className="font-display text-xl font-bold text-navy-900 dark:text-white flex items-center gap-2 mb-4">
              <Utensils className="h-5 w-5 text-orange-500" /> In-House Food Menu
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {foodMenu.map((item) => (
                <div key={String(item.id)} className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 px-4 py-3 text-sm dark:border-navy-800 dark:bg-navy-950/60">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`h-3 w-3 rounded-full shrink-0 ${item.is_veg ? 'bg-emerald-500' : 'bg-rose-500'}`}
                      title={item.is_veg ? 'Vegetarian' : 'Non-Vegetarian'}
                    />
                    <div className="min-w-0">
                      <div className="font-semibold text-navy-900 dark:text-white truncate">{String(item.item_name)}</div>
                      <div className="text-[11px] text-slate-500">{String(item.category)}</div>
                    </div>
                  </div>
                  <div className="font-display font-bold text-navy-900 dark:text-sky-300 shrink-0">
                    {formatInrFromPaise(item.price_paise as number)}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <ReviewsSection
          targetType="HOTEL"
          targetId={hotel.id}
          targetName={hotel.name}
          invalidateKeys={[['hotel-detail', slug], ['hotels']]}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-orange-500">Double-Booking Protected</span>
          <h1 className="mt-1 font-display text-3xl font-extrabold text-navy-900 dark:text-white">
            Hotels & Verified Stays
          </h1>
        </div>
        <div className="flex flex-col gap-2 w-full sm:flex-row sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search hotel or city..." className="input-field !pl-9" />
          </div>
          <select value={sort} onChange={(e) => setSort(e.target.value)} className="input-field w-full sm:w-40">
            <option value="rating">Top Rated</option>
            <option value="price_asc">Price: Low → High</option>
            <option value="price_desc">Price: High → Low</option>
          </select>
        </div>
      </div>

      <div className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {(listQ.data?.hotels || []).map((h) => (
          <button key={h.id} onClick={() => setParams({ slug: h.slug })} className="card-surface overflow-hidden text-left group hover:-translate-y-1">
            <div className="relative h-52 overflow-hidden">
              <SmartImage src={h.photos?.[0]} alt={h.name} location={h.city} category="hotel" className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-500" />
              <span className="absolute top-3 right-3 rounded-full bg-white/95 px-2.5 py-1 text-xs font-bold text-navy-900 flex items-center gap-1">
                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" /> {h.rating}
              </span>
            </div>
            <div className="p-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display font-bold text-lg text-navy-900 dark:text-white">{h.name}</h3>
                <span className="text-xs text-amber-500 font-bold">{'★'.repeat(h.star_rating)}</span>
              </div>
              <p className="mt-1 text-xs text-slate-500 flex items-center gap-1"><MapPin className="h-3.5 w-3.5 text-orange-500" /> {h.city}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {h.amenities.slice(0, 3).map((a) => (
                  <span key={a} className="rounded bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700 dark:bg-navy-800 dark:text-sky-300">
                    {a}
                  </span>
                ))}
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-navy-800 flex items-center justify-between">
                <span className="text-xs text-slate-400">From / night</span>
                <span className="font-display text-lg font-extrabold text-navy-900 dark:text-white">
                  {formatInrFromPaise(h.min_price_paise)}
                </span>
              </div>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
