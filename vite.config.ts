import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/**
 * Optional local-only CORS proxy middleware (`/api/proxy`) for providers
 * that block direct browser requests (such as Anthropic Claude or certain
 * custom endpoints). All requests stay strictly on the user's machine.
 */
function localApiProxyPlugin(): Plugin {
  return {
    name: 'ultrax-local-proxy',
    configureServer(server) {
      server.middlewares.use('/api/proxy', async (req, res) => {
        if (req.method === 'OPTIONS') {
          res.statusCode = 204
          res.setHeader('Access-Control-Allow-Origin', '*')
          res.setHeader('Access-Control-Allow-Headers', '*')
          res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS')
          res.end()
          return
        }

        const targetUrl = req.headers['x-ultrax-target']
        if (typeof targetUrl !== 'string' || !/^https?:\/\//i.test(targetUrl)) {
          res.statusCode = 400
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'Missing or invalid x-ultrax-target header' }))
          return
        }

        try {
          const chunks: Buffer[] = []
          for await (const chunk of req) {
            chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
          }
          const body = chunks.length > 0 ? Buffer.concat(chunks) : undefined

          const forwardHeaders: Record<string, string> = {}
          const allowlist = [
            'authorization',
            'content-type',
            'x-api-key',
            'x-goog-api-key',
            'anthropic-version',
            'anthropic-dangerous-direct-browser-access',
            'http-referer',
            'x-title',
            'api-key',
            'accept',
          ]
          for (const key of allowlist) {
            const val = req.headers[key]
            if (typeof val === 'string') {
              forwardHeaders[key] = val
            }
          }

          const upstream = await fetch(targetUrl, {
            method: req.method || 'POST',
            headers: forwardHeaders,
            body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
          })

          res.statusCode = upstream.status
          const contentType = upstream.headers.get('content-type')
          if (contentType) {
            res.setHeader('Content-Type', contentType)
          }
          res.setHeader('Cache-Control', 'no-cache')

          if (!upstream.body) {
            res.end()
            return
          }

          const reader = upstream.body.getReader()
          while (true) {
            const { done, value } = await reader.read()
            if (done) break
            res.write(Buffer.from(value))
          }
          res.end()
        } catch (err) {
          res.statusCode = 502
          res.setHeader('Content-Type', 'application/json')
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : 'Local proxy request failed',
            }),
          )
        }
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), localApiProxyPlugin()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'react-vendor',
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
            },
            {
              name: 'firebase',
              test: /node_modules[\\/](firebase|@firebase)[\\/]/,
            },
            {
              name: 'katex',
              test: /node_modules[\\/]katex[\\/]/,
            },
            {
              name: 'highlight',
              test: /node_modules[\\/](highlight\.js|lowlight)[\\/]/,
            },
            {
              name: 'markdown',
              test: /node_modules[\\/](react-markdown|remark-|rehype-|unified|mdast-|hast-|micromark|unist-|vfile)/,
            },
            {
              name: 'icons',
              test: /node_modules[\\/]lucide-react[\\/]/,
            },
          ],
        },
      },
    },
  },
})
