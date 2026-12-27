import { resolveActiveModelId } from '../config/providers'
import type {
  ApiKeyProfile,
  AppSettings,
  Conversation,
  ExportBundle,
  WebSearchConfig,
} from '../types/chat'

const STORAGE_KEYS = {
  conversations: 'ultrax_conversations_v1',
  keyProfiles: 'ultrax_api_keys_v1',
  settings: 'ultrax_settings_v1',
  searchConfig: 'ultrax_search_config_v1',
  helperGeminiKey: 'ultrax_helper_gemini_key_v1',
  chatVaultConfig: 'ultrax_chat_vault_cfg_v1',
  activeChatId: 'ultrax_active_chat_id_v1',
  activeKeyId: 'ultrax_active_key_id_v1',
  syncedChatIdsPrefix: 'ultrax_synced_chat_ids_v1_',
} as const

export interface ChatVaultConfig {
  enabled: boolean
  pinHash: string
  pinSalt: string
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

export async function hashVaultPin(
  pin: string,
  existingSalt?: string,
): Promise<{ hash: string; salt: string }> {
  const salt =
    existingSalt ||
    bytesToHex(crypto.getRandomValues(new Uint8Array(16)))
  const encoded = new TextEncoder().encode(`${salt}:${pin}`)
  const digest = await crypto.subtle.digest('SHA-256', encoded)
  return { hash: bytesToHex(new Uint8Array(digest)), salt }
}

export async function verifyVaultPin(
  pin: string,
  cfg: ChatVaultConfig,
): Promise<boolean> {
  if (!cfg.pinHash || !cfg.pinSalt) return false
  const { hash } = await hashVaultPin(pin, cfg.pinSalt)
  return hash === cfg.pinHash
}

export function loadChatVaultConfig(): ChatVaultConfig {
  const saved = safeRead<Partial<ChatVaultConfig>>(STORAGE_KEYS.chatVaultConfig, {})
  return {
    enabled: Boolean(saved.enabled),
    pinHash: typeof saved.pinHash === 'string' ? saved.pinHash : '',
    pinSalt: typeof saved.pinSalt === 'string' ? saved.pinSalt : '',
  }
}

export function saveChatVaultConfig(cfg: ChatVaultConfig): boolean {
  return safeWrite(STORAGE_KEYS.chatVaultConfig, cfg)
}

export const DEFAULT_SEARCH_CONFIG: WebSearchConfig = {
  provider: 'auto',
  mode: 'quick',
  timeRange: 'auto',
  tavilyApiKey: '',
  exaApiKey: '',
  exaProxyUrl: '',
  maxResults: 5,
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  themeId: 'crimson',
  handoffMode: 'full',
  maxContextMessages: 40,
  recentWindowSize: 12,
  temperature: 0.7,
  streaming: true,
  autoFallbackOnRateLimit: true,
  includeAttributionInHandoff: false,
  globalSystemPrompt: '',
  preferLocalProxy: false,
  showContextDividers: true,
  decisionModelEnabled: true,
  decisionAutoSearch: true,
  decisionRerankSearch: true,
  decisionAutoRouteModel: true,
}

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function safeWrite(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export function loadConversations(): Conversation[] {
  const list = safeRead<Conversation[]>(STORAGE_KEYS.conversations, [])
  if (!Array.isArray(list)) return []
  return list
    .filter((conv) => !conv.temporary && Array.isArray(conv.messages) && conv.messages.length > 0)
    .map((conv) => ({
      ...conv,
      messages: conv.messages.map((m) => ({ ...m, isStreaming: false })),
    }))
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
      return b.updatedAt - a.updatedAt
    })
}

export function saveConversations(conversations: Conversation[]): boolean {
  const persisted = conversations.filter((conv) => !conv.temporary && conv.messages.length > 0)
  return safeWrite(STORAGE_KEYS.conversations, persisted)
}

export function loadKeyProfiles(): ApiKeyProfile[] {
  const list = safeRead<ApiKeyProfile[]>(STORAGE_KEYS.keyProfiles, [])
  if (!Array.isArray(list)) return []
  return list.map((profile) => ({
    ...profile,
    defaultModel: resolveActiveModelId(profile.providerId, profile.defaultModel),
  }))
}

export function saveKeyProfiles(profiles: ApiKeyProfile[]): boolean {
  return safeWrite(STORAGE_KEYS.keyProfiles, profiles)
}

export function loadSettings(): AppSettings {
  const saved = safeRead<Partial<AppSettings>>(STORAGE_KEYS.settings, {})
  return { ...DEFAULT_SETTINGS, ...saved }
}

export function saveSettings(settings: AppSettings): boolean {
  return safeWrite(STORAGE_KEYS.settings, settings)
}

export function loadSearchConfig(): WebSearchConfig {
  const saved = safeRead<Partial<WebSearchConfig>>(STORAGE_KEYS.searchConfig, {})
  return { ...DEFAULT_SEARCH_CONFIG, ...saved }
}

export function saveSearchConfig(config: WebSearchConfig): boolean {
  return safeWrite(STORAGE_KEYS.searchConfig, config)
}

export function loadHelperGeminiKey(): string {
  try {
    return localStorage.getItem(STORAGE_KEYS.helperGeminiKey) ?? ''
  } catch {
    return ''
  }
}

export function saveHelperGeminiKey(key: string): boolean {
  try {
    if (!key.trim()) {
      localStorage.removeItem(STORAGE_KEYS.helperGeminiKey)
    } else {
      localStorage.setItem(STORAGE_KEYS.helperGeminiKey, key.trim())
    }
    return true
  } catch {
    return false
  }
}

export function loadActiveChatId(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEYS.activeChatId)
  } catch {
    return null
  }
}

export function saveActiveChatId(id: string | null): void {
  try {
    if (id) localStorage.setItem(STORAGE_KEYS.activeChatId, id)
    else localStorage.removeItem(STORAGE_KEYS.activeChatId)
  } catch {
    // ignore storage errors
  }
}

export function loadActiveKeyId(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEYS.activeKeyId)
  } catch {
    return null
  }
}

export function saveActiveKeyId(id: string | null): void {
  try {
    if (id) localStorage.setItem(STORAGE_KEYS.activeKeyId, id)
    else localStorage.removeItem(STORAGE_KEYS.activeKeyId)
  } catch {
    // ignore storage errors
  }
}

export function loadSyncedChatIds(userId: string): Set<string> {
  const list = safeRead<string[]>(`${STORAGE_KEYS.syncedChatIdsPrefix}${userId}`, [])
  return new Set(Array.isArray(list) ? list : [])
}

export function saveSyncedChatIds(userId: string, ids: Set<string>): void {
  safeWrite(`${STORAGE_KEYS.syncedChatIdsPrefix}${userId}`, Array.from(ids))
}

export function buildExportBundle(
  conversations: Conversation[],
  settings: AppSettings,
  keyProfiles: ApiKeyProfile[],
  includeKeys: boolean,
): ExportBundle {
  return {
    version: 1,
    app: 'Ultrax',
    exportedAt: Date.now(),
    conversations,
    settings,
    ...(includeKeys ? { keyProfiles } : {}),
  }
}

export function exportConversationAsMarkdown(conversation: Conversation): string {
  const header = [
    `# ${conversation.title}`,
    ``,
    `> Exported from **Ultrax** on ${new Date().toLocaleString()}`,
    conversation.systemPrompt ? `\n**System Prompt:** ${conversation.systemPrompt}\n` : '',
    `---`,
    ``,
  ]
    .filter((line) => line !== undefined)
    .join('\n')

  const body = conversation.messages
    .map((m) => {
      if (m.role === 'user') {
        const fileNote =
          m.attachments && m.attachments.length > 0
            ? `\n\n_Attachments: ${m.attachments.map((a) => a.name).join(', ')}_`
            : ''
        return `### You\n\n${m.content}${fileNote}\n`
      }
      if (m.role === 'assistant') {
        const meta = [m.keyLabel, m.model].filter(Boolean).join(' · ')
        const label = meta ? `### Assistant (${meta})` : '### Assistant'
        return `${label}\n\n${m.content}\n`
      }
      return `> *System: ${m.content}*\n`
    })
    .join('\n---\n\n')

  return `${header}${body}`
}

export function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
