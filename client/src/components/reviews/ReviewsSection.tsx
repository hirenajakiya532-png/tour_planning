import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, PenLine, Star, Trash2 } from 'lucide-react';
import { api, ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDate } from '../../lib/utils';

export type ReviewTargetType = 'HOTEL' | 'RESTAURANT' | 'TOUR' | 'DESTINATION';

interface ReviewItem {
  id: string;
  target_type: ReviewTargetType;
  target_id: string;
  rating: number;
  title: string;
  comment: string;
  author_name: string;
  created_at: string;
  is_owner?: boolean;
}

interface ReviewsResponse {
  reviews: ReviewItem[];
  stats: { averageRating: number; reviewCount: number };
}

const RATING_VERDICTS: Record<number, string> = {
  1: 'Poor',
  2: 'Fair',
  3: 'Good',
  4: 'Very good',
  5: 'Excellent',
};

const TARGET_META: Record<ReviewTargetType, { label: string; verified: string }> = {
  HOTEL: { label: 'Hotel Stay', verified: 'Hotel guest' },
  RESTAURANT: { label: 'Dining', verified: 'Diner' },
  TOUR: { label: 'Tour Package', verified: 'Traveler' },
  DESTINATION: { label: 'Destination', verified: 'Visitor' },
};

function getScoreVerdict(score: number): string {
  if (score >= 4.7) return 'Exceptional';
  if (score >= 4.2) return 'Excellent';
  if (score >= 3.6) return 'Very good';
  if (score >= 3.0) return 'Good';
  return 'Fair';
}

export function ReviewsSection({
  targetType,
  targetId,
  targetName,
  invalidateKeys = [],
}: {
  targetType: ReviewTargetType;
  targetId: string;
  targetName: string;
  invalidateKeys?: string[][];
}) {
  const { user, notify } = useAuth();
  const qc = useQueryClient();
  const [composerOpen, setComposerOpen] = useState(false);
  const [rating, setRating] = useState(5);
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  const [formError, setFormError] = useState('');

  const reviewsQ = useQuery({
    queryKey: ['reviews', targetType, targetId],
    queryFn: () =>
      api.get<ReviewsResponse>(`/reviews?targetType=${targetType}&targetId=${encodeURIComponent(targetId)}`),
    enabled: Boolean(targetId),
  });

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ['reviews', targetType, targetId] });
    qc.invalidateQueries({ queryKey: ['home-reviews'] });
    for (const key of invalidateKeys) {
      qc.invalidateQueries({ queryKey: key });
    }
  };

  const submitMutation = useMutation({
    mutationFn: () =>
      api.post('/reviews', {
        targetType,
        targetId,
        rating,
        title: title.trim(),
        comment: comment.trim(),
      }),
    onSuccess: () => {
      setTitle('');
      setComment('');
      setRating(5);
      setFormError('');
      setComposerOpen(false);
      invalidateAll();
      notify('Your review has been published.', 'success');
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Failed to submit review';
      setFormError(msg);
      notify(msg, 'warning');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (reviewId: string) => api.delete(`/reviews/${reviewId}`),
    onSuccess: () => {
      invalidateAll();
      notify('Review removed.', 'info');
    },
    onError: (err) => notify(err instanceof ApiError ? err.message : 'Could not delete review', 'warning'),
  });

  const reviews = reviewsQ.data?.reviews || [];
  const avg = reviewsQ.data?.stats.averageRating ?? 0;
  const count = reviewsQ.data?.stats.reviewCount ?? 0;
  const meta = TARGET_META[targetType];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (title.trim().length < 3) {
      setFormError('Please add a brief headline (at least 3 characters).');
      return;
    }
    if (comment.trim().length < 8) {
      setFormError('Please write a few words about your experience (at least 8 characters).');
      return;
    }
    submitMutation.mutate();
  };

  return (
    <section className="mt-10 rounded-2xl border border-slate-200 bg-white dark:border-navy-800 dark:bg-navy-900 overflow-hidden">
      {/* Header & Rating Summary */}
      <div className="p-5 sm:p-7 border-b border-slate-100 dark:border-navy-800">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="font-display text-lg sm:text-xl font-bold tracking-tight text-navy-900 dark:text-white">
              Guest reviews
            </h2>
            <p className="mt-0.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Verified feedback from travelers for {targetName}
            </p>
          </div>
          {user ? (
            <button
              type="button"
              onClick={() => setComposerOpen((v) => !v)}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-navy-900 transition hover:bg-slate-50 dark:border-navy-700 dark:bg-navy-800 dark:text-white dark:hover:bg-navy-700 shrink-0"
            >
              <PenLine className="h-3.5 w-3.5" />
              {composerOpen ? 'Cancel' : 'Write a review'}
            </button>
          ) : (
            <Link
              to="/login"
              className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-navy-900 transition hover:bg-slate-50 dark:border-navy-700 dark:bg-navy-800 dark:text-white shrink-0"
            >
              Sign in to review
            </Link>
          )}
        </div>

        {/* Summary Score + Clean Distribution Bars */}
        {count > 0 && (
          <div className="mt-6 grid gap-6 sm:grid-cols-12 items-center">
            <div className="sm:col-span-5 flex items-center gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-navy-900 font-display text-xl font-bold text-white tabular-nums dark:bg-sky-500 dark:text-navy-950">
                {avg.toFixed(1)}
              </div>
              <div>
                <div className="font-display text-base font-bold text-navy-900 dark:text-white">
                  {getScoreVerdict(avg)}
                </div>
                <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Based on {count} {count === 1 ? 'review' : 'reviews'} · {meta.label}
                </div>
              </div>
            </div>

            <div className="sm:col-span-7 space-y-1.5">
              {[5, 4, 3, 2, 1].map((star) => {
                const matching = reviews.filter((r) => r.rating === star).length;
                const pct = count > 0 ? Math.round((matching / count) * 100) : 0;
                return (
                  <div key={star} className="flex items-center gap-3 text-xs">
                    <span className="w-16 text-right text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                      {star} star{star > 1 ? 's' : ''}
                    </span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-navy-800">
                      <div
                        className="h-full rounded-full bg-navy-900 dark:bg-sky-400 transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="w-8 text-slate-400 tabular-nums text-[11px]">{matching}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Collapsible Clean Review Composer */}
      {user && composerOpen && (
        <form
          onSubmit={handleSubmit}
          className="border-b border-slate-100 bg-slate-50/60 p-5 sm:p-7 space-y-4 dark:border-navy-800 dark:bg-navy-950/50"
        >
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Your rating
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {[1, 2, 3, 4, 5].map((value) => {
                const active = value === rating;
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setRating(value)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition tabular-nums ${
                      active
                        ? 'border-navy-900 bg-navy-900 text-white dark:border-sky-400 dark:bg-sky-500 dark:text-navy-950'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-300'
                    }`}
                  >
                    {value}
                    <Star className={`h-3 w-3 ${active ? 'fill-current' : 'text-slate-400'}`} />
                  </button>
                );
              })}
              <span className="ml-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                {RATING_VERDICTS[rating]}
              </span>
            </div>
          </div>

          {formError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
              {formError}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Summary
            </label>
            <input
              required
              maxLength={140}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="A brief headline for your review"
              className="input-field text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Review
            </label>
            <textarea
              required
              rows={3}
              maxLength={1000}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Share what stood out — cleanliness, location, hospitality, or overall value."
              className="input-field text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-xs text-slate-500">
              Publishing as <span className="font-medium text-navy-900 dark:text-white">{user.fullName}</span>
            </span>
            <button
              type="submit"
              disabled={submitMutation.isPending}
              className="rounded-lg bg-navy-900 px-5 py-2 text-xs sm:text-sm font-semibold text-white transition hover:bg-navy-800 disabled:opacity-50 dark:bg-sky-500 dark:text-navy-950 dark:hover:bg-sky-400"
            >
              {submitMutation.isPending ? 'Publishing…' : 'Publish review'}
            </button>
          </div>
        </form>
      )}

      {/* Editorial Reviews Feed (clean hairline dividers) */}
      <div className="divide-y divide-slate-100 dark:divide-navy-800">
        {reviewsQ.isLoading && (
          <div className="p-6 text-sm text-slate-400">Loading reviews…</div>
        )}

        {!reviewsQ.isLoading && reviews.length === 0 && (
          <div className="px-6 py-10 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No reviews yet for {targetName}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Be the first to share honest feedback for future travelers.
            </p>
          </div>
        )}

        {reviews.map((rev) => {
          const canDelete = Boolean(user && (rev.is_owner || user.role === 'SUPER_ADMIN'));
          const initial = (rev.author_name || 'G').trim().charAt(0).toUpperCase();
          return (
            <article key={rev.id} className="p-5 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-xs font-semibold text-slate-700 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200">
                    {initial}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="text-sm font-semibold text-navy-900 dark:text-white truncate">
                        {rev.author_name}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                        <Check className="h-3 w-3" /> {meta.verified}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400">{formatDate(rev.created_at)}</div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="inline-flex items-center gap-1 rounded-md bg-navy-900 px-2 py-1 text-xs font-bold text-white tabular-nums dark:bg-navy-800 dark:text-sky-300">
                    {Number(rev.rating).toFixed(1)}
                  </span>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => deleteMutation.mutate(rev.id)}
                      disabled={deleteMutation.isPending}
                      title="Delete review"
                      className="rounded-md p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600 dark:hover:bg-navy-800"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-3 sm:pl-12">
                <h3 className="text-sm font-semibold text-navy-900 dark:text-white">{rev.title}</h3>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl">
                  {rev.comment}
                </p>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
