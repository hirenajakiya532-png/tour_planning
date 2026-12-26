import { useRef, useState } from 'react';
import { ImagePlus, Upload, X, AlertCircle, Sparkles, Loader2, CheckCircle2 } from 'lucide-react';
import { api, ApiError } from '../../lib/api';

const SHARE_REDIRECT_RE =
  /^https?:\/\/(www\.)?(share\.google|goo\.gl|maps\.app\.goo\.gl|bit\.ly|tinyurl\.com|t\.co|rb\.gy|cutt\.ly|is\.gd)\b|^share\.google\//i;

export function isShareOrRedirectLink(raw: string): boolean {
  const val = raw.trim();
  if (!val) return false;
  if (SHARE_REDIRECT_RE.test(val)) return true;
  if (/^https?:\/\/(www\.)?google\.[a-z.]+\/(url|search)\b/i.test(val)) return true;
  return false;
}

export function cleanImageUrlInput(raw: string): string {
  let val = raw.trim();
  if (!val) return '';
  if (val.startsWith('data:image/')) return val;

  // Unwrap Google Images redirect URLs (google.com/imgres?imgurl=...)
  if (/^https?:\/\/(www\.)?google\./i.test(val) && val.includes('imgurl=')) {
    try {
      const parsed = new URL(val);
      const inner = parsed.searchParams.get('imgurl');
      if (inner && /^https?:\/\//i.test(inner)) {
        val = inner;
      }
    } catch {
      // keep raw
    }
  }

  return val;
}

function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Selected file is not a valid image.'));
      img.onload = () => {
        const MAX_DIM = 1000;
        let { width, height } = img;
        if (width > MAX_DIM || height > MAX_DIM) {
          if (width >= height) {
            height = Math.round((height * MAX_DIM) / width);
            width = MAX_DIM;
          } else {
            width = Math.round((width * MAX_DIM) / height);
            height = MAX_DIM;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Image compression failed.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        let dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        if (dataUrl.length > 600_000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.55);
        }
        if (dataUrl.length > 640_000) {
          reject(new Error('Image is still too large after compression. Please choose a smaller photo.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export interface PhotoRecommendation {
  imageUrl: string;
  thumbnailUrl: string;
  title: string;
  attribution: string;
  source: string;
  confidence: 'Exact match' | 'Region match';
  score: number;
}

export interface RecommendContext {
  title?: string;
  location?: string;
  region?: string;
  description?: string;
  kind?: 'tour' | 'hotel';
}

interface ImageInputProps {
  label?: string;
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  compact?: boolean;
  recommendContext?: RecommendContext;
  autoPick?: boolean;
  onAutoPickChange?: (checked: boolean) => void;
  onAttributionChange?: (attribution: string) => void;
}

export function ImageInput({
  label,
  value,
  onChange,
  placeholder = 'Paste direct image URL (https://...) or use AI Recommend Photos',
  compact = false,
  recommendContext,
  autoPick = true,
  onAutoPickChange,
  onAttributionChange,
}: ImageInputProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [imgError, setImgError] = useState(false);
  const [urlWarning, setUrlWarning] = useState('');
  const [compressing, setCompressing] = useState(false);
  const [recommending, setRecommending] = useState(false);
  const [recommendations, setRecommendations] = useState<PhotoRecommendation[] | null>(null);
  const [selectedAttribution, setSelectedAttribution] = useState('');
  const [recError, setRecError] = useState('');

  const isUploaded = value.startsWith('data:image/');

  const handleUrlChange = (raw: string) => {
    setImgError(false);
    setRecError('');
    setSelectedAttribution('');
    onAttributionChange?.('');

    if (isShareOrRedirectLink(raw)) {
      setUrlWarning(
        'Share/redirect links like share.google/... are not direct image URLs. Please paste a direct image URL (.jpg/.png/.webp), upload a photo, or click "AI Recommend Photos".'
      );
      onChange('');
      return;
    }

    setUrlWarning('');
    onChange(cleanImageUrlInput(raw));
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUrlWarning('');
    setImgError(false);
    setSelectedAttribution('');
    onAttributionChange?.('');

    if (!file.type.startsWith('image/')) {
      setUrlWarning('Please choose a JPG, PNG, or WebP image file.');
      return;
    }
    setCompressing(true);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      onChange(dataUrl);
    } catch (err) {
      setUrlWarning(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setCompressing(false);
    }
  };

  const handleRecommend = async () => {
    if (!recommendContext) return;
    const loc = (recommendContext.location || '').trim();
    const ttl = (recommendContext.title || '').trim();
    if (!loc && !ttl) {
      setRecError('Enter a Location/City or Package Name first so AI can match real photos.');
      return;
    }

    setRecError('');
    setUrlWarning('');
    setRecommending(true);
    try {
      const res = await api.post<{ photos: PhotoRecommendation[]; hasExactOrRegionMatch: boolean }>(
        '/recommend-photos',
        {
          title: ttl,
          location: loc,
          region: (recommendContext.region || '').trim(),
          description: (recommendContext.description || '').trim(),
          kind: recommendContext.kind || 'tour',
          limit: 6,
        }
      );
      setRecommendations(res.photos || []);
    } catch (err) {
      setRecError(err instanceof ApiError ? err.message : 'Could not fetch photo recommendations.');
    } finally {
      setRecommending(false);
    }
  };

  const pickRecommendation = (rec: PhotoRecommendation) => {
    setImgError(false);
    setUrlWarning('');
    setSelectedAttribution(rec.attribution);
    onAttributionChange?.(rec.attribution);
    onChange(rec.imageUrl);
  };

  return (
    <div className="space-y-2.5 w-full min-w-0">
      {label && (
        <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
          <ImagePlus className="h-4 w-4 text-sky-500 shrink-0" /> {label}
        </label>
      )}

      {/* URL Input + Upload + AI Recommend Photos Button */}
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          value={isUploaded ? 'Uploaded photo ready ✓' : value}
          readOnly={isUploaded}
          onChange={(e) => handleUrlChange(e.target.value)}
          placeholder={placeholder}
          className={`input-field ${compact ? '!py-2 text-xs' : 'text-sm'} flex-1 min-w-0 ${
            isUploaded ? 'text-emerald-600 font-semibold' : ''
          }`}
        />
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={handleFile}
        />
        <div className="flex flex-wrap sm:flex-nowrap gap-2 shrink-0">
          {recommendContext && (
            <button
              type="button"
              disabled={recommending}
              onClick={handleRecommend}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-navy-900 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-navy-800 disabled:opacity-50 dark:bg-sky-500 dark:text-navy-950 dark:hover:bg-sky-400 flex-1 sm:flex-none whitespace-nowrap"
            >
              {recommending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5 text-orange-400 dark:text-navy-950" />}
              {recommending ? 'Finding…' : 'AI Recommend Photos'}
            </button>
          )}
          <button
            type="button"
            disabled={compressing}
            onClick={() => fileRef.current?.click()}
            className="btn-secondary !py-2 !px-3 !text-xs flex-1 sm:flex-none whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5 text-sky-500" />
            {compressing ? 'Processing…' : 'Upload Photo'}
          </button>
          {value && (
            <button
              type="button"
              onClick={() => {
                setImgError(false);
                setUrlWarning('');
                setSelectedAttribution('');
                onAttributionChange?.('');
                onChange('');
              }}
              className="btn-secondary !py-2 !px-2.5 !text-xs text-rose-500"
              title="Clear photo"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Auto-pick checkbox */}
      {recommendContext && onAutoPickChange && (
        <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={autoPick}
            onChange={(e) => onAutoPickChange(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-orange-500 focus:ring-orange-500"
          />
          Auto-pick best matching photo if URL is empty
        </label>
      )}

      {/* Share/Redirect Link or Upload Error */}
      {urlWarning && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{urlWarning}</span>
        </div>
      )}

      {recError && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{recError}</span>
        </div>
      )}

      {/* AI Recommended Photo Thumbnails Grid */}
      {recommendations !== null && (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3 dark:border-navy-700 dark:bg-navy-950/70 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-navy-900 dark:text-sky-300 flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-orange-500" />
              {recommendations.length > 0
                ? `${recommendations.length} Location-Verified Photos (tap to select)`
                : 'No Verified Location Photo Found'}
            </span>
            <button
              type="button"
              onClick={() => setRecommendations(null)}
              className="text-[11px] font-semibold text-slate-400 hover:text-slate-600"
            >
              Close
            </button>
          </div>

          {recommendations.length === 0 ? (
            <div className="rounded-xl border border-dashed border-navy-200 bg-white px-4 py-4 text-xs text-slate-600 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-300">
              No verified real photo matched <strong>{recommendContext?.location || recommendContext?.title}</strong>.
              To avoid showing an unrelated photo, a clean <strong>Navy &amp; Orange branded location card</strong> will be used if you leave the URL empty — or you can upload your own photo above.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {recommendations.map((rec) => {
                const isSelected = value === rec.imageUrl;
                return (
                  <button
                    key={rec.imageUrl}
                    type="button"
                    onClick={() => pickRecommendation(rec)}
                    className={`group relative overflow-hidden rounded-xl border text-left transition-all bg-white dark:bg-navy-900 ${
                      isSelected
                        ? 'border-orange-500 ring-2 ring-orange-500/40'
                        : 'border-slate-200 hover:border-sky-400 dark:border-navy-700'
                    }`}
                  >
                    <div className="relative h-24 w-full overflow-hidden bg-slate-200 dark:bg-navy-800">
                      <img
                        src={rec.thumbnailUrl}
                        alt={rec.title}
                        className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                        loading="lazy"
                      />
                      <span
                        className={`absolute left-1.5 top-1.5 rounded-full px-2 py-0.5 text-[9px] font-bold shadow-sm ${
                          rec.confidence === 'Exact match'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-sky-600 text-white'
                        }`}
                      >
                        {rec.confidence}
                      </span>
                      {isSelected && (
                        <span className="absolute right-1.5 top-1.5 rounded-full bg-orange-500 p-0.5 text-white shadow">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        </span>
                      )}
                    </div>
                    <div className="p-2">
                      <div className="text-[11px] font-semibold text-navy-900 dark:text-white line-clamp-1">
                        {rec.title}
                      </div>
                      <div className="text-[10px] text-slate-400 line-clamp-1 mt-0.5">
                        {rec.source}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Selected Photo Preview */}
      {value && !imgError && (
        <div className="space-y-1">
          <img
            src={value}
            alt="Preview"
            className="h-32 w-full max-w-xs rounded-2xl object-cover border border-slate-200 dark:border-navy-700"
            onError={() => setImgError(true)}
          />
          {selectedAttribution && (
            <p className="text-[10px] text-slate-400">Source: {selectedAttribution}</p>
          )}
        </div>
      )}

      {value && imgError && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
          This URL cannot be loaded as a direct image. Right-click the photo → <strong>Copy image address</strong>, upload a photo, or click <strong>AI Recommend Photos</strong>.
        </div>
      )}
    </div>
  );
}
