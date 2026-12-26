import { z } from 'zod';

const SAFE_DATA_IMAGE_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i;
const MAX_DATA_URL_LENGTH = 650_000; // ~480 KB binary image after client-side compression

export const REDIRECT_SHARE_HOST_RE =
  /^https?:\/\/(www\.)?(share\.google|goo\.gl|maps\.app\.goo\.gl|bit\.ly|tinyurl\.com|t\.co|rb\.gy|cutt\.ly|is\.gd)\b/i;

export function isShareOrRedirectUrl(raw: string): boolean {
  const val = raw.trim();
  if (!val) return false;
  if (REDIRECT_SHARE_HOST_RE.test(val)) return true;
  if (/^https?:\/\/(www\.)?google\.[a-z.]+\/(url|search)\b/i.test(val)) return true;
  if (/^share\.google\//i.test(val)) return true;
  return false;
}

/**
 * Normalizes a user-pasted image URL:
 * - trims whitespace
 * - extracts real image URL from Google Images wrapper links (?imgurl=...)
 * - prepends https:// when user omits protocol (e.g. images.unsplash.com/...)
 * - leaves safe compressed data:image/*;base64 URIs untouched
 */
export function normalizeImageUrl(raw: string): string {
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
      // fall through to normal validation
    }
  }

  // Auto-prepend https:// if user pasted a bare domain path
  if (!/^https?:\/\//i.test(val) && !val.startsWith('/') && /^[a-z0-9.-]+\.[a-z]{2,}\//i.test(val)) {
    val = `https://${val}`;
  }

  return val;
}

export const safeImageUrlSchema = z
  .string()
  .trim()
  .transform((v) => normalizeImageUrl(v))
  .refine((v) => !isShareOrRedirectUrl(v), {
    message:
      'Share/redirect links like share.google/... are not direct image URLs. Paste a direct image URL (.jpg/.png/.webp), upload a photo, or click "AI Recommend Photos".',
  })
  .refine(
    (v) => {
      if (!v) return true;
      if (SAFE_DATA_IMAGE_RE.test(v)) {
        return v.length <= MAX_DATA_URL_LENGTH;
      }
      try {
        const u = new URL(v);
        return u.protocol === 'https:' || u.protocol === 'http:';
      } catch {
        return false;
      }
    },
    {
      message:
        'Please paste a valid direct image URL (https://...) or upload a JPG/PNG/WebP photo under 450 KB.',
    }
  );
