import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Search,
  MapPin,
  Star,
  Calendar,
  Users,
  ArrowRight,
  ShieldCheck,
  QrCode,
  Wallet,
  Utensils,
  Building2,
  Sparkles,
  CheckCircle2,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatInr, formatInrFromPaise } from '../lib/utils';
import { SmartImage } from '../components/ui/SmartImage';

interface Destination {
  id: string;
  slug: string;
  name: string;
  city: string;
  state: string;
  category: string;
  avg_budget_inr: number;
  rating: string;
  review_count: number;
  image_url: string;
}

interface Hotel {
  id: string;
  slug: string;
  name: string;
  city: string;
  star_rating: number;
  rating: string;
  min_price_paise: number;
  photos: string[];
  amenities: string[];
}

interface Tour {
  id: string;
  slug: string;
  title: string;
  destination_name: string;
  duration_days: number;
  price_paise: number;
  rating: string;
  image_url: string;
  transport_info: string;
}

interface Restaurant {
  id: string;
  slug: string;
  name: string;
  city: string;
  cuisine_type: string;
  price_range: string;
  rating: string;
  image_url: string;
}

interface Review {
  id: string;
  author_name: string;
  rating: number;
  title: string;
  comment: string;
  target_type: string;
}

export function HomePage() {
  const [search, setSearch] = useState('');
  const [travelers, setTravelers] = useState('2');
  const navigate = useNavigate();

  const destQ = useQuery({
    queryKey: ['home-destinations'],
    queryFn: () => api.get<{ destinations: Destination[] }>('/destinations?popular=true'),
    refetchOnMount: 'always',
  });
  const hotelsQ = useQuery({
    queryKey: ['home-hotels'],
    queryFn: () => api.get<{ hotels: Hotel[] }>('/hotels'),
    refetchOnMount: 'always',
  });
  const toursQ = useQuery({
    queryKey: ['home-tours'],
    queryFn: () => api.get<{ tours: Tour[] }>('/tours'),
    refetchOnMount: 'always',
  });
  const restQ = useQuery({
    queryKey: ['home-restaurants'],
    queryFn: () => api.get<{ restaurants: Restaurant[] }>('/restaurants'),
    refetchOnMount: 'always',
  });
  const reviewsQ = useQuery({
    queryKey: ['home-reviews'],
    queryFn: () => api.get<{ reviews: Review[] }>('/reviews/featured'),
    refetchOnMount: 'always',
  });

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    navigate(`/destinations?q=${encodeURIComponent(search.trim())}`);
  };

  return (
    <div>
      {/* HERO SECTION */}
      <section className="relative overflow-hidden bg-navy-950 text-white">
        <div
          className="absolute inset-0 bg-cover bg-center opacity-35"
          style={{
            backgroundImage:
              "url('https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1920&q=80')",
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-br from-navy-950 via-navy-900/90 to-sky-900/60" />

        <div className="relative mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-24 lg:px-8 lg:py-28">
          <div className="max-w-3xl animate-fade-up">
            <span className="inline-flex items-center gap-2 rounded-full border border-sky-400/30 bg-sky-500/15 px-3.5 py-1.5 text-[11px] sm:text-xs font-semibold text-sky-200 backdrop-blur-sm">
              <Sparkles className="h-3.5 w-3.5 text-orange-400 shrink-0" />
              All-in-One Smart Travel Platform
            </span>
            <h1 className="mt-5 font-display text-3xl font-extrabold tracking-tight sm:text-5xl lg:text-6xl leading-[1.12]">
              Plan, Book & Unlock Every Journey with{' '}
              <span className="bg-gradient-to-r from-sky-300 to-orange-400 bg-clip-text text-transparent">
                TOURIFY
              </span>
            </h1>
            <p className="mt-4 text-base sm:text-lg text-slate-200/90 leading-relaxed max-w-2xl">
              Discover curated destinations, build interactive map itineraries, book verified stays,
              reserve top dining, and travel smoothly with instant digital QR passes and your TOURIFY wallet.
            </p>
          </div>

          {/* Floating Search Bar */}
          <form
            onSubmit={handleSearch}
            className="mt-8 sm:mt-10 grid gap-2.5 sm:gap-3 rounded-2xl border border-white/15 bg-white/95 p-2.5 sm:p-3 shadow-premium backdrop-blur-md sm:grid-cols-4 dark:bg-navy-900/95"
          >
            <div className="relative sm:col-span-2">
              <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Where do you want to go? (Goa, Jaipur, Ladakh...)"
                className="input-field !pl-10 !border-transparent !bg-slate-100 dark:!bg-navy-950"
              />
            </div>
            <div className="relative">
              <Users className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <select
                value={travelers}
                onChange={(e) => setTravelers(e.target.value)}
                className="input-field !pl-10 !border-transparent !bg-slate-100 dark:!bg-navy-950"
              >
                <option value="1">1 Traveler</option>
                <option value="2">2 Travelers</option>
                <option value="4">4 Travelers</option>
                <option value="6">6+ Group</option>
              </select>
            </div>
            <button type="submit" className="btn-accent !py-3 w-full">
              Explore Destinations <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          {/* Trust Metrics */}
          <div className="mt-6 sm:mt-8 flex flex-wrap gap-x-5 gap-y-2.5 text-xs sm:text-sm text-sky-100/90">
            <span className="flex items-center gap-1.5 sm:gap-2"><ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" /> Verified Stays & Instant Booking</span>
            <span className="flex items-center gap-1.5 sm:gap-2"><QrCode className="h-4 w-4 text-sky-300 shrink-0" /> Instant Digital QR Passes</span>
            <span className="flex items-center gap-1.5 sm:gap-2"><Wallet className="h-4 w-4 text-orange-400 shrink-0" /> Secure Digital Wallet</span>
            <span className="flex items-center gap-1.5 sm:gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" /> GST Invoices & Easy Refunds</span>
          </div>
        </div>
      </section>

      {/* POPULAR DESTINATIONS */}
      <section className="mx-auto max-w-7xl px-4 pt-12 sm:pt-16 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-orange-500">Top Picks</span>
            <h2 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-navy-900 dark:text-white">
              Popular Destinations
            </h2>
          </div>
          <Link to="/destinations" className="btn-secondary !py-2 !text-xs sm:!text-sm shrink-0">
            View All <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {(destQ.data?.destinations || []).slice(0, 6).map((d) => (
            <Link
              key={d.id}
              to={`/destinations?slug=${d.slug}`}
              className="group card-surface overflow-hidden hover:-translate-y-1 hover:shadow-premium"
            >
              <div className="relative h-56 overflow-hidden">
                <img
                  src={d.image_url}
                  alt={d.name}
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
                <span className="absolute left-3 top-3 rounded-full bg-navy-900/85 px-3 py-1 text-xs font-semibold text-white backdrop-blur-sm">
                  {d.category}
                </span>
                <span className="absolute right-3 top-3 flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-xs font-bold text-navy-900">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" /> {d.rating}
                </span>
              </div>
              <div className="p-5">
                <h3 className="font-display text-lg font-bold text-navy-900 dark:text-white group-hover:text-sky-600 transition-colors">
                  {d.name}
                </h3>
                <div className="mt-1 flex items-center justify-between text-sm text-slate-500 dark:text-slate-400">
                  <span className="flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-orange-500" /> {d.city}, {d.state}
                  </span>
                  <span className="font-semibold text-navy-900 dark:text-sky-300">
                    Avg {formatInr(d.avg_budget_inr)}
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* TRENDING TOUR PACKAGES */}
      <section className="mx-auto max-w-7xl px-4 pt-20 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between gap-4">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">Curated Trips</span>
            <h2 className="mt-1 font-display text-3xl font-extrabold text-navy-900 dark:text-white">
              Trending Tour Packages
            </h2>
          </div>
          <Link to="/tours" className="btn-secondary !py-2">
            All Packages <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
          {(toursQ.data?.tours || []).map((t) => (
            <Link
              key={t.id}
              to={`/tours?slug=${encodeURIComponent(t.slug)}`}
              className="group card-surface overflow-hidden flex flex-col hover:-translate-y-1 hover:shadow-premium"
            >
              <div className="relative h-44 overflow-hidden">
                <SmartImage
                  src={t.image_url}
                  alt={t.title}
                  location={t.destination_name}
                  category="tour"
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
                <span className="absolute bottom-3 left-3 flex items-center gap-1 rounded-full bg-orange-500 px-2.5 py-1 text-xs font-bold text-white">
                  <Calendar className="h-3 w-3" /> {t.duration_days} Days
                </span>
                <span className="absolute top-3 right-3 flex items-center gap-1 rounded-full bg-white/95 px-2 py-0.5 text-xs font-bold text-navy-900">
                  <Star className="h-3 w-3 fill-amber-400 text-amber-400" /> {t.rating}
                </span>
              </div>
              <div className="flex flex-1 flex-col justify-between p-4">
                <div>
                  <h3 className="font-display text-base font-bold text-navy-900 dark:text-white line-clamp-2">
                    {t.title}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t.transport_info}</p>
                </div>
                <div className="mt-4 flex items-center justify-between pt-3 border-t border-slate-100 dark:border-navy-800">
                  <div>
                    <div className="text-[11px] text-slate-400">Per traveler</div>
                    <div className="font-display text-lg font-extrabold text-navy-900 dark:text-white">
                      {formatInrFromPaise(t.price_paise)}
                    </div>
                  </div>
                  <span className="btn-primary !py-2 !px-3.5 !text-xs">
                    View Details
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* SPECIAL OFFER BANNER */}
      <section className="mx-auto max-w-7xl px-4 pt-20 sm:px-6 lg:px-8">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-navy-900 via-navy-800 to-sky-700 p-8 sm:p-12 text-white shadow-premium">
          <div className="relative z-10 max-w-2xl">
            <span className="inline-block rounded-full bg-orange-500 px-3 py-1 text-xs font-bold uppercase tracking-wider">
              Plan Smarter
            </span>
            <h2 className="mt-4 font-display text-3xl font-extrabold sm:text-4xl">
              Your Entire Trip, Organized in One Beautiful Itinerary
            </h2>
            <p className="mt-3 text-slate-200">
              Combine stays, attractions, dining reservations, and digital entry passes with live route
              mapping and transparent cost breakdowns.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link to="/planner" className="btn-accent">
                Build Custom Itinerary
              </Link>
              <Link
                to="/tours"
                className="inline-flex items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/20"
              >
                Explore Tour Packages
              </Link>
            </div>
          </div>
          <div className="hidden lg:block absolute -right-10 -bottom-10 h-64 w-64 rounded-full bg-sky-400/20 blur-2xl" />
        </div>
      </section>

      {/* RECOMMENDED HOTELS */}
      <section className="mx-auto max-w-7xl px-4 pt-20 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between gap-4">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-orange-500">Verified Stays</span>
            <h2 className="mt-1 font-display text-3xl font-extrabold text-navy-900 dark:text-white flex items-center gap-2">
              <Building2 className="h-7 w-7 text-sky-500" /> Recommended Hotels
            </h2>
          </div>
          <Link to="/hotels" className="btn-secondary !py-2">
            Compare Hotels <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {(hotelsQ.data?.hotels || []).map((h) => (
            <Link key={h.id} to={`/hotels?slug=${h.slug}`} className="card-surface overflow-hidden group">
              <div className="relative h-48 overflow-hidden">
                <SmartImage
                  src={h.photos?.[0] || ''}
                  alt={h.name}
                  location={h.city}
                  category="hotel"
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
                <span className="absolute right-3 top-3 rounded-full bg-white/95 px-2.5 py-1 text-xs font-bold text-navy-900 flex items-center gap-1">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" /> {h.rating}
                </span>
              </div>
              <div className="p-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-lg font-bold text-navy-900 dark:text-white">{h.name}</h3>
                  <span className="text-xs text-amber-500 font-bold">{'★'.repeat(h.star_rating)}</span>
                </div>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{h.city}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {(h.amenities || []).slice(0, 3).map((a) => (
                    <span
                      key={a}
                      className="rounded-md bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700 dark:bg-navy-800 dark:text-sky-300"
                    >
                      {a}
                    </span>
                  ))}
                </div>
                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-navy-800 flex items-baseline justify-between">
                  <span className="text-xs text-slate-400">Starting per night</span>
                  <span className="font-display text-lg font-extrabold text-navy-900 dark:text-white">
                    {formatInrFromPaise(h.min_price_paise)}
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* POPULAR RESTAURANTS */}
      <section className="mx-auto max-w-7xl px-4 pt-20 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between gap-4">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">Local Flavors</span>
            <h2 className="mt-1 font-display text-3xl font-extrabold text-navy-900 dark:text-white flex items-center gap-2">
              <Utensils className="h-7 w-7 text-orange-500" /> Popular Restaurants
            </h2>
          </div>
          <Link to="/restaurants" className="btn-secondary !py-2">
            Reserve a Table <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {(restQ.data?.restaurants || []).map((r) => (
            <Link key={r.id} to={`/restaurants?slug=${r.slug}`} className="card-surface overflow-hidden group">
              <img src={r.image_url} alt={r.name} className="h-40 w-full object-cover group-hover:scale-105 transition-transform duration-500" />
              <div className="p-4">
                <h3 className="font-display font-bold text-navy-900 dark:text-white">{r.name}</h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {r.cuisine_type} · {r.city}
                </p>
                <div className="mt-3 flex items-center justify-between text-xs font-semibold">
                  <span className="text-emerald-600 dark:text-emerald-400">{r.price_range}</span>
                  <span className="flex items-center gap-1">
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" /> {r.rating}
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* CUSTOMER REVIEWS */}
      <section className="mx-auto max-w-7xl px-4 pt-20 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Guest Feedback</p>
            <h2 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-navy-900 dark:text-white">
              Recent traveler reviews
            </h2>
          </div>
        </div>
        <div className="mt-8 grid gap-5 md:grid-cols-3">
          {(reviewsQ.data?.reviews || []).map((rev) => {
            const initial = (rev.author_name || 'G').trim().charAt(0).toUpperCase();
            const typeLabel =
              rev.target_type === 'RESTAURANT'
                ? 'Dining'
                : rev.target_type === 'HOTEL'
                ? 'Hotel Stay'
                : rev.target_type === 'TOUR'
                ? 'Tour Package'
                : 'Destination';
            return (
              <article
                key={rev.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 transition hover:border-slate-300 dark:border-navy-800 dark:bg-navy-900"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {typeLabel}
                    </span>
                    <span className="inline-flex items-center rounded-md bg-navy-900 px-2 py-0.5 text-xs font-bold text-white tabular-nums dark:bg-navy-800 dark:text-sky-300">
                      {Number(rev.rating).toFixed(1)} / 5
                    </span>
                  </div>
                  <h3 className="mt-4 text-sm font-semibold text-navy-900 dark:text-white">
                    {rev.title}
                  </h3>
                  <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-4">
                    {rev.comment}
                  </p>
                </div>
                <div className="mt-5 flex items-center gap-3 border-t border-slate-100 pt-4 dark:border-navy-800">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-xs font-semibold text-slate-700 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200">
                    {initial}
                  </div>
                  <span className="text-xs font-semibold text-navy-900 dark:text-white truncate">
                    {rev.author_name}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
