import { useEffect, useState } from 'react';
import { Building2, Compass, MapPin, Trees, Utensils } from 'lucide-react';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api';
const LEGACY_MOUNTAIN_FALLBACK = 'photo-1506905925346-21bda4d32df4';
const MOUNTAIN_KEYWORDS = /manali|solang|ladakh|leh|shimla|kashmir|gulmarg|spiti|himalaya|mountain|snow|trek|alpine|mussoorie|nainital|darjeeling|sikkim|kedarnath|badrinath/i;

export function shouldUsePlaceholder(src: string | null | undefined, label?: string, location?: string): boolean {
  const val = (src || '').trim();
  if (!val) return true;
  if (val.includes(LEGACY_MOUNTAIN_FALLBACK)) {
    const text = `${label || ''} ${location || ''}`;
    if (!MOUNTAIN_KEYWORDS.test(text)) return true;
  }
  return false;
}

interface SmartImageProps {
  src?: string | null;
  alt: string;
  location?: string;
  category?: 'tour' | 'hotel' | 'food' | 'destination';
  className?: string;
}

export function SmartImage({
  src,
  alt,
  location,
  category = 'tour',
  className = 'h-full w-full object-cover',
}: SmartImageProps) {
  const [triedProxy, setTriedProxy] = useState(false);
  const [failed, setFailed] = useState(false);

  const rawSrc = (src || '').trim();
  const isHttp = /^https?:\/\//i.test(rawSrc);

  useEffect(() => {
    setTriedProxy(false);
    setFailed(false);
  }, [rawSrc]);

  const showFallback = failed || shouldUsePlaceholder(rawSrc, alt, location);

  if (showFallback) {
    const displayPlace = (location || alt || 'TOURIFY').trim();
    const isWildlife = /gir|sasan|talala|safari|lion|wildlife|forest|park|sanctuary/i.test(`${alt} ${location || ''}`);
    const Icon =
      category === 'hotel'
        ? Building2
        : category === 'food'
        ? Utensils
        : isWildlife
        ? Trees
        : Compass;

    return (
      <div
        className={`${className} relative flex flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-navy-950 via-navy-900 to-navy-800 px-4 py-6 text-center text-white select-none`}
        role="img"
        aria-label={alt}
      >
        <div className="pointer-events-none absolute -right-6 -top-6 h-24 w-24 rounded-full bg-orange-500/25 blur-xl" />
        <div className="pointer-events-none absolute -bottom-6 -left-6 h-24 w-24 rounded-full bg-sky-500/15 blur-xl" />
        <span className="relative flex h-12 w-12 items-center justify-center rounded-2xl border border-orange-400/40 bg-orange-500/20 text-orange-400 shadow-sm">
          <Icon className="h-6 w-6" />
        </span>
        <div className="relative mt-2.5 flex items-center justify-center gap-1 font-display text-sm font-extrabold tracking-tight text-white max-w-full">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-orange-400" />
          <span className="truncate">{displayPlace}</span>
        </div>
        <span className="relative mt-1 rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-orange-200">
          {category === 'hotel' ? 'Stay Partner' : category === 'food' ? 'Local Dining' : isWildlife ? 'Wildlife & Safari' : 'Tour Destination'}
        </span>
      </div>
    );
  }

  const resolvedSrc =
    triedProxy && isHttp
      ? `${API_BASE}/image-proxy?url=${encodeURIComponent(rawSrc)}`
      : rawSrc;

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      className={className}
      loading="lazy"
      onError={() => {
        // Auto-retry once through our server-side image proxy (handles hotlink blocks & share/webpage links)
        if (!triedProxy && isHttp) {
          setTriedProxy(true);
        } else {
          setFailed(true);
        }
      }}
    />
  );
}
