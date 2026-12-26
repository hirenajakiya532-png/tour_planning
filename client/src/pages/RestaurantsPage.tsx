import { useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Search, Clock, MapPin, ArrowLeft, ArrowRight, Utensils, Calendar } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatInrFromPaise } from '../lib/utils';
import { ReviewsSection } from '../components/reviews/ReviewsSection';
import { SmartImage } from '../components/ui/SmartImage';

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
    refetchOnMount: 'always',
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

  // RESTAURANT DETAIL VIEW
  if (slug && detailQ.isLoading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-16 text-center text-sm text-slate-500">
        Loading restaurant &amp; menu…
      </div>
    );
  }

  if (slug && detailQ.data) {
    const r = detailQ.data.restaurant;
    const menu = detailQ.data.menu || [];

    return (
      <div className="mx-auto max-w-6xl px-4 py-8 sm:py-10 sm:px-6 lg:px-8 overflow-x-clip">
        <button
          onClick={() => setParams({})}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-navy-900 dark:text-slate-400 dark:hover:text-white mb-5 transition"
        >
          <ArrowLeft className="h-4 w-4" /> All restaurants
        </button>

        <div className="grid gap-8 lg:grid-cols-3 items-start">
          <div className="lg:col-span-2 space-y-8 min-w-0">
            {/* Hero Card */}
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-navy-800 dark:bg-navy-900">
              <div className="relative aspect-[16/9] sm:aspect-[21/10] w-full overflow-hidden bg-slate-100 dark:bg-navy-950">
                <SmartImage
                  src={String(r.image_url || '')}
                  alt={String(r.name)}
                  location={String(r.city || r.name)}
                  category="food"
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="p-5 sm:p-7">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
                      <span>{String(r.cuisine_type)}</span>
                      <span>·</span>
                      <span className="text-emerald-700 dark:text-emerald-400 font-semibold">{String(r.price_range)}</span>
                      {Boolean(r.avg_cost_for_two) && (
                        <>
                          <span>·</span>
                          <span>₹{String(r.avg_cost_for_two)} for two</span>
                        </>
                      )}
                    </div>
                    <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-navy-900 dark:text-white">
                      {String(r.name)}
                    </h1>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="h-4 w-4 text-slate-400 shrink-0" />
                        {String(r.address)}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="h-4 w-4 text-slate-400 shrink-0" />
                        {String(r.open_hours)}
                      </span>
                    </div>
                  </div>
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-navy-900 font-display text-lg font-bold text-white tabular-nums dark:bg-sky-500 dark:text-navy-950">
                    {Number(r.rating || 4.5).toFixed(1)}
                  </div>
                </div>
              </div>
            </div>

            {/* Menu Section */}
            <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden dark:border-navy-800 dark:bg-navy-900">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-7 dark:border-navy-800">
                <h2 className="font-display text-lg font-bold text-navy-900 dark:text-white">
                  Menu highlights
                </h2>
                <span className="text-xs text-slate-400">{menu.length} items</span>
              </div>
              {menu.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-400">Menu details coming soon.</div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-navy-800">
                  {menu.map((item) => {
                    const isVeg = Boolean(item.is_veg);
                    return (
                      <div key={String(item.id)} className="flex gap-4 p-4 sm:p-5 items-start">
                        <div className="h-20 w-20 sm:h-24 sm:w-24 shrink-0 overflow-hidden rounded-xl bg-slate-100 dark:bg-navy-950">
                          <SmartImage
                            src={String(item.image_url || '')}
                            alt={String(item.item_name)}
                            location={String(r.city)}
                            category="food"
                            className="h-full w-full object-cover"
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-sm border ${
                                  isVeg ? 'border-emerald-600' : 'border-rose-600'
                                }`}
                                title={isVeg ? 'Vegetarian' : 'Non-Vegetarian'}
                              >
                                <span className={`h-1.5 w-1.5 rounded-full ${isVeg ? 'bg-emerald-600' : 'bg-rose-600'}`} />
                              </span>
                              <h3 className="text-sm sm:text-base font-semibold text-navy-900 dark:text-white truncate">
                                {String(item.item_name)}
                              </h3>
                            </div>
                            <span className="text-sm font-bold text-navy-900 dark:text-white tabular-nums shrink-0">
                              {formatInrFromPaise(item.price_paise as number)}
                            </span>
                          </div>
                          {Boolean(item.category) && (
                            <div className="mt-0.5 text-[11px] font-medium text-slate-400">
                              {String(item.category)}
                            </div>
                          )}
                          <p className="mt-1.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                            {String(item.description || '')}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Sticky Reservation Card */}
          <aside className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 lg:sticky lg:top-20 space-y-4 dark:border-navy-800 dark:bg-navy-900">
            <div className="flex items-center gap-2">
              <Utensils className="h-4 w-4 text-slate-500" />
              <h3 className="font-display text-lg font-bold text-navy-900 dark:text-white">
                Reserve a table
              </h3>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">{String(r.address)}</p>

            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-navy-800">
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 flex items-center gap-1">
                  <Calendar className="h-3 w-3" /> Date &amp; Time
                </label>
                <input
                  type="datetime-local"
                  value={resTime}
                  onChange={(e) => setResTime(e.target.value)}
                  className="input-field mt-1 text-sm"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Party Size
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={partySize}
                  onChange={(e) => setPartySize(Math.max(1, Number(e.target.value) || 1))}
                  className="input-field mt-1 text-sm"
                />
              </div>
            </div>

            {user ? (
              <button
                onClick={() => reserve.mutate()}
                disabled={reserve.isPending}
                className="btn-accent w-full !py-3"
              >
                {reserve.isPending ? 'Reserving…' : 'Confirm reservation'}
              </button>
            ) : (
              <Link to="/login" className="btn-primary w-full !py-3">
                Sign in to reserve
              </Link>
            )}
            <p className="text-[11px] text-slate-400 text-center">
              No prepayment required — pay directly at the restaurant.
            </p>
          </aside>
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

  // RESTAURANT LIST VIEW
  const restaurants = listQ.data?.restaurants || [];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:py-10 sm:px-6 lg:px-8 overflow-x-clip">
      {/* Refined Header */}
      <div className="border-b border-slate-200 pb-6 dark:border-navy-800">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Local Dining
            </p>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-navy-900 dark:text-white">
              Restaurants &amp; table reservations
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {restaurants.length} curated dining {restaurants.length === 1 ? 'spot' : 'spots'} with menus and instant table booking.
            </p>
          </div>

          <div className="relative w-full lg:w-80">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search restaurant, cuisine, or city"
              className="input-field !pl-10 text-sm"
            />
          </div>
        </div>

        {/* Clean Cuisine Filter Tabs */}
        <div className="mt-5 flex flex-nowrap overflow-x-auto no-scrollbar gap-2 pb-1 sm:flex-wrap sm:overflow-visible">
          {CUISINES.map((c) => {
            const active = cuisine === c;
            return (
              <button
                key={c}
                onClick={() => setCuisine(c)}
                className={`shrink-0 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-navy-900 text-white dark:bg-sky-500 dark:text-navy-950'
                    : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-400 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-300'
                }`}
              >
                {c}
              </button>
            );
          })}
        </div>
      </div>

      {/* Cards Grid */}
      {restaurants.length === 0 && !listQ.isLoading ? (
        <div className="mt-10 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center dark:border-navy-700 dark:bg-navy-900">
          <p className="text-base font-semibold text-navy-900 dark:text-white">No restaurants found</p>
          <p className="mt-1 text-sm text-slate-500">Try another cuisine filter or clear your search.</p>
          <button
            onClick={() => {
              setQ('');
              setCuisine('All');
            }}
            className="btn-secondary mt-4 !py-2 text-xs"
          >
            Show all restaurants
          </button>
        </div>
      ) : (
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {restaurants.map((r) => (
            <button
              key={String(r.id)}
              onClick={() => setParams({ slug: String(r.slug) })}
              className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-left transition-all hover:border-slate-300 hover:shadow-card dark:border-navy-800 dark:bg-navy-900"
            >
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100 dark:bg-navy-950">
                <SmartImage
                  src={String(r.image_url || '')}
                  alt={String(r.name)}
                  location={String(r.city || r.name)}
                  category="food"
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                />
                <span className="absolute right-3 top-3 inline-flex items-center rounded-lg bg-navy-900/90 px-2 py-0.5 text-xs font-bold text-white backdrop-blur-sm tabular-nums">
                  {Number(r.rating || 4.5).toFixed(1)}
                </span>
              </div>

              <div className="flex flex-1 flex-col justify-between p-4">
                <div>
                  <div className="text-[11px] font-medium text-slate-400">
                    {String(r.cuisine_type)}
                  </div>
                  <h3 className="mt-0.5 font-display text-base font-bold leading-snug text-navy-900 group-hover:text-sky-700 dark:text-white dark:group-hover:text-sky-400 transition-colors">
                    {String(r.name)}
                  </h3>
                  <div className="mt-2 space-y-1 text-xs text-slate-500">
                    <p className="flex items-center gap-1.5 truncate">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      {String(r.city)}
                    </p>
                    <p className="flex items-center gap-1.5 truncate">
                      <Clock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      {String(r.open_hours)}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-navy-800">
                  <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">{String(r.price_range)}</span>
                    <span className="text-slate-400"> · ₹{String(r.avg_cost_for_two)} for 2</span>
                  </div>
                  <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-navy-900 group-hover:text-orange-600 dark:text-sky-300 transition-colors">
                    Menu <ArrowRight className="h-3 w-3" />
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
