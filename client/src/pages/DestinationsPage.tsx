import { useEffect, useRef, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Search, MapPin, Star, Clock, Ticket, ArrowLeft, Compass } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatInr, formatInrFromPaise, addDaysIso } from '../lib/utils';
import { RouteMap } from '../components/maps/RouteMap';
import { SmartImage } from '../components/ui/SmartImage';

const CATEGORIES = ['All', 'Beach', 'Heritage', 'Mountains', 'Nature', 'Luxury', 'Spiritual', 'Adventure'];

export function DestinationsPage() {
  const [params, setParams] = useSearchParams();
  const selectedSlug = params.get('slug');
  const [q, setQ] = useState(params.get('q') || '');
  const [category, setCategory] = useState('All');
  const { user, notify } = useAuth();
  const lastNotifiedEmptyRef = useRef<string>('');

  useEffect(() => {
    const paramQ = params.get('q');
    if (paramQ !== null && paramQ !== q && !selectedSlug) {
      setQ(paramQ);
    }
  }, [params, selectedSlug]);

  const listQ = useQuery({
    queryKey: ['destinations', q, category],
    queryFn: () =>
      api.get<{ destinations: Array<Record<string, unknown>> }>(
        `/destinations?q=${encodeURIComponent(q)}&category=${encodeURIComponent(category)}`
      ),
  });

  useEffect(() => {
    if (selectedSlug || listQ.isLoading || !listQ.isFetched) return;
    const results = listQ.data?.destinations || [];
    const term = q.trim();
    const key = `${term.toLowerCase()}|${category}`;

    if (results.length === 0 && (term || category !== 'All')) {
      const timer = setTimeout(() => {
        if (lastNotifiedEmptyRef.current !== key) {
          lastNotifiedEmptyRef.current = key;
          notify(
            `Sorry! "${term || category}" is not available in Explore Destinations yet.`,
            'warning'
          );
        }
      }, 450);
      return () => clearTimeout(timer);
    }
    if (results.length > 0) {
      lastNotifiedEmptyRef.current = '';
    }
  }, [q, category, selectedSlug, listQ.isLoading, listQ.isFetched, listQ.data, notify]);

  const detailQ = useQuery({
    queryKey: ['destination-detail', selectedSlug],
    queryFn: () =>
      api.get<{
        destination: Record<string, unknown>;
        attractions: Array<Record<string, unknown>>;
        hotels: Array<Record<string, unknown>>;
        tours: Array<Record<string, unknown>>;
      }>(`/destinations/${selectedSlug}`),
    enabled: Boolean(selectedSlug),
  });

  const buyPass = useMutation({
    mutationFn: (attr: Record<string, unknown>) =>
      api.post('/passes/purchase', {
        passType: 'ATTRACTION_ENTRY',
        title: String(attr.name),
        locationName: String(detailQ.data?.destination.name || ''),
        validFrom: addDaysIso(0),
        validDays: 1,
        attractionId: String(attr.id),
      }),
    onSuccess: () => notify('Attraction Entry Pass issued! View QR code under Passes.', 'success'),
    onError: (err) => notify(err instanceof ApiError ? err.message : 'Pass purchase failed.', 'warning'),
  });

  if (selectedSlug && detailQ.data) {
    const dest = detailQ.data.destination;
    const attractions = detailQ.data.attractions;
    const mapPts = [
      {
        id: String(dest.id),
        label: String(dest.name),
        subtitle: String(dest.city),
        lat: Number(dest.latitude),
        lng: Number(dest.longitude),
      },
      ...attractions.map((a) => ({
        id: String(a.id),
        label: String(a.name),
        subtitle: String(a.category),
        lat: Number(a.latitude),
        lng: Number(a.longitude),
      })),
    ];

    return (
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <button onClick={() => setParams({})} className="btn-secondary !py-2 mb-6">
          <ArrowLeft className="h-4 w-4" /> Back to Destinations
        </button>

        <div className="grid gap-8 lg:grid-cols-5">
          <div className="lg:col-span-3">
            <img
              src={String(dest.image_url)}
              alt={String(dest.name)}
              className="h-56 sm:h-80 w-full rounded-3xl object-cover shadow-card"
            />
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <span className="rounded-full bg-navy-900 px-3 py-1 text-xs font-bold text-white">
                {String(dest.category)}
              </span>
              <span className="flex items-center gap-1 text-sm font-bold">
                <Star className="h-4 w-4 fill-amber-400 text-amber-400" /> {String(dest.rating)} ({String(dest.review_count)} reviews)
              </span>
              <span className="text-xs text-slate-500">Best Season: <strong>{String(dest.best_season)}</strong></span>
            </div>
            <h1 className="mt-3 font-display text-3xl font-extrabold text-navy-900 dark:text-white">
              {String(dest.name)}
            </h1>
            <p className="mt-2 text-slate-600 dark:text-slate-300 leading-relaxed">{String(dest.description)}</p>

            <h2 className="mt-8 font-display text-xl font-bold text-navy-900 dark:text-white">
              Top Attractions & Entry Passes
            </h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {attractions.map((a) => (
                <div key={String(a.id)} className="card-surface overflow-hidden">
                  <img src={String(a.image_url)} alt={String(a.name)} className="h-36 w-full object-cover" />
                  <div className="p-4">
                    <h3 className="font-display font-bold text-navy-900 dark:text-white">{String(a.name)}</h3>
                    <p className="mt-1 text-xs text-slate-500 line-clamp-2">{String(a.description)}</p>
                    <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
                      <Clock className="h-3.5 w-3.5" /> {String(a.open_hours)}
                    </div>
                    <div className="mt-3 flex items-center justify-between pt-3 border-t border-slate-100 dark:border-navy-800">
                      <span className="font-bold text-navy-900 dark:text-sky-300">
                        {Number(a.entry_fee_paise) > 0 ? formatInrFromPaise(a.entry_fee_paise as number) : 'Free Entry'}
                      </span>
                      {user ? (
                        <button
                          onClick={() => buyPass.mutate(a)}
                          disabled={buyPass.isPending}
                          className="btn-accent !py-1.5 !px-3 !text-xs"
                        >
                          <Ticket className="h-3.5 w-3.5" /> Buy QR Pass
                        </button>
                      ) : (
                        <Link to="/login" className="text-xs font-bold text-sky-600 hover:underline">Sign in to book</Link>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-2 space-y-6">
            <div className="card-surface p-4">
              <h3 className="font-display font-bold text-navy-900 dark:text-white mb-3">Interactive Map</h3>
              <RouteMap points={mapPts} height="340px" />
            </div>
            <div className="card-surface p-5">
              <h3 className="font-display font-bold text-navy-900 dark:text-white">Quick Trip Actions</h3>
              <p className="mt-1 text-xs text-slate-500">Avg budget per traveler: <strong>{formatInr(dest.avg_budget_inr as number)}</strong></p>
              <div className="mt-4 flex flex-col gap-2">
                <Link to="/planner" className="btn-primary w-full">Add to Custom Itinerary</Link>
                <Link to={`/hotels?city=${encodeURIComponent(String(dest.city))}`} className="btn-secondary w-full">
                  Find Hotels in {String(dest.city)}
                </Link>
                <Link to="/tours" className="btn-secondary w-full">Browse Tour Packages</Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const destinations = listQ.data?.destinations || [];
  const allMapPts = destinations.map((d) => ({
    id: String(d.id),
    label: String(d.name),
    subtitle: `${String(d.city)}, ${String(d.state)}`,
    lat: Number(d.latitude),
    lng: Number(d.longitude),
  }));

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-orange-500">Discover India</span>
          <h1 className="mt-1 font-display text-3xl font-extrabold text-navy-900 dark:text-white">
            Explore Destinations
          </h1>
        </div>
        <div className="relative w-full md:w-80">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search city, state, theme..."
            className="input-field !pl-10"
          />
        </div>
      </div>

      <div className="mt-6 flex flex-wrap gap-2">
        {CATEGORIES.map((c) => (
          <button
            key={c}
            onClick={() => setCategory(c)}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${
              category === c
                ? 'bg-navy-900 text-white dark:bg-sky-500 dark:text-navy-950'
                : 'border border-slate-200 bg-white text-slate-600 hover:border-sky-400 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-300'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      {!listQ.isLoading && destinations.length === 0 && (
        <div className="mt-8 card-surface p-8 sm:p-12 text-center max-w-2xl mx-auto border-amber-200 dark:border-amber-900/60">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-500 dark:bg-amber-950/50 dark:text-amber-400">
            <Compass className="h-7 w-7" />
          </span>
          <h2 className="mt-4 font-display text-2xl font-extrabold text-navy-900 dark:text-white">
            Sorry! Place Not Available
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            Sorry, we couldn&apos;t find{' '}
            <strong className="text-navy-900 dark:text-white">
              &ldquo;{q.trim() || category}&rdquo;
            </strong>{' '}
            in Explore Destinations right now. Try another city name or browse our available hotels and tour packages.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setQ('');
                setCategory('All');
                setParams({});
              }}
              className="btn-accent !py-2"
            >
              Show All Destinations
            </button>
            <Link to="/hotels" className="btn-secondary !py-2">Browse Hotels</Link>
            <Link to="/tours" className="btn-secondary !py-2">Browse Tours</Link>
          </div>
        </div>
      )}

      {destinations.length > 0 && (
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {destinations.map((d) => (
            <button
              key={String(d.id)}
              onClick={() => setParams({ slug: String(d.slug) })}
              className="card-surface overflow-hidden text-left group hover:-translate-y-1"
            >
              <div className="relative h-44 overflow-hidden">
                <SmartImage src={String(d.image_url || '')} alt={String(d.name)} location={String(d.city || d.name)} category="destination" className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-500" />
                <span className="absolute top-3 right-3 rounded-full bg-white/95 px-2 py-0.5 text-xs font-bold text-navy-900 flex items-center gap-1">
                  <Star className="h-3 w-3 fill-amber-400 text-amber-400" /> {String(d.rating)}
                </span>
              </div>
              <div className="p-4">
                <span className="text-[11px] font-bold uppercase text-orange-500">{String(d.category)}</span>
                <h3 className="mt-0.5 font-display font-bold text-navy-900 dark:text-white">{String(d.name)}</h3>
                <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                  <MapPin className="h-3.5 w-3.5" /> {String(d.city)}, {String(d.state)}
                </p>
                <div className="mt-3 text-xs font-semibold text-sky-600 dark:text-sky-400">
                  Avg Budget: {formatInr(d.avg_budget_inr as number)}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {allMapPts.length > 0 && (
        <div className="mt-12 card-surface p-5">
          <h2 className="font-display text-lg font-bold text-navy-900 dark:text-white mb-3">
            Interactive Destination Map
          </h2>
          <RouteMap points={allMapPts} height="380px" />
        </div>
      )}
    </div>
  );
}
