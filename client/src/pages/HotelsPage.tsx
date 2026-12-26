import { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Search,
  MapPin,
  BedDouble,
  ShieldCheck,
  ArrowLeft,
  ArrowRight,
  Phone,
  Mail,
  Clock,
  Utensils,
  Check,
  SlidersHorizontal,
} from 'lucide-react';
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

function getScoreLabel(score: number): string {
  if (score >= 4.8) return 'Exceptional';
  if (score >= 4.4) return 'Excellent';
  if (score >= 4.0) return 'Very good';
  return 'Good';
}

function nightsBetween(checkIn: string, checkOut: string): number {
  const a = new Date(checkIn).getTime();
  const b = new Date(checkOut).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return 1;
  return Math.max(1, Math.round((b - a) / 86400_000));
}

export function HotelsPage() {
  const [params, setParams] = useSearchParams();
  const slug = params.get('slug');
  const [q, setQ] = useState(params.get('city') || '');
  const [sort, setSort] = useState('rating');
  const [checkIn, setCheckIn] = useState(addDaysIso(7));
  const [checkOut, setCheckOut] = useState(addDaysIso(9));
  const [guests, setGuests] = useState(2);
  const [activePhoto, setActivePhoto] = useState(0);
  const { user, notify } = useAuth();
  const qc = useQueryClient();

  useEffect(() => {
    setActivePhoto(0);
  }, [slug]);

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
      notify(`Confirmed ${res.booking.booking_code}. Stay Pass ${res.stayPass.pass_code} is ready.`, 'success');
    },
    onError: (err) => notify(err instanceof ApiError ? err.message : 'Booking failed', 'warning'),
  });

  // HOTEL DETAIL VIEW
  if (slug && detailQ.isLoading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-16 text-center text-sm text-slate-500">
        Loading property details…
      </div>
    );
  }

  if (slug && detailQ.data) {
    const { hotel, rooms, foodMenu = [] } = detailQ.data;
    const photos = hotel.photos?.length ? hotel.photos : [''];
    const currentPhoto = photos[Math.min(activePhoto, photos.length - 1)] || '';
    const nights = nightsBetween(checkIn, checkOut);
    const numRating = Number(hotel.rating || 4.5);

    return (
      <div className="mx-auto max-w-6xl px-4 py-8 sm:py-10 sm:px-6 lg:px-8 overflow-x-clip">
        <button
          onClick={() => setParams({})}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-navy-900 dark:text-slate-400 dark:hover:text-white mb-5 transition"
        >
          <ArrowLeft className="h-4 w-4" /> All hotels
        </button>

        {/* Hero Gallery + Summary */}
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden dark:border-navy-800 dark:bg-navy-900">
          <div className="relative aspect-[16/9] sm:aspect-[21/9] w-full overflow-hidden bg-slate-100 dark:bg-navy-950">
            <SmartImage
              src={currentPhoto}
              alt={hotel.name}
              location={hotel.city}
              category="hotel"
              className="h-full w-full object-cover"
            />
          </div>
          {photos.length > 1 && (
            <div className="flex gap-2 overflow-x-auto no-scrollbar border-b border-slate-100 bg-slate-50/70 p-3 dark:border-navy-800 dark:bg-navy-950/60">
              {photos.map((p, idx) => (
                <button
                  key={`${p}-${idx}`}
                  type="button"
                  onClick={() => setActivePhoto(idx)}
                  className={`relative h-16 w-24 shrink-0 overflow-hidden rounded-lg border-2 transition ${
                    idx === activePhoto ? 'border-navy-900 dark:border-sky-400' : 'border-transparent opacity-75 hover:opacity-100'
                  }`}
                >
                  <SmartImage src={p} alt={`${hotel.name} ${idx + 1}`} location={hotel.city} category="hotel" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}

          <div className="p-5 sm:p-8">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-semibold text-amber-600 dark:text-amber-400 tracking-wide">
                    {'★'.repeat(hotel.star_rating)}
                  </span>
                  <span>·</span>
                  <span>{hotel.star_rating}-star property</span>
                </div>
                <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-navy-900 dark:text-white">
                  {hotel.name}
                </h1>
                <p className="mt-1.5 flex items-start gap-1.5 text-sm text-slate-500 dark:text-slate-400">
                  <MapPin className="h-4 w-4 shrink-0 mt-0.5 text-slate-400" />
                  <span>{hotel.address}</span>
                </p>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <div className="text-left sm:text-right">
                  <div className="text-sm font-bold text-navy-900 dark:text-white">{getScoreLabel(numRating)}</div>
                  <div className="text-xs text-slate-500">{hotel.review_count} reviews</div>
                </div>
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-navy-900 font-display text-lg font-bold text-white tabular-nums dark:bg-sky-500 dark:text-navy-950">
                  {numRating.toFixed(1)}
                </div>
              </div>
            </div>

            <p className="mt-5 text-sm sm:text-[15px] leading-relaxed text-slate-600 dark:text-slate-300 max-w-3xl">
              {hotel.description}
            </p>

            {/* Key Info Strip */}
            <div className="mt-6 grid gap-4 border-y border-slate-100 py-4 text-xs sm:grid-cols-3 dark:border-navy-800">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-navy-800 dark:text-slate-300">
                  <Phone className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-400">Front desk</div>
                  {hotel.contact_phone ? (
                    <a href={`tel:${hotel.contact_phone}`} className="font-mono font-semibold text-navy-900 hover:underline dark:text-white">
                      {hotel.contact_phone}
                    </a>
                  ) : (
                    <span className="text-slate-500">Provided on booking</span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-navy-800 dark:text-slate-300">
                  <Mail className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-400">Email</div>
                  {hotel.contact_email ? (
                    <a href={`mailto:${hotel.contact_email}`} className="font-medium text-navy-900 hover:underline truncate block dark:text-white">
                      {hotel.contact_email}
                    </a>
                  ) : (
                    <span className="text-slate-500">Provided on booking</span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-navy-800 dark:text-slate-300">
                  <Clock className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-[11px] text-slate-400">Check-in / Check-out</div>
                  <div className="font-semibold text-navy-900 dark:text-white tabular-nums">
                    {hotel.check_in_time || '14:00'} — {hotel.check_out_time || '11:00'}
                  </div>
                </div>
              </div>
            </div>

            {/* Amenities */}
            <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-600 dark:text-slate-300">
              {hotel.amenities.map((a) => (
                <span key={a} className="inline-flex items-center gap-1.5">
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  {a}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Stay Date Toolbar */}
        <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-navy-800 dark:bg-navy-900">
          <div className="grid gap-3 grid-cols-1 sm:grid-cols-4 items-end">
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Check-in</label>
              <input type="date" value={checkIn} onChange={(e) => setCheckIn(e.target.value)} className="input-field mt-1 text-sm" />
            </div>
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Check-out</label>
              <input type="date" value={checkOut} onChange={(e) => setCheckOut(e.target.value)} className="input-field mt-1 text-sm" />
            </div>
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Guests</label>
              <input type="number" min={1} max={10} value={guests} onChange={(e) => setGuests(Math.max(1, Number(e.target.value) || 1))} className="input-field mt-1 text-sm" />
            </div>
            <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400 font-medium pb-2">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>{nights} night{nights > 1 ? 's' : ''} · Instant confirmation</span>
            </div>
          </div>
        </div>

        {/* Rooms List — Clean Horizontal Rows */}
        <section className="mt-8">
          <h2 className="font-display text-xl font-bold tracking-tight text-navy-900 dark:text-white">
            Available rooms
          </h2>
          <div className="mt-4 space-y-4">
            {rooms.map((r) => (
              <div
                key={r.id}
                className="flex flex-col sm:flex-row overflow-hidden rounded-2xl border border-slate-200 bg-white transition hover:border-slate-300 dark:border-navy-800 dark:bg-navy-900"
              >
                <div className="sm:w-64 shrink-0 aspect-[16/10] sm:aspect-auto bg-slate-100 dark:bg-navy-950">
                  <SmartImage src={r.photo_url} alt={r.room_type} location={hotel.city} category="hotel" className="h-full w-full object-cover" />
                </div>
                <div className="flex flex-1 flex-col justify-between p-5 gap-4 sm:flex-row sm:items-center">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-lg font-bold text-navy-900 dark:text-white">{r.room_type}</h3>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                          r.available_rooms > 0
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                        }`}
                      >
                        {r.available_rooms > 0 ? `${r.available_rooms} left` : 'Sold out'}
                      </span>
                    </div>
                    <p className="text-sm text-slate-500 dark:text-slate-400 max-w-xl">{r.description}</p>
                    <p className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 pt-1">
                      <BedDouble className="h-4 w-4 text-slate-400" /> Up to {r.max_guests} guests
                    </p>
                  </div>

                  <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 pt-3 sm:pt-0 border-t sm:border-t-0 border-slate-100 dark:border-navy-800 shrink-0">
                    <div className="text-left sm:text-right">
                      <div className="font-display text-2xl font-bold text-navy-900 dark:text-white tabular-nums">
                        {formatInrFromPaise(r.price_paise)}
                      </div>
                      <div className="text-[11px] text-slate-400">per night + 12% GST</div>
                    </div>
                    {user ? (
                      <button
                        onClick={() => bookMutation.mutate(r)}
                        disabled={r.available_rooms <= 0 || bookMutation.isPending}
                        className="btn-accent !py-2.5 !px-5 text-xs sm:text-sm whitespace-nowrap"
                      >
                        {bookMutation.isPending ? 'Booking…' : 'Reserve room'}
                      </button>
                    ) : (
                      <Link to="/login" className="btn-primary !py-2.5 !px-5 text-xs sm:text-sm whitespace-nowrap">
                        Sign in to book
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* In-House Dining Menu */}
        {foodMenu.length > 0 && (
          <section className="mt-8 rounded-2xl border border-slate-200 bg-white overflow-hidden dark:border-navy-800 dark:bg-navy-900">
            <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4 sm:px-7 dark:border-navy-800">
              <Utensils className="h-4 w-4 text-slate-500" />
              <h2 className="font-display text-lg font-bold text-navy-900 dark:text-white">In-house dining menu</h2>
            </div>
            <div className="divide-y divide-slate-100 sm:divide-y-0 sm:grid sm:grid-cols-2 lg:grid-cols-3 dark:divide-navy-800">
              {foodMenu.map((item) => {
                const isVeg = Boolean(item.is_veg);
                return (
                  <div
                    key={String(item.id)}
                    className="flex items-center justify-between gap-3 px-5 py-3.5 sm:border-b sm:border-r border-slate-100 dark:border-navy-800"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-sm border ${
                          isVeg ? 'border-emerald-600' : 'border-rose-600'
                        }`}
                        title={isVeg ? 'Vegetarian' : 'Non-Vegetarian'}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${isVeg ? 'bg-emerald-600' : 'bg-rose-600'}`} />
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-navy-900 dark:text-white truncate">{String(item.item_name)}</div>
                        <div className="text-[11px] text-slate-400">{String(item.category)}</div>
                      </div>
                    </div>
                    <span className="text-sm font-semibold text-navy-900 dark:text-slate-200 tabular-nums shrink-0">
                      {formatInrFromPaise(item.price_paise as number)}
                    </span>
                  </div>
                );
              })}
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

  // HOTEL LIST VIEW
  const hotels = listQ.data?.hotels || [];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:py-10 sm:px-6 lg:px-8 overflow-x-clip">
      {/* Refined Page Header */}
      <div className="border-b border-slate-200 pb-6 dark:border-navy-800">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Stays &amp; Hospitality
            </p>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-navy-900 dark:text-white">
              Hotels &amp; verified stays
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {hotels.length} {hotels.length === 1 ? 'property' : 'properties'} available with instant digital check-in passes.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 w-full lg:w-auto">
            <div className="relative flex-1 sm:w-72">
              <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search city or hotel name"
                className="input-field !pl-10 text-sm"
              />
            </div>
            <div className="relative w-full sm:w-48">
              <SlidersHorizontal className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                className="input-field !pl-9 text-sm w-full"
              >
                <option value="rating">Newest &amp; top rated</option>
                <option value="price_asc">Price: low to high</option>
                <option value="price_desc">Price: high to low</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Cards Grid */}
      {hotels.length === 0 && !listQ.isLoading ? (
        <div className="mt-10 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center dark:border-navy-700 dark:bg-navy-900">
          <p className="text-base font-semibold text-navy-900 dark:text-white">No hotels match your search</p>
          <p className="mt-1 text-sm text-slate-500">Try a different city or clear your search filter.</p>
          {q && (
            <button onClick={() => setQ('')} className="btn-secondary mt-4 !py-2 text-xs">
              Clear search
            </button>
          )}
        </div>
      ) : (
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {hotels.map((h) => {
            const extraAmenities = Math.max(0, (h.amenities || []).length - 3);
            return (
              <button
                key={h.id}
                onClick={() => setParams({ slug: h.slug })}
                className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-left transition-all hover:border-slate-300 hover:shadow-card dark:border-navy-800 dark:bg-navy-900"
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100 dark:bg-navy-950">
                  <SmartImage
                    src={h.photos?.[0]}
                    alt={h.name}
                    location={h.city}
                    category="hotel"
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                  <span className="absolute right-3 top-3 inline-flex items-center rounded-lg bg-navy-900/90 px-2.5 py-1 text-xs font-bold text-white backdrop-blur-sm tabular-nums">
                    {Number(h.rating).toFixed(1)}
                  </span>
                </div>

                <div className="flex flex-1 flex-col justify-between p-5">
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1 truncate">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        {h.city}
                      </span>
                      <span className="text-amber-600 dark:text-amber-400 shrink-0 font-medium">
                        {'★'.repeat(h.star_rating)}
                      </span>
                    </div>
                    <h3 className="mt-1.5 font-display text-lg font-bold leading-snug text-navy-900 group-hover:text-sky-700 dark:text-white dark:group-hover:text-sky-400 transition-colors">
                      {h.name}
                    </h3>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {(h.amenities || []).slice(0, 3).map((a) => (
                        <span
                          key={a}
                          className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-navy-800 dark:text-slate-300"
                        >
                          {a}
                        </span>
                      ))}
                      {extraAmenities > 0 && (
                        <span className="rounded-md px-1.5 py-0.5 text-[11px] text-slate-400">
                          +{extraAmenities} more
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-5 flex items-end justify-between border-t border-slate-100 pt-4 dark:border-navy-800">
                    <div>
                      <div className="text-[11px] text-slate-400">Starting per night</div>
                      <div className="font-display text-xl font-bold text-navy-900 dark:text-white tabular-nums">
                        {formatInrFromPaise(h.min_price_paise)}
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-navy-900 group-hover:text-orange-600 dark:text-sky-300 transition-colors">
                      View stay <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
