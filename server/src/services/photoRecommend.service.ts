import { env } from '../config/env.js';

export type PhotoMatchConfidence = 'Exact match' | 'Region match';

export interface RecommendedPhoto {
  imageUrl: string;
  thumbnailUrl: string;
  title: string;
  attribution: string;
  source: 'Wikimedia Commons' | 'Wikipedia' | 'Unsplash' | 'Pexels';
  confidence: PhotoMatchConfidence;
  score: number;
}

export interface RecommendPhotoInput {
  title?: string;
  location?: string;
  region?: string;
  description?: string;
  kind?: 'tour' | 'hotel';
  limit?: number;
}

export interface RecommendPhotoResult {
  photos: RecommendedPhoto[];
  queriesTried: string[];
  hasExactOrRegionMatch: boolean;
}

const USER_AGENT = 'TOURIFY/1.0 (https://tour-planning-ivory.vercel.app; contact@tourify.example)';

// 30-minute in-memory cache so repeated searches stay fast and polite to Wikimedia/Wikipedia
const REC_CACHE = new Map<string, { expiresAt: number; result: RecommendPhotoResult }>();
const CACHE_TTL_MS = 30 * 60_000;

// Related place clusters that should NOT reject each other
const SAME_CLUSTER_GROUPS: string[][] = [
  ['sasan', 'gir', 'talala', 'junagadh', 'girnar', 'somnath', 'veraval', 'devalia', 'bhojde'],
  ['udaipur', 'pichola', 'fateh sagar', 'mewar'],
  ['jaipur', 'amber', 'amer', 'hawa mahal', 'nahargarh', 'pink city'],
  ['goa', 'panaji', 'calangute', 'baga', 'aguada', 'fontainhas'],
  ['manali', 'solang', 'rohtang', 'kullu', 'himachal'],
  ['leh', 'ladakh', 'pangong', 'nubra', 'khardung'],
  ['alleppey', 'alappuzha', 'munnar', 'kerala', 'vembanad'],
];

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'into', 'over', 'near', 'tour', 'tours',
  'package', 'packages', 'trip', 'trips', 'travel', 'day', 'days', 'night', 'nights',
  'best', 'top', 'full', 'half', 'special', 'explore', 'visit', 'experience',
  'hotel', 'hotels', 'resort', 'resorts', 'stay', 'stays', 'room', 'rooms',
  'deluxe', 'luxury', 'budget', 'inn', 'lodge', 'villa', 'villas', 'guest',
  'house', 'premium', 'grand', 'new', 'old', 'our', 'your', 'this', 'that',
  'india', 'indian', 'city', 'town', 'village', 'district', 'state', 'area',
  'plan', 'booking', 'pass', 'guided', 'private', 'group', 'family', 'couple',
  'ac', 'coach', 'guide', 'bus', 'car', 'free', 'breakfast', 'wifi',
]);

// Same-geography fallback landmarks (never cross-state unrelated fallbacks!)
const REGIONAL_LANDMARKS: Record<string, { region: string; landmark: string }> = {
  sasan: { region: 'Gujarat', landmark: 'Gir National Park Gujarat' },
  gir: { region: 'Gujarat', landmark: 'Gir National Park Gujarat' },
  talala: { region: 'Gujarat', landmark: 'Sasan Gir National Park Gujarat' },
  junagadh: { region: 'Gujarat', landmark: 'Girnar Junagadh Gujarat' },
  girnar: { region: 'Gujarat', landmark: 'Girnar Junagadh Gujarat' },
  somnath: { region: 'Gujarat', landmark: 'Somnath Temple Gujarat' },
  veraval: { region: 'Gujarat', landmark: 'Somnath Temple Veraval Gujarat' },
  dwarka: { region: 'Gujarat', landmark: 'Dwarkadhish Temple Dwarka Gujarat' },
  diu: { region: 'Gujarat', landmark: 'Diu Fort Beach Gujarat' },
  kutch: { region: 'Gujarat', landmark: 'Rann of Kutch Gujarat' },
  bhuj: { region: 'Gujarat', landmark: 'Rann of Kutch Bhuj Gujarat' },
  saputara: { region: 'Gujarat', landmark: 'Saputara Hill Station Gujarat' },
  statue: { region: 'Gujarat', landmark: 'Statue of Unity Kevadia Gujarat' },
  kevadia: { region: 'Gujarat', landmark: 'Statue of Unity Gujarat' },
  ekta: { region: 'Gujarat', landmark: 'Statue of Unity Gujarat' },
  udaipur: { region: 'Rajasthan', landmark: 'Lake Pichola Udaipur Rajasthan' },
  jaipur: { region: 'Rajasthan', landmark: 'Hawa Mahal Jaipur Rajasthan' },
  jodhpur: { region: 'Rajasthan', landmark: 'Mehrangarh Fort Jodhpur Rajasthan' },
  jaisalmer: { region: 'Rajasthan', landmark: 'Jaisalmer Fort Rajasthan' },
  mount: { region: 'Rajasthan', landmark: 'Mount Abu Rajasthan' },
  abu: { region: 'Rajasthan', landmark: 'Mount Abu Rajasthan' },
  goa: { region: 'Goa', landmark: 'Goa Beach Fort Aguada' },
  panaji: { region: 'Goa', landmark: 'Panaji Fontainhas Goa' },
  manali: { region: 'Himachal Pradesh', landmark: 'Manali Solang Valley Himachal' },
  shimla: { region: 'Himachal Pradesh', landmark: 'Shimla Ridge Himachal Pradesh' },
  leh: { region: 'Ladakh', landmark: 'Pangong Lake Leh Ladakh' },
  ladakh: { region: 'Ladakh', landmark: 'Pangong Lake Ladakh' },
  alleppey: { region: 'Kerala', landmark: 'Alleppey Backwaters Houseboat Kerala' },
  alappuzha: { region: 'Kerala', landmark: 'Alappuzha Backwaters Kerala' },
  munnar: { region: 'Kerala', landmark: 'Munnar Tea Gardens Kerala' },
  varanasi: { region: 'Uttar Pradesh', landmark: 'Varanasi Ghats Ganga' },
  rishikesh: { region: 'Uttarakhand', landmark: 'Rishikesh Ganga Uttarakhand' },
  agra: { region: 'Uttar Pradesh', landmark: 'Taj Mahal Agra' },
  mysore: { region: 'Karnataka', landmark: 'Mysore Palace Karnataka' },
  mysuru: { region: 'Karnataka', landmark: 'Mysuru Palace Karnataka' },
  hampi: { region: 'Karnataka', landmark: 'Hampi Ruins Karnataka' },
  ooty: { region: 'Tamil Nadu', landmark: 'Ooty Nilgiris Tamil Nadu' },
};

// Known iconic places/regions used to REJECT cross-city mismatches
const CONFLICT_PLACES: string[] = [
  'ladakh', 'leh', 'pangong', 'spiti', 'hawa mahal', 'jaipur', 'udaipur',
  'pichola', 'jodhpur', 'jaisalmer', 'taj mahal', 'agra', 'varanasi',
  'alleppey', 'alappuzha', 'munnar', 'kerala', 'goa', 'manali', 'solang',
  'shimla', 'kashmir', 'gulmarg', 'darjeeling', 'sikkim', 'mysore', 'hampi',
  'ooty', 'kanyakumari', 'andaman', 'havelock', 'rishikesh', 'haridwar',
  'somnath', 'dwarka', 'sasan', 'gir', 'kutch', 'swiss', 'alps', 'europe',
  'bali', 'maldives', 'dubai', 'thailand', 'paris', 'london', 'tokyo',
  'new york', 'canada', 'nepal', 'everest', 'tibet', 'bhutan', 'china',
  'pakistan', 'bangladesh', 'sri lanka', 'california', 'colorado', 'africa',
  'kenya', 'tanzania', 'serengeti', 'kruger', 'masai mara',
];

const BAD_TITLE_RE =
  /\b(map|logo|icon|flag|coat of arms|emblem|seal|stamp|coin|banknote|diagram|chart|graph|plan|blueprint|plaque|signboard|sign|banner|poster|flyer|ticket|certificate|document|manuscript|page|book|newspaper|screenshot|portrait|headshot|selfie|grave|cemetery|obituary|statue inscription|wiki|stub|svg|pdf|vector|illustration|drawing|sketch|cartoon|clipart|painting|prime minister|chief minister|president|minister|speech|rally|inaugurat|conference|summit|election|sack of|battle of|attack on|war of|pooja|praying|biography|politician|actor|actress|singer|cricketer|footballer)\b/i;

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

function stripHtml(text: string): string {
  return text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function cleanFileTitle(rawTitle: string): string {
  return rawTitle
    .replace(/^File:/i, '')
    .replace(/\.(jpe?g|png|webp|gif|svg|tif?f)$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const ACTIVITY_WORDS = [
  'safari', 'lion', 'lions', 'wildlife', 'temple', 'beach', 'fort', 'palace',
  'lake', 'backwaters', 'houseboat', 'waterfall', 'falls', 'mountain', 'hill',
  'forest', 'national park', 'sanctuary', 'desert', 'rann', 'ghat', 'cave',
  'island', 'valley', 'river', 'dam', 'garden', 'museum', 'monastery',
  'heritage', 'sunset', 'cruise', 'boat', 'trek', 'camping', 'camp',
];

export function buildRankedQueries(input: RecommendPhotoInput): {
  queries: string[];
  placeTokens: string[];
  regionTokens: string[];
  activityTokens: string[];
  landmarkFallbackTokens: string[];
  allRequestedText: string;
} {
  const title = (input.title || '').trim();
  const location = (input.location || '').trim();
  const region = (input.region || '').trim();
  const description = (input.description || '').trim();
  const allRequestedText = `${location} ${title} ${region} ${description}`.toLowerCase();

  const rawLocTokens = tokenize(location);
  const rawTitleTokens = tokenize(title);
  const rawDescTokens = tokenize(description);
  const rawRegionTokens = tokenize(region);

  // Detect known regional landmark ONLY from the requested location or title
  let matchedLandmark: { region: string; landmark: string } | null = null;
  for (const tok of [...rawLocTokens, ...rawTitleTokens]) {
    if (REGIONAL_LANDMARKS[tok]) {
      matchedLandmark = REGIONAL_LANDMARKS[tok];
      break;
    }
  }

  const inferredRegion = region || matchedLandmark?.region || '';
  const regionTokens = Array.from(new Set([...rawRegionTokens, ...tokenize(inferredRegion)]));
  const placeTokens = Array.from(
    new Set(rawLocTokens.length > 0 ? rawLocTokens : rawTitleTokens.filter((w) => !ACTIVITY_WORDS.includes(w)).slice(0, 3))
  );
  const activityTokens = Array.from(
    new Set([...rawTitleTokens, ...rawDescTokens].filter((w) => ACTIVITY_WORDS.includes(w)))
  ).slice(0, 2);

  const primaryPlace = location || placeTokens.join(' ');
  const queries: string[] = [];
  const pushUnique = (q: string) => {
    const clean = q.replace(/\s+/g, ' ').trim();
    if (clean.length >= 3 && !queries.some((existing) => existing.toLowerCase() === clean.toLowerCase())) {
      queries.push(clean);
    }
  };

  // 1) Exact place + activity (e.g. "Sasan Gir safari lion")
  if (primaryPlace && activityTokens.length > 0) {
    pushUnique(`${primaryPlace} ${activityTokens.join(' ')}`);
  } else if (primaryPlace && title && !title.toLowerCase().includes(primaryPlace.toLowerCase())) {
    const shortTitle = rawTitleTokens.slice(0, 2).join(' ');
    if (shortTitle) pushUnique(`${primaryPlace} ${shortTitle}`);
  } else if (title && !primaryPlace) {
    pushUnique(title);
  }

  // 2) City / Location + state/region (e.g. "Sasan Gir Gujarat", "Somnath Gujarat", "Udaipur Rajasthan")
  if (primaryPlace && inferredRegion && !primaryPlace.toLowerCase().includes(inferredRegion.toLowerCase())) {
    pushUnique(`${primaryPlace} ${inferredRegion}`);
  }
  // Avoid ultra-ambiguous single words like bare "sasan" (common first name) when we already have a regional query
  const isAmbiguousSingle = primaryPlace.trim().toLowerCase() === 'sasan';
  if (primaryPlace && !isAmbiguousSingle) {
    pushUnique(primaryPlace);
  }

  // 3) Same-area landmark / district fallback (only run if steps 1 & 2 yield insufficient matches)
  const GENERIC_LANDMARK_WORDS = new Set([
    'national', 'park', 'sanctuary', 'temple', 'fort', 'beach', 'lake', 'backwaters',
    'houseboat', 'hill', 'station', 'falls', 'ghat', 'ghats', 'ruins', 'palace',
    'garden', 'gardens', 'tea', 'river', 'dam', 'ridge', 'valley', 'statue', 'unity',
    'rann', 'gujarat', 'rajasthan', 'kerala', 'himachal', 'pradesh', 'uttar', 'karnataka',
    'tamil', 'nadu', 'uttarakhand', 'ladakh', 'goa',
  ]);
  const landmarkFallbackTokens: string[] = [];
  if (matchedLandmark) {
    pushUnique(matchedLandmark.landmark);
    landmarkFallbackTokens.push(
      ...tokenize(matchedLandmark.landmark).filter((t) => !GENERIC_LANDMARK_WORDS.has(t))
    );
  }

  return {
    queries,
    placeTokens,
    regionTokens,
    activityTokens,
    landmarkFallbackTokens: Array.from(new Set(landmarkFallbackTokens)),
    allRequestedText,
  };
}

interface RawCandidate {
  imageUrl: string;
  thumbnailUrl: string;
  title: string;
  metaText: string;
  attribution: string;
  source: RecommendedPhoto['source'];
  width: number;
  height: number;
  fromLandmarkFallback: boolean;
}

export function scorePhotoCandidate(
  cand: RawCandidate,
  ctx: ReturnType<typeof buildRankedQueries>
): { accepted: boolean; score: number; confidence: PhotoMatchConfidence } {
  const haystack = `${cand.title} ${cand.metaText}`.toLowerCase();

  // Reject bad/non-photo assets
  if (BAD_TITLE_RE.test(cand.title)) {
    return { accepted: false, score: 0, confidence: 'Region match' };
  }
  if (cand.width > 0 && cand.height > 0 && (cand.width < 380 || cand.height < 220)) {
    return { accepted: false, score: 0, confidence: 'Region match' };
  }
  // Reject extreme vertical strips/banners
  if (cand.width > 0 && cand.height > 0) {
    const ratio = cand.width / cand.height;
    if (ratio < 0.6 || ratio > 2.6) {
      return { accepted: false, score: 0, confidence: 'Region match' };
    }
  }

  // Reject photos whose TITLE explicitly names a conflicting city/state/country
  const allowedText = `${ctx.allRequestedText} ${ctx.landmarkFallbackTokens.join(' ')}`;
  const sameClusterTokens = new Set<string>();
  for (const group of SAME_CLUSTER_GROUPS) {
    if (group.some((item) => new RegExp(`\\b${item}\\b`, 'i').test(allowedText))) {
      for (const item of group) sameClusterTokens.add(item);
    }
  }
  const titleLower = cand.title.toLowerCase();
  for (const conflict of CONFLICT_PLACES) {
    if (sameClusterTokens.has(conflict)) continue;
    const conflictRe = new RegExp(`\\b${conflict.replace(/\s+/g, '\\s+')}\\b`, 'i');
    if (conflictRe.test(titleLower) && !conflictRe.test(allowedText)) {
      return { accepted: false, score: 0, confidence: 'Region match' };
    }
  }

  // Check exact place token match (e.g. "gir", "sasan", "somnath", "talala", "udaipur")
  let placeHits = 0;
  let titlePlaceHits = 0;
  for (const tok of ctx.placeTokens) {
    const re = new RegExp(`\\b${tok}\\b`, 'i');
    if (re.test(haystack)) placeHits++;
    if (re.test(cand.title)) titlePlaceHits++;
  }

  let landmarkHits = 0;
  for (const tok of ctx.landmarkFallbackTokens) {
    if (ctx.regionTokens.includes(tok)) continue;
    const re = new RegExp(`\\b${tok}\\b`, 'i');
    if (re.test(haystack)) landmarkHits++;
  }

  let regionHits = 0;
  for (const tok of ctx.regionTokens) {
    const re = new RegExp(`\\b${tok}\\b`, 'i');
    if (re.test(haystack)) regionHits++;
  }

  let activityHits = 0;
  for (const tok of ctx.activityTokens) {
    const re = new RegExp(`\\b${tok}\\b`, 'i');
    if (re.test(haystack)) activityHits++;
  }

  // Strict acceptance gate: MUST match either the requested place OR its same-area landmark fallback
  // Never accept a photo solely because it says "India" or "mountain" or even just "Gujarat"!
  // For ambiguous tokens (e.g. bare "sasan" which is also a first name), require regional/landmark context.
  const onlySasanWithoutContext =
    ctx.placeTokens.length === 1 &&
    ctx.placeTokens[0] === 'sasan' &&
    regionHits === 0 &&
    landmarkHits === 0 &&
    !/\bgir\b/i.test(haystack);
  const isExact = placeHits > 0 && !onlySasanWithoutContext;
  const isRegion = !isExact && (cand.fromLandmarkFallback || onlySasanWithoutContext) && landmarkHits > 0;

  if (!isExact && !isRegion) {
    return { accepted: false, score: 0, confidence: 'Region match' };
  }

  let score = 0;
  if (isExact) score += 50 + placeHits * 20 + titlePlaceHits * 15;
  if (isRegion) score += 25 + landmarkHits * 15;
  score += regionHits * 10;
  score += activityHits * 18;
  // Prefer landscape photographs for tour cards
  if (cand.width > cand.height) score += 8;

  return {
    accepted: true,
    score,
    confidence: isExact ? 'Exact match' : 'Region match',
  };
}

async function fetchJsonWithTimeout(url: string, headers: Record<string, string> = {}): Promise<any | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', ...headers },
        signal: controller.signal,
      });
      if (res.status === 429 && attempt === 0) {
        await new Promise((r) => setTimeout(r, 600));
        continue;
      }
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

async function searchWikimediaCommons(query: string, fromLandmarkFallback: boolean): Promise<RawCandidate[]> {
  const url =
    'https://commons.wikimedia.org/w/api.php?' +
    new URLSearchParams({
      action: 'query',
      generator: 'search',
      gsrnamespace: '6',
      gsrlimit: '16',
      gsrsearch: `${query} filetype:bitmap`,
      prop: 'imageinfo',
      iiprop: 'url|mime|size|extmetadata',
      iiurlwidth: '720',
      format: 'json',
    }).toString();

  const data = await fetchJsonWithTimeout(url);
  const pages = data?.query?.pages;
  if (!pages || typeof pages !== 'object') return [];

  const out: RawCandidate[] = [];
  for (const page of Object.values(pages) as any[]) {
    const info = page?.imageinfo?.[0];
    if (!info) continue;
    const mime = String(info.mime || '');
    if (!/^image\/(jpeg|png|webp)$/i.test(mime)) continue;

    const imageUrl = String(info.thumburl || info.url || '');
    const thumbnailUrl = String(info.thumburl || info.url || '');
    if (!imageUrl || !/^https?:\/\//i.test(imageUrl)) continue;

    const ext = info.extmetadata || {};
    const title = cleanFileTitle(String(page.title || ''));
    const desc = stripHtml(String(ext.ImageDescription?.value || ''));
    const categories = stripHtml(String(ext.Categories?.value || '')).replace(/\|/g, ' ');
    const artist = stripHtml(String(ext.Artist?.value || '')).slice(0, 60);
    const license = stripHtml(String(ext.LicenseShortName?.value || 'CC')).slice(0, 30);

    out.push({
      imageUrl,
      thumbnailUrl,
      title,
      metaText: `${desc} ${categories}`,
      attribution: artist ? `${artist} · ${license} (Wikimedia Commons)` : `${license} · Wikimedia Commons`,
      source: 'Wikimedia Commons',
      width: Number(info.thumbwidth || info.width || 0),
      height: Number(info.thumbheight || info.height || 0),
      fromLandmarkFallback,
    });
  }
  return out;
}

async function searchWikipediaLeadImages(query: string, fromLandmarkFallback: boolean): Promise<RawCandidate[]> {
  const url =
    'https://en.wikipedia.org/w/api.php?' +
    new URLSearchParams({
      action: 'query',
      generator: 'search',
      gsrlimit: '8',
      gsrsearch: query,
      prop: 'pageimages|extracts',
      piprop: 'thumbnail',
      pithumbsize: '800',
      exintro: '1',
      explaintext: '1',
      exlimit: '8',
      exsentences: '2',
      format: 'json',
    }).toString();

  const data = await fetchJsonWithTimeout(url);
  const pages = data?.query?.pages;
  if (!pages || typeof pages !== 'object') return [];

  const out: RawCandidate[] = [];
  for (const page of Object.values(pages) as any[]) {
    const thumb = page?.thumbnail;
    if (!thumb?.source) continue;
    const src = String(thumb.source);
    if (!/\.(jpe?g|png|webp)/i.test(src)) continue;

    const title = String(page.title || '').trim();
    const extract = String(page.extract || '').trim();

    out.push({
      imageUrl: src,
      thumbnailUrl: src,
      title,
      metaText: extract,
      attribution: 'Wikipedia / Wikimedia Commons',
      source: 'Wikipedia',
      width: Number(thumb.width || 0),
      height: Number(thumb.height || 0),
      fromLandmarkFallback,
    });
  }
  return out;
}

async function searchUnsplashOptional(query: string, fromLandmarkFallback: boolean): Promise<RawCandidate[]> {
  if (!env.UNSPLASH_ACCESS_KEY) return [];
  const url =
    'https://api.unsplash.com/search/photos?' +
    new URLSearchParams({ query, per_page: '8', orientation: 'landscape' }).toString();
  const data = await fetchJsonWithTimeout(url, { Authorization: `Client-ID ${env.UNSPLASH_ACCESS_KEY}` });
  const results = Array.isArray(data?.results) ? data.results : [];
  return results.map((r: any) => ({
    imageUrl: String(r.urls?.regular || ''),
    thumbnailUrl: String(r.urls?.small || r.urls?.regular || ''),
    title: String(r.description || r.alt_description || query),
    metaText: `${r.alt_description || ''} ${r.location?.name || ''} ${(r.tags || []).map((t: any) => t.title).join(' ')}`,
    attribution: `Photo by ${r.user?.name || 'Unsplash Creator'} · Unsplash`,
    source: 'Unsplash' as const,
    width: Number(r.width || 0),
    height: Number(r.height || 0),
    fromLandmarkFallback,
  }));
}

async function searchPexelsOptional(query: string, fromLandmarkFallback: boolean): Promise<RawCandidate[]> {
  if (!env.PEXELS_API_KEY) return [];
  const url =
    'https://api.pexels.com/v1/search?' +
    new URLSearchParams({ query, per_page: '8', orientation: 'landscape' }).toString();
  const data = await fetchJsonWithTimeout(url, { Authorization: env.PEXELS_API_KEY });
  const results = Array.isArray(data?.photos) ? data.photos : [];
  return results.map((p: any) => ({
    imageUrl: String(p.src?.large || ''),
    thumbnailUrl: String(p.src?.medium || p.src?.large || ''),
    title: String(p.alt || query),
    metaText: String(p.alt || ''),
    attribution: `Photo by ${p.photographer || 'Pexels Creator'} · Pexels`,
    source: 'Pexels' as const,
    width: Number(p.width || 0),
    height: Number(p.height || 0),
    fromLandmarkFallback,
  }));
}

export async function recommendPhotos(input: RecommendPhotoInput): Promise<RecommendPhotoResult> {
  const limit = Math.min(Math.max(input.limit ?? 6, 1), 8);
  const cacheKey = JSON.stringify({
    t: (input.title || '').trim().toLowerCase(),
    l: (input.location || '').trim().toLowerCase(),
    r: (input.region || '').trim().toLowerCase(),
    k: input.kind || 'tour',
    lim: limit,
  });
  const cached = REC_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  const ctx = buildRankedQueries(input);
  if (ctx.queries.length === 0 || ctx.placeTokens.length === 0) {
    return { photos: [], queriesTried: [], hasExactOrRegionMatch: false };
  }

  const seenUrls = new Set<string>();
  const scored: RecommendedPhoto[] = [];
  const queriesTried: string[] = [];

  for (let i = 0; i < ctx.queries.length; i++) {
    const q = ctx.queries[i];
    const isLandmarkFallback =
      ctx.landmarkFallbackTokens.length > 0 &&
      i === ctx.queries.length - 1 &&
      !ctx.placeTokens.some((tok) => q.toLowerCase().includes(tok));

    // Only run the landmark fallback if primary queries produced fewer than 3 good matches
    if (isLandmarkFallback && scored.length >= 3) {
      break;
    }

    queriesTried.push(q);
    // Run Wikimedia Commons first; only hit Wikipedia/optional APIs if we still need more candidates
    const commons = await searchWikimediaCommons(q, isLandmarkFallback);
    const wiki = commons.length < limit ? await searchWikipediaLeadImages(q, isLandmarkFallback) : [];
    const [unsplash, pexels] = await Promise.all([
      searchUnsplashOptional(q, isLandmarkFallback),
      searchPexelsOptional(q, isLandmarkFallback),
    ]);

    for (const cand of [...commons, ...wiki, ...unsplash, ...pexels]) {
      const key = cand.imageUrl.split('?')[0].toLowerCase();
      if (!cand.imageUrl || seenUrls.has(key)) continue;

      const check = scorePhotoCandidate(cand, ctx);
      if (!check.accepted) continue;

      seenUrls.add(key);
      scored.push({
        imageUrl: cand.imageUrl,
        thumbnailUrl: cand.thumbnailUrl,
        title: cand.title.slice(0, 90),
        attribution: cand.attribution,
        source: cand.source,
        confidence: check.confidence,
        score: check.score,
      });
    }

    // Stop early if we already have plenty of high-scoring Exact matches
    const exactCount = scored.filter((p) => p.confidence === 'Exact match').length;
    if (exactCount >= limit) break;
  }

  scored.sort((a, b) => {
    if (a.confidence !== b.confidence) return a.confidence === 'Exact match' ? -1 : 1;
    return b.score - a.score;
  });

  const photos = scored.slice(0, limit);
  const result: RecommendPhotoResult = {
    photos,
    queriesTried,
    hasExactOrRegionMatch: photos.length > 0,
  };
  REC_CACHE.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, result });
  return result;
}
