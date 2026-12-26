import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Calendar, Bus, CheckCircle2, Star, Plus, X, Users, MessageSquare, ArrowLeft, MapPin, ShieldCheck } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { addDaysIso, formatInrFromPaise, generateIdempotencyKey } from '../lib/utils';
import { ReviewsSection } from '../components/reviews/ReviewsSection';
import { ImageInput } from '../components/ui/ImageInput';
import { SmartImage } from '../components/ui/SmartImage';

interface Tour {
  id: string;
  slug: string;
  title: string;
  summary: string;
  destination_name: string;
  city?: string;
  state?: string;
  duration_days: number;
  price_paise: number;
  max_group_size: number;
  highlights: string[];
  inclusions: string[];
  transport_info: string;
  image_url: string;
  rating: string;
  review_count?: number;
}

export function ToursPage() {
  const [params, setParams] = useSearchParams();
  const slug = params.get('slug');
  const [travelDate, setTravelDate] = useState(addDaysIso(14));
  const [travelers, setTravelers] = useState(2);
  const [showCreate, setShowCreate] = useState(false);
  const [reviewTour, setReviewTour] = useState<Tour | null>(null);

  // Create Tour Form Fields
  const [title, setTitle] = useState('');
  const [destinationName, setDestinationName] = useState('');
  const [region, setRegion] = useState('');
  const [durationDays, setDurationDays] = useState(3);
  const [priceInr, setPriceInr] = useState('8500');
  const [maxGroupSize, setMaxGroupSize] = useState(15);
  const [transportInfo, setTransportInfo] = useState('AC Coach + Local Guide');
  const [summary, setSummary] = useState('');
  const [highlightsText, setHighlightsText] = useState('');
  const [inclusionsText, setInclusionsText] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [photoAttribution, setPhotoAttribution] = useState('');
  const [autoPickPhoto, setAutoPickPhoto] = useState(true);

  const { user, notify } = useAuth();
  const qc = useQueryClient();
  const canCreate = Boolean(user && ['TOUR_OPERATOR', 'SUPER_ADMIN'].includes(user.role));

  const toursQ = useQuery({
    queryKey: ['tours'],
    queryFn: () => api.get<{ tours: Tour[] }>('/tours'),
    refetchOnMount: 'always',
  });

  const detailQ = useQuery({
    queryKey: ['tour-detail', slug],
    queryFn: () => api.get<{ tour: Tour }>(`/tours/${encodeURIComponent(slug!)}`),
    enabled: Boolean(slug),
  });

  const createTour = useMutation({
    mutationFn: () =>
      api.post('/tours', {
        destinationName: destinationName.trim(),
        title,
        summary,
        durationDays,
        priceInr: Number(priceInr),
        maxGroupSize,
        transportInfo,
        highlights: highlightsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        inclusions: inclusionsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        imageUrl: imageUrl.trim() || undefined,
        region: region.trim(),
        autoPickPhoto,
        photoAttribution,
      }),
    onSuccess: () => {
      setTitle('');
      setDestinationName('');
      setRegion('');
      setSummary('');
      setHighlightsText('');
      setInclusionsText('');
      setImageUrl('');
      setPhotoAttribution('');
      setShowCreate(false);
      qc.invalidateQueries({ queryKey: ['tours'] });
      qc.invalidateQueries({ queryKey: ['home-tours'] });
      qc.invalidateQueries({ queryKey: ['destinations'] });
      qc.invalidateQueries({ queryKey: ['operator-portal'] });
      notify('New tour package published live!', 'success');
    },
    onError: (e) => notify(e instanceof ApiError ? e.message : 'Failed to create tour', 'warning'),
  });

  const bookTour = useMutation({
    mutationFn: (tourPackageId: string) =>
      api.post<{ booking: { booking_code: string }; entryPass: { pass_code: string } }>('/tours/book', {
        tourPackageId,
        travelDate,
        travelers,
        idempotencyKey: generateIdempotencyKey('tour'),
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['my-tour-bookings'] });
      qc.invalidateQueries({ queryKey: ['wallet'] });
      notify(`Tour booked (${res.booking.booking_code})! QR Pass ${res.entryPass.pass_code} added to Dashboard & Passes.`, 'success');
    },
    onError: (e) => notify(e instanceof ApiError ? e.message : 'Booking failed', 'warning'),
  });

  if (slug && detailQ.isLoading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-16 text-center text-sm text-slate-500">
        Loading tour package details...
      </div>
    );
  }

  if (slug && detailQ.data?.tour) {
    const t = detailQ.data.tour;
    const subtotalPaise = t.price_paise * Math.max(1, travelers);
    const gstPaise = Math.round(subtotalPaise * 0.05);
    const totalPaise = subtotalPaise + gstPaise;

    return (
      <div className="mx-auto max-w-6xl px-4 py-8 sm:py-10 sm:px-6 lg:px-8">
        <button onClick={() => setParams({})} className="btn-secondary !py-2 mb-6">
          <ArrowLeft className="h-4 w-4" /> Back to Tours
        </button>

        <div className="grid gap-8 lg:grid-cols-3 items-start">
          <div className="lg:col-span-2 space-y-6 min-w-0">
            <div className="card-surface overflow-hidden">
              <div className="relative h-60 sm:h-80">
                <SmartImage
                  src={t.image_url}
                  alt={t.title}
                  location={t.city || t.destination_name}
                  category="tour"
                  className="h-full w-full object-cover"
                />
                <span className="absolute left-4 top-4 rounded-full bg-orange-500 px-3 py-1 text-xs font-bold text-white flex items-center gap-1.5 shadow-md">
                  <Calendar className="h-3.5 w-3.5" /> {t.duration_days} Days
                </span>
                <span className="absolute right-4 top-4 rounded-full bg-white/95 px-3 py-1 text-xs font-bold text-navy-900 flex items-center gap-1 shadow-md">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" /> {t.rating}
                  {typeof t.review_count === 'number' ? ` (${t.review_count})` : ''}
                </span>
              </div>
              <div className="p-5 sm:p-6">
                <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-sky-600 dark:text-sky-400 uppercase">
                  <span className="flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-orange-500" /> {t.destination_name}
                    {t.state ? `, ${t.state}` : ''}
                  </span>
                  <span className="flex items-center gap-1 text-slate-500 normal-case font-medium">
                    <Users className="h-3.5 w-3.5" /> Max {t.max_group_size} travelers
                  </span>
                </div>
                <h1 className="mt-2 font-display text-2xl sm:text-3xl font-extrabold text-navy-900 dark:text-white">
                  {t.title}
                </h1>
                <p className="mt-3 text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                  {t.summary}
                </p>

                <div className="mt-5 rounded-2xl bg-slate-50 p-4 flex items-center gap-3 text-sm dark:bg-navy-950/70">
                  <Bus className="h-5 w-5 text-orange-500 shrink-0" />
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-400">Transport & Guide</div>
                    <div className="font-semibold text-navy-900 dark:text-white">{t.transport_info}</div>
                  </div>
                </div>

                {(t.highlights || []).length > 0 && (
                  <div className="mt-5">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">Tour Highlights</h2>
                    <div className="flex flex-wrap gap-2">
                      {t.highlights.map((h) => (
                        <span key={h} className="rounded-lg bg-orange-50 px-3 py-1 text-xs font-semibold text-orange-700 dark:bg-orange-950/40 dark:text-orange-300">
                          {h}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {(t.inclusions || []).length > 0 && (
                  <div className="mt-5">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">What&apos;s Included</h2>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {t.inclusions.map((inc) => (
                        <span key={inc} className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                          <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" /> {inc}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <ReviewsSection
              targetType="TOUR"
              targetId={t.id}
              targetName={t.title}
              invalidateKeys={[['tour-detail', slug], ['tours'], ['home-tours']]}
            />
          </div>

          <aside className="card-surface p-5 sm:p-6 lg:sticky lg:top-20 space-y-4">
            <div>
              <div className="text-xs text-slate-400">Starting at</div>
              <div className="font-display text-3xl font-extrabold text-navy-900 dark:text-white">
                {formatInrFromPaise(t.price_paise)}
              </div>
              <div className="text-xs text-slate-500">per traveler (+ 5% GST)</div>
            </div>

            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-navy-800">
              <div>
                <label className="text-xs font-semibold text-slate-500">Travel Date</label>
                <input
                  type="date"
                  value={travelDate}
                  onChange={(e) => setTravelDate(e.target.value)}
                  className="input-field mt-1 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-500">Travelers</label>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, t.max_group_size)}
                  value={travelers}
                  onChange={(e) => setTravelers(Math.max(1, Number(e.target.value) || 1))}
                  className="input-field mt-1 text-sm"
                />
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 p-3.5 text-xs space-y-1.5 dark:bg-navy-950/70">
              <div className="flex justify-between">
                <span className="text-slate-500">{formatInrFromPaise(t.price_paise)} × {travelers} traveler(s)</span>
                <span className="font-semibold">{formatInrFromPaise(subtotalPaise)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">GST (5%)</span>
                <span className="font-semibold">{formatInrFromPaise(gstPaise)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-navy-800 font-display text-sm font-extrabold text-navy-900 dark:text-white">
                <span>Total</span>
                <span className="text-orange-600 dark:text-orange-400">{formatInrFromPaise(totalPaise)}</span>
              </div>
            </div>

            {user ? (
              <button
                onClick={() => bookTour.mutate(t.id)}
                disabled={bookTour.isPending}
                className="btn-accent w-full !py-3"
              >
                {bookTour.isPending ? 'Booking...' : `Book Tour (${travelers})`}
              </button>
            ) : (
              <Link to="/login" className="btn-primary w-full !py-3">Sign in to Book</Link>
            )}

            <p className="flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">
              <ShieldCheck className="h-4 w-4 shrink-0" /> Instant digital QR Tour Pass issued on booking
            </p>
          </aside>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
            Guided Packages + Transport
          </span>
          <h1 className="mt-1 font-display text-3xl font-extrabold text-navy-900 dark:text-white">
            Curated Tour Packages
          </h1>
        </div>
        <div className="flex flex-wrap gap-2 items-center w-full sm:w-auto">
          <input type="date" value={travelDate} onChange={(e) => setTravelDate(e.target.value)} className="input-field text-xs flex-1 min-w-[140px] sm:flex-none sm:w-40" />
          <input type="number" min={1} max={10} value={travelers} onChange={(e) => setTravelers(Number(e.target.value))} className="input-field text-xs w-20 sm:w-24" placeholder="Guests" />
          {canCreate && (
            <button onClick={() => setShowCreate((s) => !s)} className={showCreate ? 'btn-secondary !py-2 w-full sm:w-auto' : 'btn-primary !py-2 w-full sm:w-auto'}>
              {showCreate ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {showCreate ? 'Close Form' : 'Add Tour Package'}
            </button>
          )}
        </div>
      </div>

      {/* Add Tour Package Form (Tour Operator & Super Admin) */}
      {canCreate && showCreate && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createTour.mutate();
          }}
          className="mt-6 card-surface p-6 space-y-4 border-sky-200 dark:border-sky-800/60"
        >
          <h2 className="font-display text-lg font-bold text-navy-900 dark:text-white flex items-center gap-2">
            <Plus className="h-5 w-5 text-orange-500" /> Add New Tour Package Information
          </h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="text-[11px] font-semibold text-slate-500">Tour Title</label>
              <input required value={title} onChange={(e) => setTitle(e.target.value)} className="input-field mt-1 text-sm" placeholder="e.g. Udaipur Lakes & Forts 3-Day Tour" />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-500">Destination Name</label>
              <input
                required
                value={destinationName}
                onChange={(e) => setDestinationName(e.target.value)}
                className="input-field mt-1 text-sm"
                placeholder="Type any city or place"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-500">Duration (Days)</label>
              <input type="number" min={1} max={30} required value={durationDays} onChange={(e) => setDurationDays(Number(e.target.value))} className="input-field mt-1 text-sm" />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-500">Price / Traveler (₹)</label>
              <input type="number" min={100} required value={priceInr} onChange={(e) => setPriceInr(e.target.value)} className="input-field mt-1 text-sm" />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-500">Max Group Size</label>
              <input type="number" min={1} max={100} required value={maxGroupSize} onChange={(e) => setMaxGroupSize(Number(e.target.value))} className="input-field mt-1 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="text-[11px] font-semibold text-slate-500">Transport Details</label>
              <input required value={transportInfo} onChange={(e) => setTransportInfo(e.target.value)} className="input-field mt-1 text-sm" placeholder="e.g. AC Innova + Sunset Boat Ride" />
            </div>
            <div className="sm:col-span-3">
              <label className="text-[11px] font-semibold text-slate-500">District / State / Region (optional)</label>
              <input value={region} onChange={(e) => setRegion(e.target.value)} className="input-field mt-1 text-sm" placeholder="e.g. Gujarat, Rajasthan (helps AI match exact location photos)" />
            </div>
            <div className="sm:col-span-3">
              <ImageInput
                label="Tour Photo URL (optional)"
                value={imageUrl}
                onChange={setImageUrl}
                recommendContext={{
                  title,
                  location: destinationName,
                  region,
                  description: summary,
                  kind: 'tour',
                }}
                autoPick={autoPickPhoto}
                onAutoPickChange={setAutoPickPhoto}
                onAttributionChange={setPhotoAttribution}
              />
            </div>
            <div className="sm:col-span-3">
              <label className="text-[11px] font-semibold text-slate-500">Tour Summary / Description</label>
              <textarea required rows={2} value={summary} onChange={(e) => setSummary(e.target.value)} className="input-field mt-1 text-sm" placeholder="Describe the itinerary, sights covered, and experience..." />
            </div>
            <div className="sm:col-span-2">
              <label className="text-[11px] font-semibold text-slate-500">Highlights (comma-separated)</label>
              <input value={highlightsText} onChange={(e) => setHighlightsText(e.target.value)} className="input-field mt-1 text-sm" placeholder="Lake Pichola Boat, City Palace, Sunset Dinner" />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-500">Inclusions (comma-separated)</label>
              <input value={inclusionsText} onChange={(e) => setInclusionsText(e.target.value)} className="input-field mt-1 text-sm" placeholder="Breakfast, Guide, Entry Pass" />
            </div>
          </div>
          <div className="flex justify-end">
            <button disabled={createTour.isPending} className="btn-accent">
              {createTour.isPending ? 'Publishing...' : 'Publish Tour Package'}
            </button>
          </div>
        </form>
      )}

      <div className="mt-8 grid gap-6 md:grid-cols-2">
        {(toursQ.data?.tours || []).map((t) => (
          <div key={t.id} className="card-surface overflow-hidden flex flex-col group">
            <button
              type="button"
              onClick={() => setParams({ slug: t.slug })}
              className="relative h-56 w-full text-left overflow-hidden"
            >
              <SmartImage
                src={t.image_url}
                alt={t.title}
                location={t.city || t.destination_name}
                category="tour"
                className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
              <span className="absolute left-3 top-3 rounded-full bg-orange-500 px-3 py-1 text-xs font-bold text-white flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5" /> {t.duration_days} Days
              </span>
              <span className="absolute right-3 top-3 rounded-full bg-white/95 px-2.5 py-1 text-xs font-bold text-navy-900 flex items-center gap-1">
                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" /> {t.rating}
              </span>
            </button>
            <div className="p-6 flex-1 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2 text-xs font-bold text-sky-600 dark:text-sky-400 uppercase">
                  <span>{t.destination_name}</span>
                  <span className="flex items-center gap-1 text-slate-400 normal-case font-medium">
                    <Users className="h-3.5 w-3.5" /> Max {t.max_group_size}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setParams({ slug: t.slug })}
                  className="mt-1 text-left font-display text-xl font-bold text-navy-900 hover:text-sky-600 dark:text-white dark:hover:text-sky-400 transition-colors"
                >
                  {t.title}
                </button>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{t.summary}</p>
                <div className="mt-3 flex items-center gap-2 text-xs text-slate-500">
                  <Bus className="h-4 w-4 text-orange-500" /> {t.transport_info}
                </div>
                {(t.highlights || []).length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {t.highlights.map((h) => (
                      <span key={h} className="rounded-md bg-orange-50 px-2 py-0.5 text-[11px] font-medium text-orange-700 dark:bg-orange-950/40 dark:text-orange-300">
                        {h}
                      </span>
                    ))}
                  </div>
                )}
                <div className="mt-4 grid grid-cols-2 gap-2">
                  {(t.inclusions || []).map((inc) => (
                    <span key={inc} className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" /> {inc}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-slate-100 dark:border-navy-800 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="text-[11px] text-slate-400">Per traveler (+ 5% GST)</div>
                  <div className="font-display text-2xl font-extrabold text-navy-900 dark:text-white">
                    {formatInrFromPaise(t.price_paise)}
                  </div>
                </div>
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setReviewTour(t)}
                    className="btn-secondary !py-2 !px-3 text-xs flex-1 sm:flex-none"
                  >
                    <MessageSquare className="h-3.5 w-3.5 text-orange-500" />
                    Reviews{typeof t.review_count === 'number' && t.review_count > 0 ? ` (${t.review_count})` : ''}
                  </button>
                  {user ? (
                    <button onClick={() => bookTour.mutate(t.id)} disabled={bookTour.isPending} className="btn-accent flex-1 sm:flex-none">
                      Book Tour ({travelers})
                    </button>
                  ) : (
                    <Link to="/login" className="btn-primary flex-1 sm:flex-none">Sign in to Book</Link>
                  )}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Tour Reviews Modal */}
      {reviewTour && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4 backdrop-blur-sm"
          onClick={() => setReviewTour(null)}
        >
          <div
            className="relative max-h-[88vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-white p-4 shadow-2xl dark:bg-navy-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between rounded-2xl bg-white/95 px-2 pb-2 pt-1 backdrop-blur dark:bg-navy-900/95">
              <div className="text-xs font-bold uppercase tracking-wider text-sky-600">
                Tour Reviews & Ratings
              </div>
              <button
                type="button"
                onClick={() => setReviewTour(null)}
                className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-navy-800"
                aria-label="Close reviews"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="[&>section]:!mt-2 [&>section]:!border-0 [&>section]:!p-3 [&>section]:!shadow-none">
              <ReviewsSection
                targetType="TOUR"
                targetId={reviewTour.id}
                targetName={reviewTour.title}
                invalidateKeys={[['tours']]}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
