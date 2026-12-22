import type { WebSearchConfig, WebSearchSource } from '../types/chat'

export interface WebSearchItem {
  title: string
  url: string
  snippet: string
  publishedDate?: string
}

export interface WebSearchResult {
  provider: 'tavily' | 'exa'
  query: string
  answer?: string
  items: WebSearchItem[]
  sources: WebSearchSource[]
}

function isLocalhost(): boolean {
  if (typeof window === 'undefined') return false
  return /^localhost$|^127\.0\.0\.1$|^\[::1\]$/i.test(window.location.hostname)
}

async function fetchWithOptionalLocalProxy(
  targetUrl: string,
  init: RequestInit,
  useProxy: boolean,
): Promise<Response> {
  if (!useProxy) {
    return fetch(targetUrl, init)
  }
  const headers = new Headers(init.headers)
  headers.set('x-ultrax-target', targetUrl)
  return fetch('/api/proxy', { ...init, headers })
}

export async function performTavilySearch(
  query: string,
  apiKey: string,
  maxResults = 5,
  signal?: AbortSignal,
): Promise<WebSearchResult> {
  const key = apiKey.trim()
  if (!key) throw new Error('Tavily API key is empty.')

  const res = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      query: query.trim().slice(0, 400),
      search_depth: 'basic',
      max_results: Math.max(1, Math.min(10, maxResults)),
      include_answer: true,
    }),
    signal,
  })

  if (!res.ok) {
    let detail = `HTTP ${res.status}`
    try {
      const json = (await res.json()) as { detail?: string | { error?: string }; error?: string }
      if (typeof json.detail === 'string') detail = json.detail
      else if (json.detail?.error) detail = json.detail.error
      else if (json.error) detail = json.error
    } catch {
      // keep HTTP status
    }
    throw new Error(`Tavily search failed: ${detail}`)
  }

  const json = (await res.json()) as {
    answer?: string
    results?: Array<{
      title?: string
      url?: string
      content?: string
      published_date?: string
    }>
  }

  const items: WebSearchItem[] = (json.results ?? [])
    .filter((r) => r.url && /^https?:\/\//i.test(r.url))
    .map((r) => ({
      title: (r.title ?? r.url ?? '').trim(),
      url: r.url!.trim(),
      snippet: (r.content ?? '').replace(/\s+/g, ' ').trim().slice(0, 700),
      publishedDate: r.published_date,
    }))

  return {
    provider: 'tavily',
    query,
    answer: json.answer?.trim() || undefined,
    items,
    sources: items.map((item) => ({ title: item.title, url: item.url })),
  }
}

export async function performExaSearch(
  query: string,
  apiKey: string,
  maxResults = 5,
  preferLocalProxy = false,
  signal?: AbortSignal,
): Promise<WebSearchResult> {
  const key = apiKey.trim()
  if (!key) throw new Error('Exa API key is empty.')

  const body = JSON.stringify({
    query: query.trim().slice(0, 400),
    type: 'auto',
    numResults: Math.max(1, Math.min(10, maxResults)),
    contents: {
      highlights: {
        maxCharacters: 750,
      },
    },
  })

  const makeRequest = (useProxy: boolean) =>
    fetchWithOptionalLocalProxy(
      'https://api.exa.ai/search',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': key,
        },
        body,
        signal,
      },
      useProxy,
    )

  let res: Response
  try {
    res = await makeRequest(preferLocalProxy && isLocalhost())
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    if (isLocalhost() && !preferLocalProxy) {
      res = await makeRequest(true)
    } else {
      throw new Error(
        'Exa blocked direct browser access (CORS) on static hosting. Add a Tavily key for direct browser search, or run Exa via localhost dev server.',
      )
    }
  }

  if (!res.ok) {
    let detail = `HTTP ${res.status}`
    try {
      const json = (await res.json()) as { error?: string; message?: string }
      detail = json.error || json.message || detail
    } catch {
      // keep HTTP status
    }
    throw new Error(`Exa search failed: ${detail}`)
  }

  const json = (await res.json()) as {
    results?: Array<{
      title?: string
      url?: string
      highlights?: string[]
      text?: string
      publishedDate?: string
    }>
  }

  const items: WebSearchItem[] = (json.results ?? [])
    .filter((r) => r.url && /^https?:\/\//i.test(r.url))
    .map((r) => {
      const snippetRaw =
        r.highlights && r.highlights.length > 0 ? r.highlights.join(' … ') : (r.text ?? '')
      return {
        title: (r.title ?? r.url ?? '').trim(),
        url: r.url!.trim(),
        snippet: snippetRaw.replace(/\s+/g, ' ').trim().slice(0, 700),
        publishedDate: r.publishedDate,
      }
    })

  return {
    provider: 'exa',
    query,
    items,
    sources: items.map((item) => ({ title: item.title, url: item.url })),
  }
}

export function hasExternalSearchKey(config: WebSearchConfig): boolean {
  return Boolean(config.tavilyApiKey.trim() || config.exaApiKey.trim())
}

/**
 * Runs web search using the user's preferred provider with automatic fallback
 * between Tavily and Exa when both keys are configured.
 */
export async function runExternalWebSearch(
  query: string,
  config: WebSearchConfig,
  preferLocalProxy: boolean,
  signal?: AbortSignal,
): Promise<WebSearchResult> {
  const hasTavily = Boolean(config.tavilyApiKey.trim())
  const hasExa = Boolean(config.exaApiKey.trim())

  const order: Array<'tavily' | 'exa'> = []
  if (config.provider === 'exa') {
    if (hasExa) order.push('exa')
    if (hasTavily) order.push('tavily')
  } else {
    // 'auto' or 'tavily' prefers Tavily first because it supports browser CORS natively
    if (hasTavily) order.push('tavily')
    if (hasExa) order.push('exa')
  }

  if (order.length === 0) {
    throw new Error('No Tavily or Exa API key configured.')
  }

  let lastError: unknown = null
  for (const provider of order) {
    try {
      if (provider === 'tavily') {
        return await performTavilySearch(query, config.tavilyApiKey, config.maxResults, signal)
      }
      return await performExaSearch(
        query,
        config.exaApiKey,
        config.maxResults,
        preferLocalProxy,
        signal,
      )
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err
      lastError = err
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Web search failed.')
}

/**
 * Formats live web search results into a compact, token-efficient system block
 * injected only for the current turn (never bloating saved chat history).
 */
export function formatSearchContextForPrompt(result: WebSearchResult): string {
  const today = new Date().toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
  const providerLabel = result.provider === 'tavily' ? 'Tavily' : 'Exa'

  const lines: string[] = [
    `[Live Web Search Results via ${providerLabel} — Today is ${today}]`,
    `Query: "${result.query}"`,
  ]

  if (result.answer) {
    lines.push(`Quick Summary: ${result.answer}`)
  }

  result.items.forEach((item, idx) => {
    const dateTag = item.publishedDate ? ` (${item.publishedDate.slice(0, 10)})` : ''
    lines.push(`[${idx + 1}] ${item.title}${dateTag}\nURL: ${item.url}\n${item.snippet}`)
  })

  lines.push(
    'Use these live web results to give an accurate, up-to-date answer. Cite source numbers like [1] when referencing specific facts.',
  )

  return lines.join('\n\n')
}
