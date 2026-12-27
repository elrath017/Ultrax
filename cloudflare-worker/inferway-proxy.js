/**
 * Ultrax — Free Cloudflare Worker CORS Proxy for Inferway AI API
 *
 * Free tier: 100,000 requests/day on Cloudflare Workers (no credit card required).
 * Allows https://ultrax.web.app (desktop & mobile) to call https://api.inferway.ai
 * without browser CORS errors (supports images, chat streaming, and /models).
 * Your API key is forwarded per-request and never logged or stored by this worker.
 *
 * Setup (2 minutes):
 * 1. Go to https://dash.cloudflare.com -> Workers & Pages -> Create -> Create Worker
 * 2. Name it e.g. "ultrax-inferway-proxy" -> Deploy
 * 3. Click "Edit code", paste this entire file, click "Deploy"
 * 4. Copy your Worker URL (e.g. https://ultrax-inferway-proxy.<you>.workers.dev)
 * 5. In Ultrax -> API Key Vault -> Edit Inferway AI:
 *    - API Base URL: https://ultrax-inferway-proxy.<you>.workers.dev/v1
 *    - Turn OFF "Route through local dev proxy (/api/proxy)"
 */

const ALLOWED_ORIGINS = new Set([
  'https://ultrax.web.app',
  'https://ultrax-ai-chat.web.app',
  'https://ultrax-ai-chat.firebaseapp.com',
  'http://localhost:5173',
])

const ALLOWED_PATHS = new Set([
  '/v1/models',
  '/v1/images/generations',
  '/v1/chat/completions',
])

function getCorsHeaders(request) {
  const origin = request.headers.get('Origin') || ''
  const allowOrigin = ALLOWED_ORIGINS.has(origin) ? origin : 'https://ultrax.web.app'
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}

export default {
  async fetch(request) {
    const cors = getCorsHeaders(request)

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors })
    }

    const origin = request.headers.get('Origin') || ''
    if (origin && !ALLOWED_ORIGINS.has(origin)) {
      return new Response(JSON.stringify({ error: 'Origin not allowed.' }), {
        status: 403,
        headers: { ...cors, 'Content-Type': 'application/json' },
      })
    }

    const incomingUrl = new URL(request.url)
    const cleanPath = incomingUrl.pathname.replace(/\/+$/, '')

    const isFilePath = /^\/v1\/files\/[A-Za-z0-9._-]+$/.test(cleanPath)
    if (!ALLOWED_PATHS.has(cleanPath) && !isFilePath) {
      return new Response(
        JSON.stringify({ error: `Path not allowed: ${cleanPath || '/'}` }),
        {
          status: 404,
          headers: { ...cors, 'Content-Type': 'application/json' },
        },
      )
    }

    const expectedMethod = cleanPath === '/v1/models' || isFilePath ? 'GET' : 'POST'
    if (request.method !== expectedMethod) {
      return new Response(
        JSON.stringify({ error: `Method not allowed. Use ${expectedMethod}.` }),
        {
          status: 405,
          headers: { ...cors, 'Content-Type': 'application/json' },
        },
      )
    }

    const auth = request.headers.get('Authorization') || ''
    if (!auth.trim() && !isFilePath) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header.' }), {
        status: 401,
        headers: { ...cors, 'Content-Type': 'application/json' },
      })
    }

    try {
      const upstreamUrl = `https://api.inferway.ai${cleanPath}${incomingUrl.search}`
      const upstreamHeaders = new Headers()
      if (auth.trim()) upstreamHeaders.set('Authorization', auth)
      const contentType = request.headers.get('Content-Type')
      if (contentType) upstreamHeaders.set('Content-Type', contentType)

      const upstream = await fetch(upstreamUrl, {
        method: request.method,
        headers: upstreamHeaders,
        body: request.method === 'POST' ? request.body : undefined,
      })

      const responseHeaders = new Headers(cors)
      responseHeaders.set(
        'Content-Type',
        upstream.headers.get('Content-Type') || 'application/json',
      )
      responseHeaders.set('Cache-Control', 'no-cache')

      return new Response(upstream.body, {
        status: upstream.status,
        headers: responseHeaders,
      })
    } catch (err) {
      return new Response(
        JSON.stringify({
          error: err instanceof Error ? err.message : 'Inferway proxy request failed.',
        }),
        {
          status: 502,
          headers: { ...cors, 'Content-Type': 'application/json' },
        },
      )
    }
  },
}
