import { Router } from 'express';
import dns from 'node:dns/promises';
import net from 'node:net';

export const imageProxyRouter = Router();

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB safety cap
const TIMEOUT_MS = 8000;
const USER_AGENT =
  'Mozilla/5.0 (compatible; TOURIFY-ImageFetcher/1.0; +https://tour-planning-ivory.vercel.app)';

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  const lower = ip.toLowerCase();
  if (lower === '::1' || lower === '::' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) {
    return true;
  }
  if (lower.startsWith('::ffff:')) {
    return isPrivateIp(lower.replace('::ffff:', ''));
  }
  return false;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https URLs are allowed');
  }
  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Private hostnames are blocked');
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error('Private IP addresses are blocked');
    return parsed;
  }
  const records = await dns.lookup(host, { all: true });
  if (records.length === 0) throw new Error('Could not resolve hostname');
  for (const r of records) {
    if (isPrivateIp(r.address)) throw new Error('Host resolves to a private IP');
  }
  return parsed;
}

function extractOgImage(html: string, baseUrl: string): string | null {
  const patterns = [
    /<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image(?::secure_url)?["']/i,
    /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image["']/i,
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]) {
      try {
        const cleaned = m[1].replace(/&amp;/g, '&').trim();
        return new URL(cleaned, baseUrl).toString();
      } catch {
        continue;
      }
    }
  }
  return null;
}

async function fetchWithSafety(urlStr: string): Promise<Response> {
  const parsed = await assertSafePublicUrl(urlStr);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(parsed.toString(), {
      headers: { 'User-Agent': USER_AGENT, Accept: 'image/*,text/html;q=0.9,*/*;q=0.5' },
      redirect: 'follow',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

imageProxyRouter.get('/', async (req, res) => {
  const raw = String(req.query.url || '').trim();
  if (!raw) {
    return res.status(400).json({ error: 'Missing url parameter' });
  }

  try {
    let targetUrl = raw;
    if (!/^https?:\/\//i.test(targetUrl) && /^[a-z0-9.-]+\.[a-z]{2,}\//i.test(targetUrl)) {
      targetUrl = `https://${targetUrl}`;
    }

    // Unwrap Google Images imgres links immediately
    if (/^https?:\/\/(www\.)?google\./i.test(targetUrl) && targetUrl.includes('imgurl=')) {
      try {
        const inner = new URL(targetUrl).searchParams.get('imgurl');
        if (inner && /^https?:\/\//i.test(inner)) targetUrl = inner;
      } catch {
        // continue
      }
    }

    let upstream = await fetchWithSafety(targetUrl);
    if (!upstream.ok) {
      return res.status(404).json({ error: 'Could not load remote image' });
    }

    // Re-check final redirected URL isn't private
    if (upstream.url) {
      await assertSafePublicUrl(upstream.url);
    }

    let contentType = (upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();

    // If URL is a webpage (e.g. share.google, blog post, Unsplash page), extract og:image and fetch it
    if (contentType.includes('text/html')) {
      const html = (await upstream.text()).slice(0, 150_000);
      const ogImg = extractOgImage(html, upstream.url || targetUrl);
      if (!ogImg) {
        return res.status(404).json({ error: 'No image found at that URL' });
      }
      upstream = await fetchWithSafety(ogImg);
      if (!upstream.ok) {
        return res.status(404).json({ error: 'Extracted image could not be loaded' });
      }
      if (upstream.url) await assertSafePublicUrl(upstream.url);
      contentType = (upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    }

    if (!contentType.startsWith('image/')) {
      return res.status(415).json({ error: 'URL did not return a valid image' });
    }
    if (contentType === 'image/svg+xml') {
      return res.status(415).json({ error: 'SVG images are not proxied for security reasons' });
    }

    const declaredLength = Number(upstream.headers.get('content-length') || 0);
    if (declaredLength > MAX_BYTES) {
      return res.status(413).json({ error: 'Remote image is too large (max 5 MB)' });
    }

    const arrayBuf = await upstream.arrayBuffer();
    if (arrayBuf.byteLength > MAX_BYTES) {
      return res.status(413).json({ error: 'Remote image is too large (max 5 MB)' });
    }

    res.setHeader('Content-Type', contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.send(Buffer.from(arrayBuf));
  } catch {
    return res.status(400).json({ error: 'Unable to fetch image from that URL' });
  }
});
