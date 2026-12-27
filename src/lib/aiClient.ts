import type {
  ApiKeyProfile,
  GeneratedMedia,
  PreparedContextPayload,
  ProviderId,
  WebSearchSource,
} from '../types/chat'
import { detectGradioSpaceCategory } from '../config/gradioSpaces'
import { getProviderPreset } from '../config/providers'
import { mergeConsecutiveTurns } from './contextHandoff'

export interface GroundingMeta {
  sources: WebSearchSource[]
  searchQueries: string[]
}

export interface StreamCallbacks {
  onChunk: (
    fullText: string,
    fullReasoning: string,
    grounding?: GroundingMeta,
    media?: GeneratedMedia[],
  ) => void
  onDone?: (
    fullText: string,
    fullReasoning: string,
    grounding?: GroundingMeta,
    media?: GeneratedMedia[],
  ) => void
}

export function supportsNativeWebSearch(profile: ApiKeyProfile | null, model: string): boolean {
  if (!profile) return false
  if (profile.providerId === 'gemini') return true
  if (profile.providerId === 'groq' && /gpt-oss/i.test(model)) return true
  return false
}

export function isOpenAIImageModel(providerId: ProviderId, model: string): boolean {
  if (!model.trim() || providerId === 'gradio') return false
  const preset = getProviderPreset(providerId)
  if (preset.format !== 'openai') return false
  if (preset.models.some((m) => m.id === model && m.image)) return true
  return /inferway\/image-|dall-e|gpt-image|flux|sdxl|stable-diffusion|imagen-/i.test(model)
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

function isLocalhostEnv(): boolean {
  if (typeof window === 'undefined') return false
  const host = window.location.hostname
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]'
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
  const res = await fetch('/api/proxy', {
    ...init,
    headers: proxyHeaders,
  })
  const contentType = res.headers.get('content-type') || ''
  if (contentType.includes('text/html')) {
    throw new ProviderApiError(
      'Local proxy (/api/proxy) only works on localhost (npm run dev), not on static hosting like ultrax.web.app. Turn OFF "Route through local dev proxy" for this key and use a Cloudflare Worker proxy URL as the API Base URL instead.',
    )
  }
  return res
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
        if (att.kind === 'image' && att.data) {
          parts.push({ type: 'image_url', image_url: { url: att.data } })
        }
      }
      if (parts.length > 0) {
        messages.push({ role: 'user', content: parts })
      } else {
        messages.push({ role: 'user', content: msg.content })
      }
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
      if (blocks.length > 0) {
        return { role: 'user', content: blocks }
      }
      return { role: 'user', content: msg.content }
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
}: SendChatOptions): Promise<{
  content: string
  reasoning: string
  grounding?: GroundingMeta
  media?: GeneratedMedia[]
}> {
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
    if (preset.format === 'gradio') {
      return await callGradioSpace({
        baseUrl,
        apiKey,
        endpoint: model,
        payload,
        temperature,
        useProxy,
        signal,
        callbacks,
      })
    }
    if (isOpenAIImageModel(profile.providerId, model)) {
      return await callOpenAIImageGeneration({
        profile,
        baseUrl,
        apiKey,
        model,
        payload,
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
      if (isLocalhostEnv()) {
        throw new ProviderApiError(
          `Network/CORS error connecting to ${preset.name}. Check your internet/base URL, or enable "Route through local dev proxy" for this key in the API Key Vault.`,
        )
      }
      if (profile.providerId === 'inferway') {
        throw new ProviderApiError(
          `Inferway AI blocked direct browser access (CORS) on ${window.location.hostname}. Deploy cloudflare-worker/inferway-proxy.js (free) and paste https://<your-worker>.workers.dev/v1 into Inferway's API Base URL — with Local Proxy turned OFF.`,
        )
      }
      throw new ProviderApiError(
        `Network/CORS error connecting to ${preset.name} from ${window.location.hostname}. Check your internet/base URL; if this API blocks browser CORS, point API Base URL to a Cloudflare Worker proxy or run Ultrax locally with "npm run dev" + Local Proxy.`,
      )
    }
    throw new ProviderApiError(message)
  }
}

async function callOpenAIImageGeneration(args: {
  profile: ApiKeyProfile
  baseUrl: string
  apiKey: string
  model: string
  payload: PreparedContextPayload
  useProxy: boolean
  signal: AbortSignal
  callbacks: StreamCallbacks
}): Promise<{ content: string; reasoning: string; media?: GeneratedMedia[] }> {
  const { profile, baseUrl, apiKey, model, payload, useProxy, signal, callbacks } = args

  const prompt =
    [...payload.messages].reverse().find((m) => m.role === 'user')?.content?.trim() ?? ''
  if (!prompt) {
    throw new ProviderApiError('Enter a text prompt to generate an image.')
  }

  const rootUrl = baseUrl
    .replace(/\/chat\/completions$/, '')
    .replace(/\/images\/generations$/, '')
  const url = `${rootUrl}/images/generations`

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

  const body: Record<string, unknown> = {
    model,
    prompt,
    n: 1,
    size: '1024x1024',
  }
  // Request base64 inline for Inferway so CORS never blocks saving the image
  // into IndexedDB + Firestore (and temporary PNG links can never expire).
  if (profile.providerId === 'inferway') {
    body.response_format = 'b64_json'
  }

  let response = await smartFetch(
    url,
    {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal,
    },
    useProxy,
  )

  // If an endpoint rejects response_format, retry once without it
  if (!response.ok && response.status === 400 && body.response_format) {
    delete body.response_format
    response = await smartFetch(
      url,
      {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal,
      },
      useProxy,
    )
  }

  if (!response.ok) {
    const errMsg = await parseErrorMessage(response)
    throw new ProviderApiError(errMsg, response.status)
  }

  const json = (await response.json()) as {
    data?: Array<{
      url?: string
      b64_json?: string
      revised_prompt?: string
    }>
  }

  const items = json.data ?? []
  const media: GeneratedMedia[] = []
  let revisedPrompt = ''

  for (let i = 0; i < items.length; i++) {
    const entry = items[i]
    if (!revisedPrompt && entry.revised_prompt) {
      revisedPrompt = entry.revised_prompt
    }
    if (entry.b64_json) {
      media.push({
        kind: 'image',
        url: entry.b64_json.startsWith('data:')
          ? entry.b64_json
          : `data:image/png;base64,${entry.b64_json}`,
        name: `${model.split('/').pop() || 'image'}-${i + 1}.png`,
      })
    } else if (entry.url && /^https?:\/\//i.test(entry.url)) {
      media.push({
        kind: 'image',
        url: entry.url,
        name: `${model.split('/').pop() || 'image'}-${i + 1}.png`,
      })
    }
  }

  if (media.length === 0) {
    throw new ProviderApiError(`Image model "${model}" returned no image data.`)
  }

  const content = revisedPrompt ? `*${revisedPrompt}*` : ''
  // Avoid pushing raw 1–2 MB base64 PNG into onChunk/localStorage before mediaStore
  // compresses & stores it in IndexedDB + Firestore.
  callbacks.onChunk(content, '')
  callbacks.onDone?.(content, '', undefined, media)
  return { content, reasoning: '', media }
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
 * Converts a Hugging Face Space identifier ("owner/space-name" or HF page URL)
 * into its live Gradio host URL (`https://owner-space-name.hf.space`).
 */
export function normalizeGradioSpaceUrl(input: string): string {
  const trimmed = input.trim().replace(/\/+$/, '')
  if (!trimmed) return ''

  // Direct *.hf.space or custom Gradio URL
  if (/^https?:\/\//i.test(trimmed)) {
    const hfPageMatch = /^https?:\/\/huggingface\.co\/spaces\/([^/]+)\/([^/?#]+)/i.exec(trimmed)
    if (hfPageMatch) {
      const slug = `${hfPageMatch[1]}-${hfPageMatch[2]}`
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, '-')
      return `https://${slug}.hf.space`
    }
    return trimmed
  }

  // Shorthand "owner/space-name"
  const shortMatch = /^([^/\s]+)\/([^/\s]+)$/.exec(trimmed)
  if (shortMatch) {
    const slug = `${shortMatch[1]}-${shortMatch[2]}`
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-')
    return `https://${slug}.hf.space`
  }

  return `https://${trimmed}`
}

interface GradioParamInfo {
  label?: string
  parameter_name?: string
  parameter_has_default?: boolean
  parameter_default?: unknown
  type?: { type?: string } | string
  component?: string
}

interface GradioInfoResponse {
  named_endpoints?: Record<string, { parameters?: GradioParamInfo[]; returns?: GradioParamInfo[] }>
}

function buildGradioHistoryPairs(
  payload: PreparedContextPayload,
): Array<[string, string | null]> {
  const pairs: Array<[string, string | null]> = []
  // Exclude the very last user turn (sent as the active message)
  const history =
    payload.messages.length > 0 && payload.messages[payload.messages.length - 1].role === 'user'
      ? payload.messages.slice(0, -1)
      : payload.messages

  for (let i = 0; i < history.length; i++) {
    const msg = history[i]
    if (msg.role === 'user') {
      const next = history[i + 1]
      if (next && next.role === 'assistant') {
        pairs.push([msg.content, next.content])
        i++
      } else {
        pairs.push([msg.content, null])
      }
    }
  }
  return pairs
}

function buildGradioCombinedPrompt(payload: PreparedContextPayload): string {
  const latest = payload.messages[payload.messages.length - 1]
  const prior = payload.messages.slice(0, -1)

  const parts: string[] = []
  if (payload.systemInstruction.trim()) {
    parts.push(`[System Instructions]\n${payload.systemInstruction.trim()}`)
  }
  if (prior.length > 0) {
    const transcript = prior
      .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
      .join('\n\n')
    parts.push(`[Previous Conversation Context]\n${transcript}`)
  }
  if (latest?.content?.trim()) {
    parts.push(prior.length > 0 ? `[Current User Message]\n${latest.content}` : latest.content)
  }
  return parts.join('\n\n')
}

function classifyMediaFromObject(
  obj: Record<string, unknown>,
  spaceUrl: string,
): GeneratedMedia | null {
  const rawUrl = typeof obj.url === 'string' ? obj.url : ''
  const rawPath = typeof obj.path === 'string' ? obj.path : ''
  const mime = typeof obj.mime_type === 'string' ? obj.mime_type.toLowerCase() : ''
  const origName = typeof obj.orig_name === 'string' ? obj.orig_name : undefined

  const candidateUrl =
    rawUrl && /^https?:\/\//i.test(rawUrl)
      ? rawUrl
      : rawPath
        ? `${spaceUrl}/gradio_api/file=${rawPath.replace(/^\/+/, '')}`
        : ''

  if (!candidateUrl) return null

  const hint = `${mime} ${origName ?? ''} ${candidateUrl}`.toLowerCase()
  if (mime.startsWith('image/') || /\.(png|jpe?g|webp|gif)(\?|$)/.test(hint)) {
    return { kind: 'image', url: candidateUrl, name: origName }
  }
  if (mime.startsWith('video/') || /\.(mp4|webm|mov|mkv)(\?|$)/.test(hint)) {
    return { kind: 'video', url: candidateUrl, name: origName }
  }
  if (mime.startsWith('audio/') || /\.(wav|mp3|ogg|flac|m4a)(\?|$)/.test(hint)) {
    return { kind: 'audio', url: candidateUrl, name: origName }
  }
  return null
}

function extractGradioOutput(
  outputData: unknown,
  spaceUrl: string,
): { text: string; media: GeneratedMedia[] } {
  let text = ''
  const media: GeneratedMedia[] = []
  const seenUrls = new Set<string>()

  const pushMedia = (item: GeneratedMedia | null) => {
    if (!item || seenUrls.has(item.url)) return
    seenUrls.add(item.url)
    media.push(item)
  }

  const walk = (node: unknown) => {
    if (!node) return
    if (typeof node === 'string') {
      if (/^https?:\/\/.*\.(png|jpe?g|webp|gif|mp4|webm|wav|mp3|ogg)(\?|$)/i.test(node)) {
        const lower = node.toLowerCase()
        const kind = /\.(mp4|webm)/.test(lower)
          ? 'video'
          : /\.(wav|mp3|ogg)/.test(lower)
            ? 'audio'
            : 'image'
        pushMedia({ kind, url: node })
      } else if (!text && node.trim()) {
        text = node
      }
      return
    }
    if (Array.isArray(node)) {
      if (node.length > 0) {
        const last = node[node.length - 1]
        if (Array.isArray(last) && typeof last[1] === 'string' && !text) {
          text = last[1]
        } else if (last && typeof last === 'object') {
          const msgObj = last as { role?: string; content?: unknown }
          if (typeof msgObj.content === 'string' && !text) {
            text = msgObj.content
          }
        }
      }
      for (const item of node) {
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          const found = classifyMediaFromObject(item as Record<string, unknown>, spaceUrl)
          if (found) pushMedia(found)
        }
      }
      return
    }
    if (typeof node === 'object') {
      const obj = node as Record<string, unknown>
      const directMedia = classifyMediaFromObject(obj, spaceUrl)
      if (directMedia) {
        pushMedia(directMedia)
        return
      }
      // Nested Gradio video/image wrappers: { video: { url }, image: { url } }
      for (const nestedKey of ['video', 'image', 'audio', 'file']) {
        if (obj[nestedKey] && typeof obj[nestedKey] === 'object') {
          const nested = classifyMediaFromObject(
            obj[nestedKey] as Record<string, unknown>,
            spaceUrl,
          )
          if (nested) pushMedia(nested)
        }
      }
      if (!text) {
        if (typeof obj.text === 'string' && obj.text.trim()) text = obj.text
        else if (typeof obj.content === 'string' && obj.content.trim()) text = obj.content
        else if (typeof obj.value === 'string' && obj.value.trim()) text = obj.value
      }
    }
  }

  if (Array.isArray(outputData)) {
    for (const item of outputData) walk(item)
  } else {
    walk(outputData)
  }

  return { text, media }
}

function buildGradioArgs(
  params: GradioParamInfo[],
  payload: PreparedContextPayload,
  temperature: number,
  isMediaMode: boolean,
): unknown[] {
  const latestUserText =
    [...payload.messages].reverse().find((m) => m.role === 'user')?.content ?? ''
  const combinedPrompt = isMediaMode ? latestUserText : buildGradioCombinedPrompt(payload)
  const historyPairs = buildGradioHistoryPairs(payload)
  const hasHistoryParam = params.some((p) => {
    const name = `${p.parameter_name ?? ''} ${p.label ?? ''} ${p.component ?? ''}`.toLowerCase()
    return /history|chatbot|messages/.test(name)
  })
  const hasSystemParam = params.some((p) => {
    const name = `${p.parameter_name ?? ''} ${p.label ?? ''}`.toLowerCase()
    return /system/.test(name)
  })

  let usedMainMessage = false

  return params.map((param) => {
    const name = `${param.parameter_name ?? ''} ${param.label ?? ''}`.toLowerCase()
    const component = (param.component ?? '').toLowerCase()
    const typeStr =
      typeof param.type === 'string' ? param.type.toLowerCase() : (param.type?.type ?? '').toLowerCase()

    // Skip negative prompt box so it stays at its default
    if (/negative|\bneg_?prompt\b/.test(name)) {
      return param.parameter_has_default ? param.parameter_default : ''
    }
    // Skip selector/config string fields (model, style, scheduler, lora, etc.) so
    // the user's prompt lands in the actual prompt textbox and defaults stay intact.
    const isSelectorOrConfig =
      component === 'dropdown' ||
      component === 'radio' ||
      component === 'image' ||
      component === 'gallery' ||
      /\b(model|model_choice|model_id|checkpoint|ckpt|style|style_selection|sampler|scheduler|lora|lora_1|lora_adapter|custom_lora|quality_prompt|aspect|aspect_choice|aspect_ratio|resolution|resolution_choice|size|mode|res_mode|preset|ref_image|ref_image_1|ref_image_2|reference|input_image|extra_images|multi_refs|ref_gallery)\b/.test(
        name,
      )
    if (isSelectorOrConfig) {
      if (param.parameter_has_default && param.parameter_default !== undefined) {
        return param.parameter_default
      }
      if (component === 'gallery' || typeStr === 'array') return []
      if (component === 'image' || /image|reference|ref_/.test(name) || typeStr === 'object') {
        return null
      }
      return ''
    }
    // Chatbot / history parameter
    if (/history|chatbot/.test(name) || component === 'chatbot') {
      return historyPairs
    }
    // System prompt parameter
    if (/system/.test(name) && (typeStr === 'string' || component === 'textbox' || !param.component)) {
      return payload.systemInstruction || (param.parameter_default ?? '')
    }
    // Temperature parameter
    if (/temp/.test(name) && (typeStr === 'number' || component === 'slider' || component === 'number')) {
      return temperature
    }
    // Primary user message / prompt textbox
    if (
      !usedMainMessage &&
      (typeStr === 'string' || component === 'textbox' || component === 'multimodaltextbox' || /message|prompt|query|input|text/.test(name))
    ) {
      usedMainMessage = true
      const textToSend =
        isMediaMode || hasHistoryParam || hasSystemParam ? latestUserText : combinedPrompt
      if (component === 'multimodaltextbox') {
        return { text: textToSend, files: [] }
      }
      return textToSend
    }
    // Use Space's declared default value when available
    if (param.parameter_has_default && param.parameter_default !== undefined) {
      return param.parameter_default
    }
    if (typeStr === 'boolean') return false
    if (typeStr === 'number') return 0
    if (typeStr === 'array') return []
    return null
  })
}

async function fetchGradioInfo(
  spaceUrl: string,
  apiKey: string,
  useProxy: boolean,
  signal?: AbortSignal,
): Promise<{ info: GradioInfoResponse; prefix: '/gradio_api' | '' }> {
  const headers: Record<string, string> = {}
  if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`

  for (const prefix of ['/gradio_api', ''] as const) {
    try {
      const res = await smartFetch(
        `${spaceUrl}${prefix}/info`,
        { method: 'GET', headers, signal },
        useProxy,
      )
      if (res.ok) {
        const info = (await res.json()) as GradioInfoResponse
        if (info?.named_endpoints && Object.keys(info.named_endpoints).length > 0) {
          return { info, prefix }
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err
    }
  }

  return { info: {}, prefix: '/gradio_api' }
}

function isGradioQuotaOrAuthError(err: unknown): boolean {
  if (err instanceof DOMException && err.name === 'AbortError') return false
  if (err instanceof ProviderApiError) {
    if (err.isRateLimit || err.status === 429 || err.status === 401 || err.status === 403) {
      return true
    }
    return /zerogpu|quota|runs limit|rate limit|exceeded|authenticate|huggingface token|hf_token|sign in|login|unauthorized/i.test(
      err.message,
    )
  }
  return false
}

async function callGradioSpace(args: {
  baseUrl: string
  apiKey: string
  endpoint: string
  payload: PreparedContextPayload
  temperature: number
  useProxy: boolean
  signal: AbortSignal
  callbacks: StreamCallbacks
}): Promise<{ content: string; reasoning: string; media?: GeneratedMedia[] }> {
  const token = args.apiKey.trim()
  // Always attempt anonymously first (even when an HF token is saved) to protect
  // account privacy and preserve personal ZeroGPU quota. Only fall back to the
  // saved HF token on the exact same Space if anonymous quota/auth blocks the call.
  try {
    return await callGradioSpaceOnce({ ...args, apiKey: '' })
  } catch (err) {
    if (args.signal.aborted || !token || !isGradioQuotaOrAuthError(err)) {
      throw err
    }
    console.info(
      `[Ultrax Gradio] Anonymous request on "${args.baseUrl}" hit quota/auth limit — retrying with saved HF token.`,
    )
    return await callGradioSpaceOnce({ ...args, apiKey: token })
  }
}

async function callGradioSpaceOnce(args: {
  baseUrl: string
  apiKey: string
  endpoint: string
  payload: PreparedContextPayload
  temperature: number
  useProxy: boolean
  signal: AbortSignal
  callbacks: StreamCallbacks
}): Promise<{ content: string; reasoning: string; media?: GeneratedMedia[] }> {
  const { baseUrl, apiKey, endpoint, payload, temperature, useProxy, signal, callbacks } = args

  const spaceUrl = normalizeGradioSpaceUrl(baseUrl)
  if (!spaceUrl) {
    throw new ProviderApiError('Missing Hugging Face Space ID or URL.')
  }

  const category = detectGradioSpaceCategory(baseUrl, endpoint)
  const isMediaMode = category !== 'chat'

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }
  if (apiKey) {
    headers['Authorization'] = `Bearer ${apiKey}`
  }

  // Timeout wrapper for /info + initial queue POST so dead/sleeping Spaces fail fast for auto-switch
  // while giving waking Spaces generous room (35s).
  const connectController = new AbortController()
  const onParentAbort = () => connectController.abort()
  signal.addEventListener('abort', onParentAbort, { once: true })
  const connectTimeout = window.setTimeout(() => connectController.abort(), 35_000)

  let info: GradioInfoResponse = {}
  let prefix: '/gradio_api' | '' = '/gradio_api'
  let chosenEndpoint = endpoint.trim()
    ? endpoint.trim().startsWith('/')
      ? endpoint.trim()
      : `/${endpoint.trim()}`
    : '/respond'
  let postTargetUrl = ''
  let initRes: Response

  try {
    const infoResult = await fetchGradioInfo(spaceUrl, apiKey, useProxy, connectController.signal)
    info = infoResult.info
    prefix = infoResult.prefix

    const endpoints = info.named_endpoints ?? {}
    if (!endpoints[chosenEndpoint] && Object.keys(endpoints).length > 0) {
      const preferred = [
        '/respond',
        '/chat',
        '/stream_chat',
        '/infer',
        '/generate',
        '/generate_video',
        '/text_to_video',
        '/t2v_generation',
        '/generate_speech',
        '/generate_first',
        '/generate_tts_audio',
        '/basic_tts',
        '/predict',
      ].find((e) => endpoints[e])
      chosenEndpoint = preferred ?? Object.keys(endpoints)[0]
    }

    const paramDefs = endpoints[chosenEndpoint]?.parameters
    const dataArray =
      paramDefs && paramDefs.length > 0
        ? buildGradioArgs(paramDefs, payload, temperature, isMediaMode)
        : [
            isMediaMode
              ? ([...payload.messages].reverse().find((m) => m.role === 'user')?.content ?? '')
              : buildGradioCombinedPrompt(payload),
          ]

    const fnName = chosenEndpoint.replace(/^\/+/, '')

    postTargetUrl = `${spaceUrl}${prefix}/call/${encodeURIComponent(fnName)}`
    initRes = await smartFetch(
      postTargetUrl,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ data: dataArray }),
        signal: connectController.signal,
      },
      useProxy,
    )

    if (initRes.status === 404 && prefix === '/gradio_api') {
      postTargetUrl = `${spaceUrl}/call/${encodeURIComponent(fnName)}`
      initRes = await smartFetch(
        postTargetUrl,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({ data: dataArray }),
          signal: connectController.signal,
        },
        useProxy,
      )
    }
  } catch (err) {
    if (signal.aborted) {
      throw new DOMException('Aborted', 'AbortError')
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ProviderApiError(
        `Gradio Space "${spaceUrl}" timed out (sleeping or overloaded).`,
        504,
      )
    }
    throw err
  } finally {
    window.clearTimeout(connectTimeout)
    signal.removeEventListener('abort', onParentAbort)
  }

  if (!initRes.ok) {
    const errMsg = await parseErrorMessage(initRes)
    throw new ProviderApiError(
      `Gradio Space "${spaceUrl}" returned an error on ${chosenEndpoint}: ${errMsg}.`,
      initRes.status,
    )
  }

  const initJson = (await initRes.json()) as { event_id?: string }
  const eventId = initJson.event_id
  if (!eventId) {
    throw new ProviderApiError('Gradio Space did not return an event_id.')
  }

  // Step 2: Stream result via SSE using a smart resettable inactivity watchdog.
  // Healthy ZeroGPU generations that take 3–5+ min keep sending heartbeats/progress frames,
  // which reset the idle timer every time bytes arrive — so they are NEVER cut off early.
  // Only a completely silent/stalled stream (no bytes for 3m, or 4m for video) or a runaway
  // infinite loop exceeding the hard safety ceiling (10m, or 15m for video) triggers timeout.
  const idleTimeoutMs = category === 'video' ? 240_000 : 180_000
  const maxTotalMs = category === 'video' ? 900_000 : 600_000
  const streamController = new AbortController()
  const onParentStreamAbort = () => streamController.abort()
  signal.addEventListener('abort', onParentStreamAbort, { once: true })

  let abortReason: 'idle' | 'max' | null = null
  let idleTimer = window.setTimeout(() => {
    abortReason = 'idle'
    streamController.abort()
  }, idleTimeoutMs)
  const resetIdleTimer = () => {
    window.clearTimeout(idleTimer)
    idleTimer = window.setTimeout(() => {
      abortReason = 'idle'
      streamController.abort()
    }, idleTimeoutMs)
  }
  const maxTimer = window.setTimeout(() => {
    abortReason = 'max'
    streamController.abort()
  }, maxTotalMs)

  // Derive SSE base from the real upstream URL (not initRes.url, which points to /api/proxy when proxied)
  const streamBase = (useProxy ? postTargetUrl : initRes.url || postTargetUrl).replace(/\/+$/, '')
  let latestRaw = ''
  let latestMedia: GeneratedMedia[] = []

  try {
    const streamRes = await smartFetch(
      `${streamBase}/${encodeURIComponent(eventId)}`,
      {
        method: 'GET',
        headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
        signal: streamController.signal,
      },
      useProxy,
    )

    if (!streamRes.ok) {
      throw new ProviderApiError(await parseErrorMessage(streamRes), streamRes.status)
    }
    if (!streamRes.body) {
      throw new ProviderApiError('Gradio Space returned an empty SSE stream.')
    }

    // Connected to SSE stream — reset idle watchdog
    resetIdleTimer()

    const reader = streamRes.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let currentEvent = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      // Any received chunk (heartbeat, queue update, progress, generating token) proves
      // the Space is still alive and working — keep resetting the inactivity timer.
      resetIdleTimer()

      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split(/\r?\n/)
      buffer = lines.pop() ?? ''

      for (const rawLine of lines) {
        const line = rawLine.trim()
        if (!line) {
          currentEvent = ''
          continue
        }
        if (line.startsWith('event:')) {
          currentEvent = line.slice(6).trim()
          continue
        }
        if (!line.startsWith('data:')) continue
        const dataStr = line.slice(5).trim()
        if (!dataStr || dataStr === 'null') continue

        if (currentEvent === 'error') {
          throw new ProviderApiError(`Gradio Space error: ${dataStr.slice(0, 260)}`)
        }

        if (currentEvent === 'generating' || currentEvent === 'complete' || !currentEvent) {
          try {
            const parsed = JSON.parse(dataStr) as unknown
            const { text, media } = extractGradioOutput(parsed, spaceUrl)
            if (media.length > 0) latestMedia = media
            if (text) latestRaw = text
            if (text || media.length > 0) {
              const split = splitThinkTags(latestRaw)
              callbacks.onChunk(
                split.content,
                split.reasoning,
                undefined,
                latestMedia.length > 0 ? latestMedia : undefined,
              )
            }
          } catch {
            // ignore non-JSON heartbeat/progress frames
          }
        }
      }
    }
  } catch (err) {
    if (signal.aborted) {
      throw new DOMException('Aborted', 'AbortError')
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      const detail =
        abortReason === 'max'
          ? `exceeded max safety limit (${Math.round(maxTotalMs / 60_000)}m)`
          : `stalled with no activity for ${Math.round(idleTimeoutMs / 60_000)}m`
      throw new ProviderApiError(`Gradio Space "${spaceUrl}" ${detail}.`, 504)
    }
    throw err
  } finally {
    window.clearTimeout(idleTimer)
    window.clearTimeout(maxTimer)
    signal.removeEventListener('abort', onParentStreamAbort)
  }

  const finalPair = splitThinkTags(latestRaw)
  if (!finalPair.content.trim() && latestMedia.length === 0) {
    throw new ProviderApiError(`Gradio Space "${spaceUrl}" returned no output.`)
  }
  const mediaOut = latestMedia.length > 0 ? latestMedia : undefined
  callbacks.onDone?.(finalPair.content, finalPair.reasoning, undefined, mediaOut)
  return { content: finalPair.content, reasoning: finalPair.reasoning, media: mediaOut }
}

/**
 * Fetches live available model IDs from a provider's `/models` endpoint
 * (or Gradio endpoint names for Hugging Face Spaces).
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

  if (preset.format === 'gradio') {
    const spaceUrl = normalizeGradioSpaceUrl(baseUrl)
    const { info } = await fetchGradioInfo(spaceUrl, apiKey, useProxy)
    const endpoints = Object.keys(info.named_endpoints ?? {}).filter(
      (name) => !/check_login|noop|delete_chat|load_chat|report_error/i.test(name),
    )
    if (endpoints.length === 0) {
      throw new Error(
        `No callable endpoints found at ${spaceUrl}. The Space may be sleeping (open it in a browser to wake it up) or blocking API discovery.`,
      )
    }
    return endpoints.sort()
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
          !/embedding|imagen|veo|tts|transcribe|whisper|aqa|robotics|computer-use|omni|live|lyria|banana|genie|decision|deep-research|native-audio|antigravity|-image/i.test(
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

const DEFAULT_GEMMA_TITLE_MODELS = [
  'gemma-4-26b-a4b-it',
  'gemma-4-31b-it',
]

function sanitizeGeneratedTitle(raw: string): string | null {
  const firstLine = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find(Boolean)
  if (!firstLine) return null
  const cleaned = firstLine
    .replace(/^(title|chat title)\s*:\s*/i, '')
    .replace(/^["'`*#_\s]+|["'`*#_\s.!?:;]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned || cleaned.length < 2) return null
  return cleaned.length > 60 ? `${cleaned.slice(0, 57).trimEnd()}…` : cleaned
}

const discoveredGemmaCache = new Map<string, string[]>()

async function getGemmaTitleCandidates(
  geminiProfile: ApiKeyProfile,
  baseUrl: string,
  apiKey: string,
  useProxy: boolean,
): Promise<string[]> {
  const fromProfile = geminiProfile.customModels.filter(
    (id) => /^gemma-/i.test(id) && !/embedding|tts|audio/i.test(id),
  )

  let fromLive: string[] = discoveredGemmaCache.get(geminiProfile.id) ?? []
  if (fromProfile.length === 0 && fromLive.length === 0) {
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 8000)
    try {
      const listRes = await smartFetch(
        `${baseUrl}/models?key=${encodeURIComponent(apiKey)}`,
        { method: 'GET', signal: controller.signal },
        useProxy,
      )
      if (listRes.ok) {
        const listJson = (await listRes.json()) as {
          models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>
        }
        fromLive = (listJson.models ?? [])
          .filter(
            (m) =>
              m.name &&
              /gemma/i.test(m.name) &&
              !/embedding|tts|audio/i.test(m.name) &&
              (!m.supportedGenerationMethods ||
                m.supportedGenerationMethods.includes('generateContent')),
          )
          .map((m) => (m.name ?? '').replace(/^models\//, ''))
          .filter(Boolean)
        if (fromLive.length > 0) {
          discoveredGemmaCache.set(geminiProfile.id, fromLive)
        }
      }
    } catch {
      // Ignore list failure; fall back to defaults
    } finally {
      window.clearTimeout(timeout)
    }
  }

  // Only keep real active Gemma models (prefers fast MoE 26B before dense 31B)
  const discovered = Array.from(new Set([...fromProfile, ...fromLive]))
  return discovered.length > 0
    ? discovered.sort((a, b) => a.localeCompare(b))
    : DEFAULT_GEMMA_TITLE_MODELS
}

/**
 * Generates a concise 3–5 word conversation title using a hosted Gemma model
 * on the user's Google Gemini API key. Fails silently (returns null).
 */
export async function generateChatTitleWithGemma(
  geminiProfile: ApiKeyProfile,
  userMessage: string,
  assistantMessage: string,
  preferLocalProxy = false,
): Promise<string | null> {
  const apiKey = geminiProfile.apiKey.trim()
  if (geminiProfile.providerId !== 'gemini' || !apiKey) return null
  const promptText = userMessage.trim()
  if (!promptText) return null

  const preset = getProviderPreset('gemini')
  const baseUrl = normalizeBaseUrl(geminiProfile.baseUrl || preset.baseUrl)
  const useProxy = shouldUseProxy(geminiProfile, preferLocalProxy)

  const candidates = await getGemmaTitleCandidates(geminiProfile, baseUrl, apiKey, useProxy)
  // Last-resort fallback only if all Gemma 4 models fail (e.g., transient HTTP 503 high demand)
  const fallbackModel = 'gemini-3.5-flash-lite'
  const orderedModels = candidates.includes(fallbackModel)
    ? candidates
    : [...candidates, fallbackModel]

  const userSnippet = promptText.slice(0, 500)
  const assistantSnippet = assistantMessage.trim().slice(0, 400)
  const instruction = assistantSnippet
    ? `Create a concise 3 to 5 word title summarizing this conversation. Return ONLY the title text, with no quotes, no markdown, and no punctuation at the end.\n\nUser: ${userSnippet}\nAssistant: ${assistantSnippet}`
    : `Create a concise 3 to 5 word title summarizing this request. Return ONLY the title text, with no quotes, no markdown, and no punctuation at the end.\n\nRequest: ${userSnippet}`

  for (const model of orderedModels) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController()
      const timeout = window.setTimeout(() => controller.abort(), 15000)
      try {
        const cleanModel = model.replace(/^models\//, '')
        const url = `${baseUrl}/models/${encodeURIComponent(cleanModel)}:generateContent?key=${encodeURIComponent(apiKey)}`
        const res = await smartFetch(
          url,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: instruction }] }],
              generationConfig: {
                temperature: 0.2,
                // Generous headroom so Gemma 4 internal thinking tokens never truncate the title
                maxOutputTokens: /^gemma-4/i.test(cleanModel) ? 2048 : 64,
              },
            }),
            signal: controller.signal,
          },
          useProxy,
        )

        if (!res.ok) {
          const errText = await res.text().catch(() => '')
          console.warn(
            `[Ultrax auto-title] ${cleanModel} attempt ${attempt + 1} failed (HTTP ${res.status}):`,
            errText.slice(0, 180),
          )
          if (res.status === 401 || res.status === 403) return null
          // Transient 503 high-demand spike: retry once after a short delay
          if (res.status === 503 && attempt === 0) {
            await new Promise((r) => window.setTimeout(r, 1200))
            continue
          }
          break
        }

        const json = (await res.json()) as {
          candidates?: Array<{
            finishReason?: string
            content?: {
              parts?: Array<{ text?: string; thought?: boolean }>
            }
          }>
        }
        const parts = json.candidates?.[0]?.content?.parts ?? []
        const text = parts
          .filter((p) => p.text && !p.thought)
          .map((p) => p.text)
          .join('')
        const title = sanitizeGeneratedTitle(text)
        if (title) return title
        console.warn(
          `[Ultrax auto-title] ${cleanModel} returned empty title (finishReason=${json.candidates?.[0]?.finishReason ?? 'unknown'})`,
        )
        break
      } catch (err) {
        console.warn(`[Ultrax auto-title] ${model} attempt ${attempt + 1} error:`, err)
        break
      } finally {
        window.clearTimeout(timeout)
      }
    }
  }

  return null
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

  // Never burn a daily free image generation quota just to test connectivity
  if (isOpenAIImageModel(profile.providerId, profile.defaultModel)) {
    return {
      ok: true,
      message: `Saved! Skipped live image ping to preserve your free daily quota on "${profile.defaultModel}".`,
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
