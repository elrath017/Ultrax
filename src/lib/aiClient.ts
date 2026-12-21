import type { ApiKeyProfile, PreparedContextPayload, WebSearchSource } from '../types/chat'
import { getProviderPreset } from '../config/providers'
import { mergeConsecutiveTurns } from './contextHandoff'

export interface GroundingMeta {
  sources: WebSearchSource[]
  searchQueries: string[]
}

export interface StreamCallbacks {
  onChunk: (fullText: string, fullReasoning: string, grounding?: GroundingMeta) => void
  onDone?: (fullText: string, fullReasoning: string, grounding?: GroundingMeta) => void
}

export function supportsNativeWebSearch(profile: ApiKeyProfile | null, model: string): boolean {
  if (!profile) return false
  if (profile.providerId === 'gemini') return true
  if (profile.providerId === 'groq' && /gpt-oss/i.test(model)) return true
  return false
}

export class ProviderApiError extends Error {
  status?: number
  isRateLimit: boolean

  constructor(message: string, status?: number) {
    super(message)
    this.name = 'ProviderApiError'
    this.status = status
    this.isRateLimit =
      status === 429 ||
      /rate[_\s-]?limit|quota|too many requests|resource_exhausted|overloaded/i.test(message)
  }
}

function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '')
}

function shouldUseProxy(profile: ApiKeyProfile, preferLocalProxy: boolean): boolean {
  if (profile.useProxy) return true
  if (preferLocalProxy) return true
  return false
}

async function smartFetch(
  targetUrl: string,
  init: RequestInit,
  useProxy: boolean,
): Promise<Response> {
  if (!useProxy) {
    return fetch(targetUrl, init)
  }

  const proxyHeaders = new Headers(init.headers)
  proxyHeaders.set('x-ultrax-target', targetUrl)
  return fetch('/api/proxy', {
    ...init,
    headers: proxyHeaders,
  })
}

async function parseErrorMessage(response: Response): Promise<string> {
  const statusPrefix = `HTTP ${response.status}`
  try {
    const text = await response.text()
    if (!text) return `${statusPrefix} (${response.statusText || 'Request failed'})`
    try {
      const json = JSON.parse(text) as {
        error?: string | { message?: string; status?: string }
        message?: string
        detail?: string
      }
      if (typeof json.error === 'string') return json.error
      if (json.error && typeof json.error === 'object' && json.error.message) {
        return json.error.message
      }
      if (json.message) return json.message
      if (json.detail) return json.detail
      return text.slice(0, 300)
    } catch {
      return text.slice(0, 300)
    }
  } catch {
    return `${statusPrefix} (${response.statusText || 'Request failed'})`
  }
}

/** Splits inline <think>...</think> reasoning blocks out of streamed content. */
export function splitThinkTags(raw: string): { content: string; reasoning: string } {
  let content = ''
  let reasoning = ''
  let cursor = 0

  while (cursor < raw.length) {
    const start = raw.indexOf('<think>', cursor)
    if (start === -1) {
      content += raw.slice(cursor)
      break
    }
    content += raw.slice(cursor, start)
    const end = raw.indexOf('</think>', start + 7)
    if (end === -1) {
      reasoning += raw.slice(start + 7)
      break
    }
    reasoning += raw.slice(start + 7, end)
    cursor = end + 8
  }

  return {
    content: content.replace(/^\s+/, ''),
    reasoning: reasoning.trim(),
  }
}

function buildOpenAIMessages(payload: PreparedContextPayload): Array<Record<string, unknown>> {
  const messages: Array<Record<string, unknown>> = []

  if (payload.systemInstruction.trim()) {
    messages.push({ role: 'system', content: payload.systemInstruction })
  }

  for (const msg of payload.messages) {
    if (msg.attachments && msg.attachments.length > 0 && msg.role === 'user') {
      const parts: Array<Record<string, unknown>> = []
      if (msg.content.trim()) {
        parts.push({ type: 'text', text: msg.content })
      }
      for (const att of msg.attachments) {
        if (att.kind === 'image') {
          parts.push({ type: 'image_url', image_url: { url: att.data } })
        }
      }
      messages.push({ role: 'user', content: parts })
    } else {
      messages.push({ role: msg.role, content: msg.content })
    }
  }

  return messages
}

function buildGeminiContents(payload: PreparedContextPayload): Array<Record<string, unknown>> {
  const merged = mergeConsecutiveTurns(payload.messages)
  return merged.map((msg) => {
    const parts: Array<Record<string, unknown>> = []
    if (msg.content.trim()) {
      parts.push({ text: msg.content })
    }
    if (msg.attachments && msg.attachments.length > 0) {
      for (const att of msg.attachments) {
        if (att.kind === 'image') {
          const commaIndex = att.data.indexOf(',')
          if (commaIndex !== -1) {
            parts.push({
              inlineData: {
                mimeType: att.mimeType || 'image/png',
                data: att.data.slice(commaIndex + 1),
              },
            })
          }
        }
      }
    }
    if (parts.length === 0) {
      parts.push({ text: '' })
    }
    return {
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts,
    }
  })
}

function buildAnthropicMessages(payload: PreparedContextPayload): Array<Record<string, unknown>> {
  const merged = mergeConsecutiveTurns(payload.messages)
  return merged.map((msg) => {
    if (msg.attachments && msg.attachments.length > 0 && msg.role === 'user') {
      const blocks: Array<Record<string, unknown>> = []
      for (const att of msg.attachments) {
        if (att.kind === 'image') {
          const commaIndex = att.data.indexOf(',')
          if (commaIndex !== -1) {
            blocks.push({
              type: 'image',
              source: {
                type: 'base64',
                media_type: att.mimeType || 'image/png',
                data: att.data.slice(commaIndex + 1),
              },
            })
          }
        }
      }
      if (msg.content.trim()) {
        blocks.push({ type: 'text', text: msg.content })
      }
      return { role: 'user', content: blocks }
    }
    return { role: msg.role, content: msg.content }
  })
}

async function consumeSSEStream(
  response: Response,
  onEvent: (data: string) => void,
): Promise<void> {
  if (!response.body) {
    throw new ProviderApiError('Provider returned an empty response body.')
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break

    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split(/\r?\n/)
    buffer = lines.pop() ?? ''

    for (const rawLine of lines) {
      const line = rawLine.trim()
      if (!line || !line.startsWith('data:')) continue
      const data = line.slice(5).trim()
      if (!data || data === '[DONE]') continue
      onEvent(data)
    }
  }

  if (buffer.trim().startsWith('data:')) {
    const data = buffer.trim().slice(5).trim()
    if (data && data !== '[DONE]') {
      onEvent(data)
    }
  }
}

export interface SendChatOptions {
  profile: ApiKeyProfile
  model: string
  payload: PreparedContextPayload
  temperature: number
  streaming: boolean
  webSearch?: boolean
  preferLocalProxy: boolean
  signal: AbortSignal
  callbacks: StreamCallbacks
}

export async function sendChatCompletion({
  profile,
  model,
  payload,
  temperature,
  streaming,
  webSearch = false,
  preferLocalProxy,
  signal,
  callbacks,
}: SendChatOptions): Promise<{ content: string; reasoning: string; grounding?: GroundingMeta }> {
  const preset = getProviderPreset(profile.providerId)
  const baseUrl = normalizeBaseUrl(profile.baseUrl || preset.baseUrl)
  const apiKey = profile.apiKey.trim()

  if (!baseUrl) {
    throw new ProviderApiError('Missing API base URL for this key profile.')
  }
  if (!model.trim()) {
    throw new ProviderApiError('No model selected for this key profile.')
  }
  if (!apiKey && !preset.supportsNoKey) {
    throw new ProviderApiError(`API key is empty for "${profile.label}".`)
  }

  const useProxy = shouldUseProxy(profile, preferLocalProxy)

  try {
    if (preset.format === 'gemini') {
      return await callGemini({
        baseUrl,
        apiKey,
        model,
        payload,
        temperature,
        streaming,
        webSearch,
        useProxy,
        signal,
        callbacks,
      })
    }
    if (preset.format === 'anthropic') {
      return await callAnthropic({
        baseUrl,
        apiKey,
        model,
        payload,
        temperature,
        streaming,
        useProxy,
        signal,
        callbacks,
      })
    }
    return await callOpenAICompatible({
      profile,
      baseUrl,
      apiKey,
      model,
      payload,
      temperature,
      streaming,
      webSearch,
      useProxy,
      signal,
      callbacks,
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err
    }
    if (err instanceof ProviderApiError) {
      throw err
    }
    // Helpful CORS hint when direct browser fetch fails
    const message = err instanceof Error ? err.message : 'Network request failed'
    if (/failed to fetch|networkerror|load failed/i.test(message) && !useProxy) {
      throw new ProviderApiError(
        `Network/CORS error connecting to ${preset.name}. Check your internet/base URL, or enable "Use Local Proxy" for this key in the API Key Vault.`,
      )
    }
    throw new ProviderApiError(message)
  }
}

async function callOpenAICompatible(args: {
  profile: ApiKeyProfile
  baseUrl: string
  apiKey: string
  model: string
  payload: PreparedContextPayload
  temperature: number
  streaming: boolean
  webSearch: boolean
  useProxy: boolean
  signal: AbortSignal
  callbacks: StreamCallbacks
}): Promise<{ content: string; reasoning: string; grounding?: GroundingMeta }> {
  const {
    profile,
    baseUrl,
    apiKey,
    model,
    payload,
    temperature,
    streaming,
    webSearch,
    useProxy,
    signal,
    callbacks,
  } = args

  const url = baseUrl.endsWith('/chat/completions')
    ? baseUrl
    : `${baseUrl}/chat/completions`

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }
  if (apiKey) {
    headers['Authorization'] = `Bearer ${apiKey}`
  }
  if (profile.providerId === 'openrouter') {
    headers['HTTP-Referer'] = window.location.origin
    headers['X-Title'] = 'Ultrax'
  }

  const isReasoningModel = /^o[134](-|$)|deepseek-reasoner/i.test(model)
  const body: Record<string, unknown> = {
    model,
    messages: buildOpenAIMessages(payload),
    stream: streaming,
  }
  if (!isReasoningModel) {
    body.temperature = temperature
  }
  if (webSearch && profile.providerId === 'groq' && /gpt-oss/i.test(model)) {
    body.tools = [{ type: 'browser_search' }]
    body.tool_choice = 'auto'
  }

  const response = await smartFetch(
    url,
    {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal,
    },
    useProxy,
  )

  if (!response.ok) {
    const errMsg = await parseErrorMessage(response)
    throw new ProviderApiError(errMsg, response.status)
  }

  if (!streaming) {
    const json = (await response.json()) as {
      choices?: Array<{
        message?: {
          content?: string | Array<{ type?: string; text?: string }>
          reasoning_content?: string
          reasoning?: string
        }
      }>
    }
    const msg = json.choices?.[0]?.message
    const rawContent = Array.isArray(msg?.content)
      ? msg.content.map((part) => part.text ?? '').join('')
      : (msg?.content ?? '')
    const nativeReasoning = msg?.reasoning_content ?? msg?.reasoning ?? ''
    const split = nativeReasoning ? { content: rawContent, reasoning: nativeReasoning } : splitThinkTags(rawContent)
    callbacks.onChunk(split.content, split.reasoning)
    callbacks.onDone?.(split.content, split.reasoning)
    return split
  }

  let rawContent = ''
  let nativeReasoning = ''

  await consumeSSEStream(response, (data) => {
    try {
      const parsed = JSON.parse(data) as {
        error?: { message?: string } | string
        choices?: Array<{
          delta?: {
            content?: string | null
            reasoning_content?: string | null
            reasoning?: string | null
          }
        }>
      }
      if (parsed.error) {
        const msg = typeof parsed.error === 'string' ? parsed.error : parsed.error.message || 'Stream error'
        throw new ProviderApiError(msg)
      }
      const delta = parsed.choices?.[0]?.delta
      if (!delta) return
      if (typeof delta.reasoning_content === 'string') {
        nativeReasoning += delta.reasoning_content
      } else if (typeof delta.reasoning === 'string') {
        nativeReasoning += delta.reasoning
      }
      if (typeof delta.content === 'string') {
        rawContent += delta.content
      }
      const finalPair = nativeReasoning
        ? { content: rawContent, reasoning: nativeReasoning }
        : splitThinkTags(rawContent)
      callbacks.onChunk(finalPair.content, finalPair.reasoning)
    } catch (e) {
      if (e instanceof ProviderApiError) throw e
      // skip malformed SSE chunks
    }
  })

  const finalPair = nativeReasoning
    ? { content: rawContent, reasoning: nativeReasoning }
    : splitThinkTags(rawContent)
  callbacks.onDone?.(finalPair.content, finalPair.reasoning)
  return finalPair
}

async function callGemini(args: {
  baseUrl: string
  apiKey: string
  model: string
  payload: PreparedContextPayload
  temperature: number
  streaming: boolean
  webSearch: boolean
  useProxy: boolean
  signal: AbortSignal
  callbacks: StreamCallbacks
}): Promise<{ content: string; reasoning: string; grounding?: GroundingMeta }> {
  const {
    baseUrl,
    apiKey,
    model,
    payload,
    temperature,
    streaming,
    webSearch,
    useProxy,
    signal,
    callbacks,
  } = args

  const action = streaming ? 'streamGenerateContent?alt=sse&' : 'generateContent?'
  const cleanModel = model.replace(/^models\//, '')
  const url = `${baseUrl}/models/${encodeURIComponent(cleanModel)}:${action}key=${encodeURIComponent(apiKey)}`

  const body: Record<string, unknown> = {
    contents: buildGeminiContents(payload),
    generationConfig: {
      temperature,
    },
  }
  if (payload.systemInstruction.trim()) {
    body.systemInstruction = {
      parts: [{ text: payload.systemInstruction }],
    }
  }
  if (webSearch) {
    body.tools = [{ google_search: {} }]
  }

  const response = await smartFetch(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    },
    useProxy,
  )

  if (!response.ok) {
    const errMsg = await parseErrorMessage(response)
    throw new ProviderApiError(errMsg, response.status)
  }

  type GeminiChunk = {
    candidates?: Array<{
      content?: {
        parts?: Array<{ text?: string; thought?: boolean }>
      }
      groundingMetadata?: {
        webSearchQueries?: string[]
        groundingChunks?: Array<{
          web?: { uri?: string; title?: string }
        }>
      }
    }>
    error?: { message?: string }
  }

  let content = ''
  let reasoning = ''
  const sourceMap = new Map<string, WebSearchSource>()
  const querySet = new Set<string>()

  const buildGrounding = (): GroundingMeta | undefined => {
    const sources = Array.from(sourceMap.values())
    const searchQueries = Array.from(querySet)
    if (sources.length === 0 && searchQueries.length === 0) return undefined
    return { sources, searchQueries }
  }

  const appendGeminiParts = (json: GeminiChunk) => {
    if (json.error?.message) {
      throw new ProviderApiError(json.error.message)
    }
    const candidate = json.candidates?.[0]
    const parts = candidate?.content?.parts ?? []
    for (const part of parts) {
      if (!part.text) continue
      if (part.thought) reasoning += part.text
      else content += part.text
    }
    const groundingMeta = candidate?.groundingMetadata
    if (groundingMeta?.webSearchQueries) {
      for (const q of groundingMeta.webSearchQueries) {
        const trimmed = q.trim()
        if (trimmed) querySet.add(trimmed)
      }
    }
    if (groundingMeta?.groundingChunks) {
      for (const chunk of groundingMeta.groundingChunks) {
        const uri = chunk.web?.uri?.trim()
        if (!uri || !/^https?:\/\//i.test(uri)) continue
        if (!sourceMap.has(uri)) {
          sourceMap.set(uri, {
            url: uri,
            title: chunk.web?.title?.trim() || uri,
          })
        }
      }
    }
  }

  if (!streaming) {
    const json = (await response.json()) as GeminiChunk
    appendGeminiParts(json)
    const grounding = buildGrounding()
    callbacks.onChunk(content, reasoning, grounding)
    callbacks.onDone?.(content, reasoning, grounding)
    return { content, reasoning, grounding }
  }

  await consumeSSEStream(response, (data) => {
    try {
      const json = JSON.parse(data) as GeminiChunk
      appendGeminiParts(json)
      callbacks.onChunk(content, reasoning, buildGrounding())
    } catch (e) {
      if (e instanceof ProviderApiError) throw e
    }
  })

  const grounding = buildGrounding()
  callbacks.onDone?.(content, reasoning, grounding)
  return { content, reasoning, grounding }
}

async function callAnthropic(args: {
  baseUrl: string
  apiKey: string
  model: string
  payload: PreparedContextPayload
  temperature: number
  streaming: boolean
  useProxy: boolean
  signal: AbortSignal
  callbacks: StreamCallbacks
}): Promise<{ content: string; reasoning: string }> {
  const { baseUrl, apiKey, model, payload, temperature, streaming, useProxy, signal, callbacks } = args

  const url = baseUrl.endsWith('/messages') ? baseUrl : `${baseUrl}/messages`
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-api-key': apiKey,
    'anthropic-version': '2023-06-01',
    'anthropic-dangerous-direct-browser-access': 'true',
  }

  const body: Record<string, unknown> = {
    model,
    max_tokens: 4096,
    temperature,
    stream: streaming,
    messages: buildAnthropicMessages(payload),
  }
  if (payload.systemInstruction.trim()) {
    body.system = payload.systemInstruction
  }

  const response = await smartFetch(
    url,
    {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal,
    },
    useProxy,
  )

  if (!response.ok) {
    const errMsg = await parseErrorMessage(response)
    throw new ProviderApiError(errMsg, response.status)
  }

  let content = ''
  let reasoning = ''

  if (!streaming) {
    const json = (await response.json()) as {
      content?: Array<{ type?: string; text?: string; thinking?: string }>
    }
    for (const block of json.content ?? []) {
      if (block.type === 'thinking' && block.thinking) reasoning += block.thinking
      else if (block.type === 'text' && block.text) content += block.text
    }
    callbacks.onChunk(content, reasoning)
    callbacks.onDone?.(content, reasoning)
    return { content, reasoning }
  }

  await consumeSSEStream(response, (data) => {
    try {
      const parsed = JSON.parse(data) as {
        type?: string
        delta?: { type?: string; text?: string; thinking?: string }
        error?: { message?: string }
      }
      if (parsed.type === 'error' && parsed.error?.message) {
        throw new ProviderApiError(parsed.error.message)
      }
      if (parsed.type === 'content_block_delta' && parsed.delta) {
        if (parsed.delta.type === 'thinking_delta' && parsed.delta.thinking) {
          reasoning += parsed.delta.thinking
        } else if (parsed.delta.type === 'text_delta' && parsed.delta.text) {
          content += parsed.delta.text
        }
        callbacks.onChunk(content, reasoning)
      }
    } catch (e) {
      if (e instanceof ProviderApiError) throw e
    }
  })

  callbacks.onDone?.(content, reasoning)
  return { content, reasoning }
}

/**
 * Fetches live available model IDs from a provider's `/models` endpoint.
 */
export async function fetchProviderModels(
  profile: ApiKeyProfile,
  preferLocalProxy = false,
): Promise<string[]> {
  const preset = getProviderPreset(profile.providerId)
  const baseUrl = normalizeBaseUrl(profile.baseUrl || preset.baseUrl)
  const apiKey = profile.apiKey.trim()
  const useProxy = shouldUseProxy(profile, preferLocalProxy)

  if (!baseUrl) {
    throw new Error('Base URL is required to fetch models.')
  }

  if (preset.format === 'gemini') {
    const url = `${baseUrl}/models?key=${encodeURIComponent(apiKey)}`
    const res = await smartFetch(url, { method: 'GET' }, useProxy)
    if (!res.ok) throw new Error(await parseErrorMessage(res))
    const json = (await res.json()) as {
      models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>
    }
    return (json.models ?? [])
      .filter(
        (m) =>
          m.name &&
          (!m.supportedGenerationMethods ||
            m.supportedGenerationMethods.includes('generateContent')) &&
          !/embedding|imagen|veo|tts|transcribe|whisper|aqa|robotics|computer-use/i.test(
            m.name,
          ),
      )
      .map((m) => (m.name ?? '').replace(/^models\//, ''))
      .filter(Boolean)
      .sort()
  }

  if (preset.format === 'anthropic') {
    const url = `${baseUrl}/models`
    const res = await smartFetch(
      url,
      {
        method: 'GET',
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
      },
      useProxy,
    )
    if (!res.ok) throw new Error(await parseErrorMessage(res))
    const json = (await res.json()) as { data?: Array<{ id?: string }> }
    return (json.data ?? []).map((m) => m.id ?? '').filter(Boolean)
  }

  // OpenAI-compatible
  const headers: Record<string, string> = {}
  if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`
  const url = `${baseUrl.replace(/\/chat\/completions$/, '')}/models`
  const res = await smartFetch(url, { method: 'GET', headers }, useProxy)
  if (!res.ok) throw new Error(await parseErrorMessage(res))
  const json = (await res.json()) as { data?: Array<{ id?: string }> }
  return (json.data ?? [])
    .map((m) => m.id ?? '')
    .filter(
      (id) =>
        Boolean(id) &&
        !/whisper|prompt-guard|safeguard|orpheus|embedding|rerank|tts/i.test(id),
    )
    .sort()
}

/**
 * Lightweight connectivity & key validity test.
 */
export async function testApiKeyConnection(
  profile: ApiKeyProfile,
  preferLocalProxy = false,
): Promise<{ ok: boolean; message: string; modelsCount?: number }> {
  try {
    const models = await fetchProviderModels(profile, preferLocalProxy)
    if (models.length > 0) {
      return {
        ok: true,
        message: `Connected! Found ${models.length} available models.`,
        modelsCount: models.length,
      }
    }
  } catch (err) {
    // Some OpenAI-compatible endpoints restrict GET /models; try a 1-turn ping fallback
    const message = err instanceof Error ? err.message : String(err)
    if (/401|403|invalid|unauthorized|api[_\s-]?key/i.test(message)) {
      return { ok: false, message }
    }
  }

  // Fallback minimal ping
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 15000)
  try {
    await sendChatCompletion({
      profile,
      model: profile.defaultModel,
      payload: {
        systemInstruction: '',
        messages: [{ role: 'user', content: 'Reply with just "OK".' }],
        summaryUsed: null,
        includedCount: 1,
        totalCount: 1,
        droppedCount: 0,
        estimatedTokens: 5,
        mode: 'recent',
      },
      temperature: 0,
      streaming: false,
      preferLocalProxy,
      signal: controller.signal,
      callbacks: { onChunk: () => {} },
    })
    return { ok: true, message: `Connected! "${profile.defaultModel}" responded.` }
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Connection failed.',
    }
  } finally {
    clearTimeout(timeout)
  }
}
