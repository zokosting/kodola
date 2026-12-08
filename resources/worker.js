// Proxy CORS mínimo para Kodola, para Cloudflare Workers (plan gratuito).
// Solo permite consultar emisora.org.es e api.instant.audio y nunca cachea.
const ALLOWED = ['https://emisora.org.es/', 'https://api.instant.audio/'];
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': '*'
};

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });

    const target = new URL(request.url).searchParams.get('url');
    if (!target || !ALLOWED.some(a => target.startsWith(a))) {
      return new Response('Forbidden', { status: 403, headers: CORS });
    }

    const upstream = await fetch(target, {
      headers: {
        'Referer': 'https://emisora.org.es/',
        'Origin': 'https://emisora.org.es',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
        'Accept': 'application/json, text/html, */*'
      },
      cf: { cacheTtl: 0, cacheEverything: false }
    });

    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        ...CORS,
        'Content-Type': upstream.headers.get('Content-Type') || 'text/plain',
        'Cache-Control': 'no-store'
      }
    });
  }
};
