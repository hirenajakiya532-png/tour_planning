import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquarePlus, Star, Trash2 } from 'lucide-react';
import { api, ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDate } from '../../lib/utils';

export type ReviewTargetType = 'HOTEL' | 'RESTAURANT' | 'TOUR' | 'DESTINATION';

interface ReviewItem {
  id: string;
  user_id: string;
  target_type: ReviewTargetType;
  target_id: string;
  rating: number;
  title: string;
  comment: string;
  author_name: string;
  created_at: string;
}

interface ReviewsResponse {
  reviews: ReviewItem[];
  stats: { averageRating: number; reviewCount: number };
}

const RATING_LABELS: Record<number, string> = {
  1: 'Poor',
  2: 'Fair',
  3: 'Good',
  4: 'Very Good',
  5: 'Excellent',
};

const TARGET_LABELS: Record<ReviewTargetType, string> = {
  HOTEL: 'Hotel Stay',
  RESTAURANT: 'Food & Dining',
  TOUR: 'Tour Package',
  DESTINATION: 'Destination',
};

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
  const [rating, setRating] = useState(5);
  const [hovered, setHovered] = useState(0);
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
      invalidateAll();
      notify(`Thanks! Your ${TARGET_LABELS[targetType].toLowerCase()} review has been published.`, 'success');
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
  const activeStar = hovered || rating;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (title.trim().length < 3) {
      setFormError('Please enter a short review title (at least 3 characters).');
      return;
    }
    if (comment.trim().length < 8) {
      setFormError('Please share a bit more detail (at least 8 characters).');
      return;
    }
    submitMutation.mutate();
  };

  return (
    <section className="mt-10 card-surface p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-navy-800">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-orange-500">
            Client Reviews · {TARGET_LABELS[targetType]}
          </span>
          <h2 className="mt-0.5 font-display text-xl font-bold text-navy-900 dark:text-white">
            Guest Feedback for {targetName}
          </h2>
        </div>
        <div className="flex items-center gap-3 rounded-2xl bg-amber-50 px-4 py-2 dark:bg-amber-950/30">
          <Star className="h-6 w-6 fill-amber-400 text-amber-400" />
          <div>
            <div className="font-display text-xl font-extrabold text-navy-900 dark:text-white leading-none">
              {count > 0 ? avg.toFixed(1) : 'New'}
              {count > 0 && <span className="text-xs font-medium text-slate-500"> / 5</span>}
            </div>
            <div className="text-[11px] font-medium text-slate-500">
              {count} {count === 1 ? 'client review' : 'client reviews'}
            </div>
          </div>
        </div>
      </div>

      {/* Write a Review Form */}
      <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-navy-700 dark:bg-navy-950/60">
        {user ? (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-navy-900 dark:text-white">
                <MessageSquarePlus className="h-4 w-4 text-sky-500" /> Write a Review
              </div>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-label={`Rate ${value} star${value > 1 ? 's' : ''}`}
                    onMouseEnter={() => setHovered(value)}
                    onMouseLeave={() => setHovered(0)}
                    onClick={() => setRating(value)}
                    className="p-0.5 transition-transform hover:scale-110"
                  >
                    <Star
                      className={`h-6 w-6 ${
                        value <= activeStar
                          ? 'fill-amber-400 text-amber-400'
                          : 'text-slate-300 dark:text-navy-700'
                      }`}
                    />
                  </button>
                ))}
                <span className="ml-2 text-xs font-bold text-amber-600 dark:text-amber-400 min-w-[68px]">
                  {RATING_LABELS[activeStar]}
                </span>
              </div>
            </div>

            {formError && (
              <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                {formError}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-3">
                <input
                  required
                  maxLength={140}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Headline (e.g. Clean rooms & friendly staff)"
                  className="input-field text-sm"
                />
              </div>
              <div className="sm:col-span-3">
                <textarea
                  required
                  rows={3}
                  maxLength={1000}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder={`Share your experience with this ${TARGET_LABELS[targetType].toLowerCase()}...`}
                  className="input-field text-sm"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-400">
                Posting as <span className="font-semibold text-slate-600 dark:text-slate-300">{user.fullName}</span>
              </span>
              <button type="submit" disabled={submitMutation.isPending} className="btn-accent !py-2">
                {submitMutation.isPending ? 'Publishing...' : 'Submit Review'}
              </button>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 py-1">
            <div className="text-sm text-slate-600 dark:text-slate-300">
              Sign in as a client to rate and review this {TARGET_LABELS[targetType].toLowerCase()}.
            </div>
            <Link to="/login" className="btn-primary !py-2 text-xs">
              Sign in to Review
            </Link>
          </div>
        )}
      </div>

      {/* Reviews List */}
      <div className="mt-6 space-y-3">
        {reviewsQ.isLoading && (
          <p className="text-sm text-slate-400">Loading reviews...</p>
        )}
        {!reviewsQ.isLoading && reviews.length === 0 && (
          <div className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500 dark:border-navy-700">
            No client reviews yet. Be the first to review <span className="font-semibold">{targetName}</span>!
          </div>
        )}
        {reviews.map((rev) => {
          const canDelete = Boolean(user && (user.id === rev.user_id || user.role === 'SUPER_ADMIN'));
          const initial = (rev.author_name || 'G').trim().charAt(0).toUpperCase();
          return (
            <article
              key={rev.id}
              className="rounded-2xl border border-slate-100 bg-white p-4 dark:border-navy-800 dark:bg-navy-900"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-navy-900 text-xs font-extrabold text-white dark:bg-sky-500 dark:text-navy-950">
                    {initial}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-navy-900 dark:text-white">{rev.author_name}</div>
                    <div className="text-[11px] text-slate-400">{formatDate(rev.created_at)}</div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-0.5">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        className={`h-3.5 w-3.5 ${
                          s <= rev.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-200 dark:text-navy-700'
                        }`}
                      />
                    ))}
                  </div>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => deleteMutation.mutate(rev.id)}
                      disabled={deleteMutation.isPending}
                      title="Delete review"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <h3 className="mt-3 font-display text-sm font-bold text-navy-900 dark:text-white">{rev.title}</h3>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{rev.comment}</p>
            </article>
          );
        })}
      </div>
    </section>
  );
}
