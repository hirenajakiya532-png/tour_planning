import { useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Search, Star, Clock, MapPin, ArrowLeft, Utensils } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatInrFromPaise } from '../lib/utils';
import { ReviewsSection } from '../components/reviews/ReviewsSection';

const CUISINES = ['All', 'Goan Seafood', 'Rajasthani Royal', 'Cafe & Himalayan', 'Kerala Coastal'];

export function RestaurantsPage() {
  const [params, setParams] = useSearchParams();
  const slug = params.get('slug');
  const [q, setQ] = useState('');
  const [cuisine, setCuisine] = useState('All');
  const [partySize, setPartySize] = useState(2);
  const [resTime, setResTime] = useState(new Date(Date.now() + 86400_000).toISOString().slice(0, 16));
  const { user, notify } = useAuth();

  const listQ = useQuery({
    queryKey: ['restaurants', q, cuisine],
    queryFn: () =>
      api.get<{ restaurants: Array<Record<string, unknown>>; foodOrderingNotice: string }>(
        `/restaurants?q=${encodeURIComponent(q)}&cuisine=${encodeURIComponent(cuisine)}`
      ),
  });

  const detailQ = useQuery({
    queryKey: ['restaurant-detail', slug],
    queryFn: () =>
      api.get<{ restaurant: Record<string, unknown>; menu: Array<Record<string, unknown>> }>(
        `/restaurants/${slug}`
      ),
    enabled: Boolean(slug),
  });

  const reserve = useMutation({
    mutationFn: () =>
      api.post<{ reservation: { reservation_code: string } }>('/restaurants/reserve', {
        restaurantId: String(detailQ.data!.restaurant.id),
        reservationTime: new Date(resTime).toISOString(),
        partySize,
      }),
    onSuccess: (res) => notify(`Table reserved! Code: ${res.reservation.reservation_code}`, 'success'),
    onError: (e) => notify(e instanceof ApiError ? e.message : 'Reservation failed', 'warning'),
  });

  if (slug && detailQ.data) {
    const r = detailQ.data.restaurant;
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <button onClick={() => setParams({})} className="btn-secondary !py-2 mb-6">
          <ArrowLeft className="h-4 w-4" /> Back to Dining
        </button>

        <div className="grid gap-8 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <img src={String(r.image_url)} alt={String(r.name)} className="h-56 sm:h-72 w-full rounded-3xl object-cover" />
            <h1 className="mt-5 font-display text-2xl sm:text-3xl font-extrabold text-navy-900 dark:text-white">{String(r.name)}</h1>
            <p className="mt-1 text-sm text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>{String(r.cuisine_type)}</span>
              <span className="flex items-center gap-1"><Clock className="h-4 w-4" /> {String(r.open_hours)}</span>
              <span className="font-bold text-emerald-600">{String(r.price_range)}</span>
            </p>

            <h2 className="mt-8 font-display text-xl font-bold text-navy-900 dark:text-white">Menu Highlights</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {detailQ.data.menu.map((item) => (
                <div key={String(item.id)} className="card-surface overflow-hidden flex gap-3 p-3">
                  <img src={String(item.image_url)} alt={String(item.item_name)} className="h-20 w-20 rounded-xl object-cover shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${item.is_veg ? 'bg-emerald-500' : 'bg-rose-500'}`} title={item.is_veg ? 'Veg' : 'Non-Veg'} />
                      <span className="text-xs font-bold text-navy-900 dark:text-sky-300">
                        {formatInrFromPaise(item.price_paise as number)}
                      </span>
                    </div>
                    <h3 className="mt-1 font-semibold text-sm text-navy-900 dark:text-white truncate">{String(item.item_name)}</h3>
                    <p className="text-xs text-slate-500 line-clamp-2">{String(item.description)}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="card-surface p-6 h-fit">
            <h3 className="font-display text-lg font-bold text-navy-900 dark:text-white flex items-center gap-2">
              <Utensils className="h-5 w-5 text-orange-500" /> Reserve a Table
            </h3>
            <p className="mt-1 text-xs text-slate-500">{String(r.address)}</p>
            <div className="mt-4 space-y-3">
              <div>
                <label className="text-xs font-semibold text-slate-500">Date & Time</label>
                <input type="datetime-local" value={resTime} onChange={(e) => setResTime(e.target.value)} className="input-field mt-1 text-xs" />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-500">Party Size</label>
                <input type="number" min={1} max={20} value={partySize} onChange={(e) => setPartySize(Number(e.target.value))} className="input-field mt-1" />
              </div>
              {user ? (
                <button onClick={() => reserve.mutate()} disabled={reserve.isPending} className="btn-accent w-full">
                  {reserve.isPending ? 'Reserving...' : 'Confirm Table Reservation'}
                </button>
              ) : (
                <Link to="/login" className="btn-primary w-full">Sign in to Reserve</Link>
              )}
              <p className="rounded-lg bg-slate-50 p-2.5 text-[11px] text-slate-500 dark:bg-navy-950">
                Table reservations only — dine-in payment at venue.
              </p>
            </div>
          </div>
        </div>

        <ReviewsSection
          targetType="RESTAURANT"
          targetId={String(r.id)}
          targetName={String(r.name)}
          invalidateKeys={[['restaurant-detail', slug], ['restaurants']]}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-orange-500">Food & Local Dining</span>
          <h1 className="mt-1 font-display text-3xl font-extrabold text-navy-900 dark:text-white">
            Restaurants & Table Reservations
          </h1>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search restaurant or city..." className="input-field !pl-9" />
        </div>
      </div>

      <div className="mt-6 flex flex-nowrap overflow-x-auto no-scrollbar gap-2 pb-1 sm:flex-wrap sm:overflow-visible">
        {CUISINES.map((c) => (
          <button
            key={c}
            onClick={() => setCuisine(c)}
            className={`shrink-0 whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold ${
              cuisine === c ? 'bg-navy-900 text-white dark:bg-sky-500 dark:text-navy-950' : 'border border-slate-200 bg-white dark:border-navy-700 dark:bg-navy-900'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {(listQ.data?.restaurants || []).map((r) => (
          <button key={String(r.id)} onClick={() => setParams({ slug: String(r.slug) })} className="card-surface overflow-hidden text-left group hover:-translate-y-1">
            <img src={String(r.image_url)} alt={String(r.name)} className="h-44 w-full object-cover group-hover:scale-105 transition-transform duration-500" />
            <div className="p-4">
              <h3 className="font-display font-bold text-navy-900 dark:text-white">{String(r.name)}</h3>
              <p className="mt-0.5 text-xs text-slate-500">{String(r.cuisine_type)}</p>
              <p className="mt-1 text-xs text-slate-400 flex items-center gap-1"><MapPin className="h-3 w-3" /> {String(r.city)} · {String(r.open_hours)}</p>
              <div className="mt-3 flex items-center justify-between text-xs font-semibold pt-2 border-t border-slate-100 dark:border-navy-800">
                <span className="text-emerald-600">{String(r.price_range)} · ₹{String(r.avg_cost_for_two)} for 2</span>
                <span className="flex items-center gap-1"><Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" /> {String(r.rating)}</span>
              </div>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
