// Cloudflare Worker: keeps the Gemini key secret and passes the site's requests to Gemini.
// Paste this into a new Worker on cloudflare.com, then add the key as a secret named GEMINI_API_KEY.
// Only the sites listed below can use it.

const ALLOWED_ORIGINS = ['https://mariacrfsp.github.io'];

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowed = ALLOWED_ORIGINS.includes(origin);
    const cors = {
      'Access-Control-Allow-Origin': allowed ? origin : ALLOWED_ORIGINS[0],
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'content-type',
    };

    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (request.method !== 'POST' || !allowed) return new Response('Not allowed', { status: 403, headers: cors });

    let data;
    try {
      data = await request.json();
    } catch {
      return new Response('Bad request', { status: 400, headers: cors });
    }

    const model = String(data.model || 'gemini-4-hydrogen').replace(/[^a-z0-9.\-]/gi, '');
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: JSON.stringify(data.request),
    });

    return new Response(res.body, { status: res.status, headers: { ...cors, 'content-type': 'application/json' } });
  },
};
