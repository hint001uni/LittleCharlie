import type { TrackedItem } from '@/types/models';

const STORE_DOMAINS: [string, string][] = [
  ['chemistwarehouse.com.au', 'Chemist Warehouse'],
  ['woolworths.com.au', 'Woolworths'],
  ['coles.com.au', 'Coles'],
  ['bigw.com.au', 'Big W'],
  ['amazon.com.au', 'Amazon AU'],
  ['babybunting.com.au', 'Baby Bunting'],
  ['target.com.au', 'Target AU'],
  ['kmart.com.au', 'Kmart AU'],
  ['priceline.com.au', 'Priceline']
];

const TRACKING_PARAMS = [
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
  'fbclid', 'gclid', 'gclsrc', 'srsltid', 'ref', 'ref_', 'tag', 'qid', 'sr', 'dib', 'dib_tag', 'sprefix', 'crid', 'keywords'
];

export function cleanProductUrl(rawUrl: string): string {
  let trimmed = rawUrl.trim();
  if (!trimmed) return '';
  // Guard against accidentally concatenated duplicate URLs (e.g. "https://a/bhttps://a/b")
  const secondProto = trimmed.indexOf('http', 8);
  if (secondProto > 8 && /^https?:\/\//i.test(trimmed.slice(secondProto))) {
    trimmed = trimmed.slice(0, secondProto);
  }
  // Reject explicit non-http(s) schemes (e.g. javascript:, data:, file:)
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    return '';
  }
  try {
    const parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return '';
    }
    // Canonicalise Amazon AU product URLs to clean /dp/ASIN
    if (parsed.hostname.includes('amazon.com.au')) {
      const asin = parsed.pathname.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i);
      if (asin) {
        return `https://www.amazon.com.au/dp/${asin[1].toUpperCase()}`;
      }
    }
    for (const p of TRACKING_PARAMS) {
      parsed.searchParams.delete(p);
    }
    // Strip any remaining utm_* params
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (key.toLowerCase().startsWith('utm_')) parsed.searchParams.delete(key);
    }
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return '';
  }
}

export function parseProductFromUrl(rawUrl: string): { cleanUrl: string; store: string; guessedName: string } {
  const cleanUrl = cleanProductUrl(rawUrl);
  try {
    const parsed = new URL(cleanUrl);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    const matchedStore = STORE_DOMAINS.find(([domain]) => host.includes(domain))?.[1]
      ?? host.split('.')[0].replace(/^\w/, (c) => c.toUpperCase());

    const segments = parsed.pathname
      .split('/')
      .filter((s) => s && !['buy', 'shop', 'product', 'productdetails', 'dp', 'p', 'c', 'en', 'au'].includes(s.toLowerCase()))
      .filter((s) => !/^\d+$/.test(s) && !/^[A-Z0-9]{10}$/i.test(s));

    const slug = segments.sort((a, b) => b.length - a.length)[0] ?? '';
    const guessedName = slug
      .replace(/\.html?$/i, '')
      .replace(/[-_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\b\w/g, (c) => c.toUpperCase());

    return { cleanUrl, store: matchedStore, guessedName };
  } catch {
    return { cleanUrl, store: '', guessedName: '' };
  }
}

function tokenizeProduct(name: string): Set<string> {
  return new Set(
    name
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2 && !['the', 'and', 'for', 'pack', 'pk', 'au'].includes(w))
  );
}

export function findDuplicateTrackedItem(name: string, cleanUrl: string, existing: TrackedItem[]): TrackedItem | null {
  const cleanLower = cleanUrl.toLowerCase();
  for (const item of existing) {
    if (cleanLower && item.productUrl?.toLowerCase() === cleanLower) return item;
    if (cleanLower && item.listings?.some((l) => l.productUrl?.toLowerCase() === cleanLower)) return item;
  }

  const targetTokens = tokenizeProduct(name);
  if (targetTokens.size < 2) return null;

  let best: { item: TrackedItem; score: number } | null = null;
  for (const item of existing) {
    const tokens = tokenizeProduct(item.name);
    let overlap = 0;
    for (const t of targetTokens) {
      if (tokens.has(t)) overlap++;
    }
    const union = new Set([...targetTokens, ...tokens]).size;
    const jaccard = union > 0 ? overlap / union : 0;
    if (jaccard >= 0.55 && (!best || jaccard > best.score)) {
      best = { item, score: jaccard };
    }
  }
  return best?.item ?? null;
}
