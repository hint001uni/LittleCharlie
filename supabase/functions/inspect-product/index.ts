// Supabase Edge Function: Best-effort AU/global product URL metadata & price inspector
// Blocks private/local network hosts (SSRF-safe), 6s timeout, 512 KB cap.

function isPrivateHost(host: string): boolean {
  return (
    host === 'localhost' ||
    host.endsWith('.local') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host.startsWith('[')
  );
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'authorization, apikey, content-type'
      }
    });
  }
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405 });

  try {
    const { url } = (await req.json()) as { url?: string };
    if (!url) return Response.json({ error: 'Missing url' }, { status: 400 });

    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    if (parsed.protocol !== 'https:' || isPrivateHost(host)) {
      return Response.json({ blocked: true, reason: 'Only public HTTPS product URLs are allowed' }, { headers: { 'Access-Control-Allow-Origin': '*' } });
    }

    const corsHeaders = { 'Access-Control-Allow-Origin': '*' };
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    const resp = await fetch(parsed.toString(), {
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-AU,en;q=0.9'
      }
    });
    clearTimeout(timer);

    if (!resp.ok) {
      return Response.json({ blocked: true, status: resp.status }, { headers: corsHeaders });
    }

    const text = (await resp.text()).slice(0, 512 * 1024);
    const ogTitle = text.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1];
    const ogImage = text.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1];
    const metaPrice =
      text.match(/<meta[^>]+property=["'](?:product|og):price:amount["'][^>]+content=["'](\d{1,4}(?:\.\d{1,2})?)["']/i)?.[1] ??
      text.match(/itemprop=["']price["'][^>]+content=["'](\d{1,4}(?:\.\d{1,2})?)["']/i)?.[1] ??
      text.match(/data-price=["'](\d{1,4}(?:\.\d{1,2})?)["']/i)?.[1] ??
      text.match(/"(?:salePrice|finalPrice|currentPrice|price)"\s*:\s*"?(\d{1,4}(?:\.\d{1,2})?)"?/)?.[1] ??
      text.match(/a-offscreen[^>]*>\s*\$\s?(\d{1,4}\.\d{2})/i)?.[1] ??
      text.match(/\$\s?(\d{1,4}\.\d{2})/)?.[1];

    return Response.json(
      {
        blocked: false,
        title: ogTitle ?? null,
        imageUrl: ogImage ?? null,
        priceAud: metaPrice ? Number(metaPrice) : null
      },
      { headers: corsHeaders }
    );
  } catch (err) {
    return Response.json({ blocked: true, reason: String(err) }, { headers: { 'Access-Control-Allow-Origin': '*' } });
  }
});
