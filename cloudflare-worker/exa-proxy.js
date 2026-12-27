/**
 * Ultrax — Free Cloudflare Worker CORS Proxy for Exa Search API
 *
 * Free tier: 100,000 requests/day on Cloudflare Workers (no credit card required).
 * Allows https://ultrax.web.app (and local dev) to call https://api.exa.ai/search
 * without browser CORS errors. Your Exa API key is forwarded per-request and
 * never logged or stored by this worker.
 */

const ALLOWED_ORIGINS = new Set([
  'https://ultrax.web.app',
  'https://ultrax-ai-chat.web.app',
  'https://ultrax-ai-chat.firebaseapp.com',
  'http://localhost:5173',
])

const MAX_BODY_BYTES = 64 * 1024

function getCorsHeaders(request) {
  const origin = request.headers.get('Origin') || ''
  const allowOrigin = ALLOWED_ORIGINS.has(origin) ? origin : 'https://ultrax.web.app'
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, x-api-key',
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

    if (request.method !== 'POST') {
      return new Response(JSON.stringify({ error: 'Method not allowed. Use POST.' }), {
        status: 405,
        headers: { ...cors, 'Content-Type': 'application/json' },
      })
    }

    const origin = request.headers.get('Origin') || ''
    if (origin && !ALLOWED_ORIGINS.has(origin)) {
      return new Response(JSON.stringify({ error: 'Origin not allowed.' }), {
        status: 403,
        headers: { ...cors, 'Content-Type': 'application/json' },
      })
    }

    const apiKey = request.headers.get('x-api-key') || ''
    if (!apiKey.trim()) {
      return new Response(JSON.stringify({ error: 'Missing x-api-key header.' }), {
        status: 401,
        headers: { ...cors, 'Content-Type': 'application/json' },
      })
    }

    try {
      const contentLength = Number(request.headers.get('Content-Length') || 0)
      if (contentLength > MAX_BODY_BYTES) {
        return new Response(JSON.stringify({ error: 'Request body too large.' }), {
          status: 413,
          headers: { ...cors, 'Content-Type': 'application/json' },
        })
      }
      const body = await request.text()
      if (body.length > MAX_BODY_BYTES) {
        return new Response(JSON.stringify({ error: 'Request body too large.' }), {
          status: 413,
          headers: { ...cors, 'Content-Type': 'application/json' },
        })
      }
      const upstream = await fetch('https://api.exa.ai/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey.trim(),
        },
        body,
      })

      const text = await upstream.text()
      return new Response(text, {
        status: upstream.status,
        headers: {
          ...cors,
          'Content-Type': upstream.headers.get('Content-Type') || 'application/json',
        },
      })
    } catch (err) {
      return new Response(
        JSON.stringify({ error: err instanceof Error ? err.message : 'Proxy request failed.' }),
        {
          status: 502,
          headers: { ...cors, 'Content-Type': 'application/json' },
        },
      )
    }
  },
}
