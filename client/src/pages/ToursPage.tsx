import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Calendar, Bus, CheckCircle2, Star } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { addDaysIso, formatInrFromPaise, generateIdempotencyKey } from '../lib/utils';

interface Tour {
  id: string;
  title: string;
  summary: string;
  destination_name: string;
  duration_days: number;
  price_paise: number;
  max_group_size: number;
  highlights: string[];
  inclusions: string[];
  transport_info: string;
  image_url: string;
  rating: string;
}

export function ToursPage() {
  const [travelDate, setTravelDate] = useState(addDaysIso(14));
  const [travelers, setTravelers] = useState(2);
  const { user, notify } = useAuth();

  const toursQ = useQuery({
    queryKey: ['tours'],
    queryFn: () => api.get<{ tours: Tour[] }>('/tours'),
  });

  const bookTour = useMutation({
    mutationFn: (tourPackageId: string) =>
      api.post<{ booking: { booking_code: string }; entryPass: { pass_code: string } }>('/tours/book', {
        tourPackageId,
        travelDate,
        travelers,
        idempotencyKey: generateIdempotencyKey('tour'),
      }),
    onSuccess: (res) => notify(`Tour booked (${res.booking.booking_code})! QR Pass ${res.entryPass.pass_code} issued.`, 'success'),
    onError: (e) => notify(e instanceof ApiError ? e.message : 'Booking failed', 'warning'),
  });

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">Guided Packages + Transport</span>
          <h1 className="mt-1 font-display text-3xl font-extrabold text-navy-900 dark:text-white">
            Curated Tour Packages
          </h1>
        </div>
        <div className="flex gap-2 items-center">
          <input type="date" value={travelDate} onChange={(e) => setTravelDate(e.target.value)} className="input-field text-xs w-40" />
          <input type="number" min={1} max={10} value={travelers} onChange={(e) => setTravelers(Number(e.target.value))} className="input-field text-xs w-24" placeholder="Guests" />
        </div>
      </div>

      <div className="mt-8 grid gap-6 md:grid-cols-2">
        {(toursQ.data?.tours || []).map((t) => (
          <div key={t.id} className="card-surface overflow-hidden flex flex-col">
            <div className="relative h-56">
              <img src={t.image_url} alt={t.title} className="h-full w-full object-cover" />
              <span className="absolute left-3 top-3 rounded-full bg-orange-500 px-3 py-1 text-xs font-bold text-white flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5" /> {t.duration_days} Days
              </span>
              <span className="absolute right-3 top-3 rounded-full bg-white/95 px-2.5 py-1 text-xs font-bold text-navy-900 flex items-center gap-1">
                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" /> {t.rating}
              </span>
            </div>
            <div className="p-6 flex-1 flex flex-col justify-between">
              <div>
                <div className="text-xs font-bold text-sky-600 dark:text-sky-400 uppercase">{t.destination_name}</div>
                <h2 className="mt-1 font-display text-xl font-bold text-navy-900 dark:text-white">{t.title}</h2>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{t.summary}</p>
                <div className="mt-3 flex items-center gap-2 text-xs text-slate-500">
                  <Bus className="h-4 w-4 text-orange-500" /> {t.transport_info}
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  {t.inclusions.map((inc) => (
                    <span key={inc} className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" /> {inc}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-slate-100 dark:border-navy-800 flex items-center justify-between">
                <div>
                  <div className="text-[11px] text-slate-400">Per traveler (+ 5% GST)</div>
                  <div className="font-display text-2xl font-extrabold text-navy-900 dark:text-white">
                    {formatInrFromPaise(t.price_paise)}
                  </div>
                </div>
                {user ? (
                  <button onClick={() => bookTour.mutate(t.id)} disabled={bookTour.isPending} className="btn-accent">
                    Book Tour ({travelers})
                  </button>
                ) : (
                  <Link to="/login" className="btn-primary">Sign in to Book</Link>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
