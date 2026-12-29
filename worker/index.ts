interface Env {
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
}

const SECURITY_HEADERS: Record<string, string> = {
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

async function handleWorldBankProxy(request: Request, url: URL): Promise<Response> {
  if (request.method !== 'GET') {
    return Response.json(
      { error: 'Method Not Allowed' },
      { status: 405, headers: SECURITY_HEADERS },
    );
  }

  const suffix = url.pathname.slice('/api/wb'.length) + url.search;
  if (!suffix.startsWith('/v2/')) {
    return Response.json(
      { error: 'Forbidden World Bank path' },
      { status: 403, headers: SECURITY_HEADERS },
    );
  }

  const targetUrl = `https://api.worldbank.org${suffix}`;
  try {
    const upstream = await fetch(targetUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Vitruve-PPA-Cloudflare/1.8',
      },
    });

    const headers = new Headers(SECURITY_HEADERS);
    headers.set(
      'Content-Type',
      upstream.headers.get('content-type') || 'application/json; charset=utf-8',
    );
    headers.set('Cache-Control', 'public, max-age=1800');

    return new Response(upstream.body, {
      status: upstream.status,
      headers,
    });
  } catch {
    return Response.json(
      { error: 'World Bank upstream unavailable' },
      { status: 502, headers: SECURITY_HEADERS },
    );
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/wb/')) {
      return handleWorldBankProxy(request, url);
    }

    const assetRes = await env.ASSETS.fetch(request);
    const headers = new Headers(assetRes.headers);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
      if (!headers.has(k)) headers.set(k, v);
    }
    return new Response(assetRes.body, {
      status: assetRes.status,
      statusText: assetRes.statusText,
      headers,
    });
  },
};
