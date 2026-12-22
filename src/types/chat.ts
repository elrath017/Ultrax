export type ProviderId =
  | 'gemini'
  | 'groq'
  | 'openrouter'
  | 'mistral'
  | 'cerebras'
  | 'github'
  | 'deepseek'
  | 'cohere'
  | 'huggingface'
  | 'together'
  | 'inferway'
  | 'openai'
  | 'anthropic'
  | 'ollama'
  | 'gradio'
  | 'custom'

export type ApiFormat = 'openai' | 'gemini' | 'anthropic' | 'gradio'

export interface ModelOption {
  id: string
  label: string
  free?: boolean
  reasoning?: boolean
  vision?: boolean
  image?: boolean
  contextWindow?: string
}

export interface ProviderPreset {
  id: ProviderId
  name: string
  shortName: string
  format: ApiFormat
  baseUrl: string
  modelsUrl?: string
  keyPlaceholder: string
  getKeyUrl: string
  hasFreeTier: boolean
  freeNote?: string
  color: string
  gradient: string
  requiresProxy?: boolean
  supportsNoKey?: boolean
  supportsVision?: boolean
  defaultModel: string
  models: ModelOption[]
}

export interface ApiKeyProfile {
  id: string
  label: string
  providerId: ProviderId
  apiKey: string
  baseUrl: string
  defaultModel: string
  customModels: string[]
  enabled: boolean
  pinned?: boolean
  useProxy: boolean
  createdAt: number
  lastUsedAt?: number
  lastStatus?: 'ok' | 'error' | 'rate_limited' | 'untested'
  lastError?: string
}

export interface Attachment {
  id: string
  name: string
  mimeType: string
  size: number
  kind: 'image' | 'text'
  /** Data URL for images, plain text content for text/code files */
  data: string
}

export interface SwitchContextMeta {
  fromKeyLabel?: string
  fromProviderId?: ProviderId
  fromModel?: string
  toKeyLabel: string
  toProviderId: ProviderId
  toModel: string
  transferredMessages: number
  estimatedTokens: number
  mode: HandoffMode
  timestamp: number
}

export type MessageRole = 'user' | 'assistant' | 'system'

export interface WebSearchSource {
  title: string
  url: string
  publishedDate?: string
}

export type WebSearchProvider = 'auto' | 'tavily' | 'exa' | 'native'
export type WebSearchMode = 'quick' | 'news' | 'deep'
export type WebSearchTimeRange = 'auto' | 'any' | 'day' | 'week' | 'month' | 'year'

export interface WebSearchConfig {
  provider: WebSearchProvider
  mode: WebSearchMode
  timeRange: WebSearchTimeRange
  tavilyApiKey: string
  exaApiKey: string
  exaProxyUrl?: string
  maxResults: number
}

export interface GeneratedMedia {
  kind: 'image' | 'audio' | 'video'
  url: string
  name?: string
}

export interface ChatMessage {
  id: string
  role: MessageRole
  content: string
  timestamp: number
  /** Attachments included on user messages */
  attachments?: Attachment[]
  /** Generated image/audio/video outputs (e.g. from HF Gradio Spaces) */
  media?: GeneratedMedia[]
  /** Metadata about which key/model generated an assistant response */
  providerId?: ProviderId
  keyProfileId?: string
  keyLabel?: string
  model?: string
  reasoning?: string
  /** Web search citations returned by Gemini Google Search grounding */
  sources?: WebSearchSource[]
  searchQueries?: string[]
  /** If this turn happened immediately after switching keys/models */
  switchMeta?: SwitchContextMeta
  /** Error state for failed turns so user can retry with another key */
  error?: string
  errorStatus?: number
  isRateLimit?: boolean
  isStreaming?: boolean
}

export type HandoffMode = 'full' | 'hybrid' | 'recent'

export interface Conversation {
  id: string
  title: string
  messages: ChatMessage[]
  systemPrompt: string
  pinned: boolean
  createdAt: number
  updatedAt: number
  /** Rolling summary cached for hybrid long-context handoffs */
  rollingSummary?: string
  activeKeyProfileId?: string
  activeModel?: string
}

export interface AppSettings {
  theme: 'dark' | 'light'
  handoffMode: HandoffMode
  maxContextMessages: number
  recentWindowSize: number
  temperature: number
  streaming: boolean
  autoFallbackOnRateLimit: boolean
  includeAttributionInHandoff: boolean
  globalSystemPrompt: string
  preferLocalProxy: boolean
  showContextDividers: boolean
}

export interface PreparedContextPayload {
  systemInstruction: string
  messages: Array<{
    role: 'user' | 'assistant'
    content: string
    attachments?: Attachment[]
  }>
  summaryUsed: string | null
  includedCount: number
  totalCount: number
  droppedCount: number
  estimatedTokens: number
  mode: HandoffMode
}

export interface ExportBundle {
  version: number
  app: 'Ultrax'
  exportedAt: number
  conversations: Conversation[]
  settings: AppSettings
  keyProfiles?: ApiKeyProfile[]
}
