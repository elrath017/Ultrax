import type {
  WebSearchConfig,
  WebSearchMode,
  WebSearchSource,
  WebSearchTimeRange,
} from '../types/chat'

export interface WebSearchItem {
  title: string
  url: string
  snippet: string
  publishedDate?: string
}

export interface WebSearchResult {
  provider: 'tavily' | 'exa'
  query: string
  effectiveQuery: string
  topic: 'general' | 'news'
  timeRange: Exclude<WebSearchTimeRange, 'auto' | 'any'> | null
  searchDepth: 'basic' | 'advanced'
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

type ResolvedTimeRange = Exclude<WebSearchTimeRange, 'auto' | 'any'> | null

interface SearchIntent {
  effectiveQuery: string
  topic: 'general' | 'news'
  timeRange: ResolvedTimeRange
  searchDepth: 'basic' | 'advanced'
}

/**
 * Resolves the best topic, freshness window, and date-anchored query so
 * prompts like "today's market performance" return fresh articles instead of
 * evergreen or 1-year-old pages.
 */
function resolveSearchIntent(
  rawQuery: string,
  mode: WebSearchMode = 'quick',
  configuredRange: WebSearchTimeRange = 'auto',
): SearchIntent {
  const q = rawQuery.trim()
  const lower = q.toLowerCase()

  const asksForToday =
    /\b(today|today's|todays|right now|this morning|tonight|live|breaking|intraday|currently|yesterday|yesterday's)\b/.test(
      lower,
    )
  const asksForWeek = /\b(this week|past week|last week|recent|recently|latest|newest|fresh)\b/.test(lower)
  const asksForMonth = /\b(this month|past month|last month)\b/.test(lower)
  const asksForNewsOrMarket =
    /\b(news|market|markets|stock|stocks|nifty|sensex|nasdaq|s&p|dow|crypto|bitcoin|btc|eth|forex|gold|silver|oil|earnings|results|match|score|scores|weather|price|rate|election|announcement|update|updates|released|launch|launched)\b/.test(
      lower,
    )

  let timeRange: ResolvedTimeRange = null
  if (configuredRange === 'auto') {
    if (asksForToday) timeRange = 'day'
    else if (asksForWeek) timeRange = 'week'
    else if (asksForMonth) timeRange = 'month'
    else if (mode === 'news') timeRange = 'week'
    else if (asksForNewsOrMarket) timeRange = 'week'
  } else if (configuredRange !== 'any') {
    timeRange = configuredRange
  }

  const topic: 'general' | 'news' =
    mode === 'news' || asksForNewsOrMarket || asksForToday ? 'news' : 'general'

  const searchDepth: 'basic' | 'advanced' = mode === 'deep' ? 'advanced' : 'basic'

  // Anchor query with today's actual calendar date when user says "today"/"yesterday"
  // and didn't already include a specific 4-digit year.
  let effectiveQuery = q
  const hasExplicitYear = /\b20\d{2}\b/.test(q)
  if (asksForToday && !hasExplicitYear) {
    const now = new Date()
    const isYesterday = /\b(yesterday|yesterday's)\b/.test(lower) && !/\btoday\b/.test(lower)
    const targetDate = isYesterday ? new Date(now.getTime() - 86400000) : now
    const formattedDate = targetDate.toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    })
    effectiveQuery = `${q} ${formattedDate}`
  }

  return {
    effectiveQuery: effectiveQuery.slice(0, 400),
    topic,
    timeRange,
    searchDepth,
  }
}

function getStartPublishedIso(timeRange: ResolvedTimeRange): string | undefined {
  if (!timeRange) return undefined
  const now = Date.now()
  // Use 36h for 'day' so UTC vs local timezone differences don't drop today's articles
  const msMap: Record<Exclude<WebSearchTimeRange, 'auto' | 'any'>, number> = {
    day: 36 * 60 * 60 * 1000,
    week: 7 * 24 * 60 * 60 * 1000,
    month: 31 * 24 * 60 * 60 * 1000,
    year: 366 * 24 * 60 * 60 * 1000,
  }
  return new Date(now - msMap[timeRange]).toISOString()
}

function sortItemsByRecencyIfFresh(
  items: WebSearchItem[],
  timeRange: ResolvedTimeRange,
): WebSearchItem[] {
  if (timeRange !== 'day' && timeRange !== 'week') return items
  return [...items].sort((a, b) => {
    const ta = a.publishedDate ? Date.parse(a.publishedDate) : 0
    const tb = b.publishedDate ? Date.parse(b.publishedDate) : 0
    if (ta && tb) return tb - ta
    if (ta) return -1
    if (tb) return 1
    return 0
  })
}

export async function performTavilySearch(
  query: string,
  apiKey: string,
  maxResults = 5,
  signal?: AbortSignal,
  options?: {
    mode?: WebSearchMode
    timeRange?: WebSearchTimeRange
  },
): Promise<WebSearchResult> {
  const key = apiKey.trim()
  if (!key) throw new Error('Tavily API key is empty.')

  const intent = resolveSearchIntent(query, options?.mode ?? 'quick', options?.timeRange ?? 'auto')
  const snippetCap = intent.searchDepth === 'advanced' ? 1400 : 750

  const execute = async (rangeOverride: ResolvedTimeRange) => {
    const payload: Record<string, unknown> = {
      query: intent.effectiveQuery,
      search_depth: intent.searchDepth,
      topic: intent.topic,
      max_results: Math.max(1, Math.min(10, maxResults)),
      include_answer: true,
    }
    if (rangeOverride) {
      payload.time_range = rangeOverride
    }

    const res = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify(payload),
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

    return (await res.json()) as {
      answer?: string
      results?: Array<{
        title?: string
        url?: string
        content?: string
        published_date?: string
      }>
    }
  }

  let effectiveRange = intent.timeRange
  let json = await execute(effectiveRange)

  // If strict past-day filter returns nothing (e.g., before markets open), widen once to 'week'
  if ((json.results?.length ?? 0) === 0 && effectiveRange === 'day') {
    effectiveRange = 'week'
    json = await execute(effectiveRange)
  }

  const rawItems: WebSearchItem[] = (json.results ?? [])
    .filter((r) => r.url && /^https?:\/\//i.test(r.url))
    .map((r) => ({
      title: (r.title ?? r.url ?? '').trim(),
      url: r.url!.trim(),
      snippet: (r.content ?? '').replace(/\s+/g, ' ').trim().slice(0, snippetCap),
      publishedDate: r.published_date,
    }))

  const items = sortItemsByRecencyIfFresh(rawItems, effectiveRange)

  return {
    provider: 'tavily',
    query,
    effectiveQuery: intent.effectiveQuery,
    topic: intent.topic,
    timeRange: effectiveRange,
    searchDepth: intent.searchDepth,
    answer: json.answer?.trim() || undefined,
    items,
    sources: items.map((item) => ({
      title: item.title,
      url: item.url,
      publishedDate: item.publishedDate,
    })),
  }
}

export async function performExaSearch(
  query: string,
  apiKey: string,
  maxResults = 5,
  preferLocalProxy = false,
  signal?: AbortSignal,
  options?: {
    mode?: WebSearchMode
    timeRange?: WebSearchTimeRange
    proxyUrl?: string
  },
): Promise<WebSearchResult> {
  const key = apiKey.trim()
  if (!key) throw new Error('Exa API key is empty.')

  const customProxy = options?.proxyUrl?.trim().replace(/\/+$/, '') || ''
  if (customProxy && !/^https?:\/\//i.test(customProxy)) {
    throw new Error('Exa Proxy URL must start with https:// or http://')
  }

  const intent = resolveSearchIntent(query, options?.mode ?? 'quick', options?.timeRange ?? 'auto')
  const snippetCap = intent.searchDepth === 'advanced' ? 1400 : 750

  const execute = async (rangeOverride: ResolvedTimeRange) => {
    const startPublishedDate = getStartPublishedIso(rangeOverride)
    const bodyObj: Record<string, unknown> = {
      query: intent.effectiveQuery,
      type: intent.searchDepth === 'advanced' ? 'deep' : 'auto',
      numResults: Math.max(1, Math.min(10, maxResults)),
      contents: {
        highlights: {
          maxCharacters: snippetCap,
        },
      },
    }
    if (intent.topic === 'news') {
      bodyObj.category = 'news'
    }
    if (startPublishedDate) {
      bodyObj.startPublishedDate = startPublishedDate
    }

    const body = JSON.stringify(bodyObj)
    const makeRequest = (useLocalDevProxy: boolean) => {
      if (customProxy) {
        return fetch(customProxy, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': key,
          },
          body,
          signal,
        })
      }
      return fetchWithOptionalLocalProxy(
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
        useLocalDevProxy,
      )
    }

    let res: Response
    try {
      res = await makeRequest(!customProxy && preferLocalProxy && isLocalhost())
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err
      if (customProxy) {
        throw new Error(
          `Could not reach Exa proxy (${customProxy}). Verify the Cloudflare Worker URL is deployed and allows https://ultrax.web.app.`,
        )
      }
      if (isLocalhost() && !preferLocalProxy) {
        res = await makeRequest(true)
      } else {
        throw new Error(
          'Exa blocked direct browser access (CORS) on static hosting. Paste your free Cloudflare Worker URL into "Exa Proxy URL" below (or use Tavily).',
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

    return (await res.json()) as {
      results?: Array<{
        title?: string
        url?: string
        highlights?: string[]
        text?: string
        publishedDate?: string
      }>
    }
  }

  let effectiveRange = intent.timeRange
  let json = await execute(effectiveRange)

  if ((json.results?.length ?? 0) === 0 && effectiveRange === 'day') {
    effectiveRange = 'week'
    json = await execute(effectiveRange)
  }

  const rawItems: WebSearchItem[] = (json.results ?? [])
    .filter((r) => r.url && /^https?:\/\//i.test(r.url))
    .map((r) => {
      const snippetRaw =
        r.highlights && r.highlights.length > 0 ? r.highlights.join(' … ') : (r.text ?? '')
      return {
        title: (r.title ?? r.url ?? '').trim(),
        url: r.url!.trim(),
        snippet: snippetRaw.replace(/\s+/g, ' ').trim().slice(0, snippetCap),
        publishedDate: r.publishedDate,
      }
    })

  const items = sortItemsByRecencyIfFresh(rawItems, effectiveRange)

  return {
    provider: 'exa',
    query,
    effectiveQuery: intent.effectiveQuery,
    topic: intent.topic,
    timeRange: effectiveRange,
    searchDepth: intent.searchDepth,
    items,
    sources: items.map((item) => ({
      title: item.title,
      url: item.url,
      publishedDate: item.publishedDate,
    })),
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

  const options = {
    mode: config.mode ?? 'quick',
    timeRange: config.timeRange ?? 'auto',
    proxyUrl: config.exaProxyUrl,
  }

  let lastError: unknown = null
  for (const provider of order) {
    try {
      if (provider === 'tavily') {
        return await performTavilySearch(
          query,
          config.tavilyApiKey,
          config.maxResults,
          signal,
          options,
        )
      }
      return await performExaSearch(
        query,
        config.exaApiKey,
        config.maxResults,
        preferLocalProxy,
        signal,
        options,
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
  const today = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
  const providerLabel = result.provider === 'tavily' ? 'Tavily' : 'Exa'
  const rangeLabel = result.timeRange ? `, filter: past ${result.timeRange}` : ''

  const lines: string[] = [
    `[Live Web Search Results via ${providerLabel} (${result.topic}${rangeLabel}) — Today is ${today}]`,
    `Search Query Used: "${result.effectiveQuery}"`,
  ]

  if (result.answer) {
    lines.push(`Quick Summary: ${result.answer}`)
  }

  result.items.forEach((item, idx) => {
    const dateTag = item.publishedDate ? ` [Published: ${item.publishedDate.slice(0, 10)}]` : ''
    lines.push(`[${idx + 1}] ${item.title}${dateTag}\nURL: ${item.url}\n${item.snippet}`)
  })

  lines.push(
    `Prioritize the most recently published sources when answering time-sensitive questions. If the retrieved results are outdated or do not cover today (${today}), explicitly tell the user instead of presenting old data as today's. Cite source numbers like [1].`,
  )

  return lines.join('\n\n')
}
