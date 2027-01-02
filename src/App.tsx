import {
  isSignInWithEmailLink,
  onAuthStateChanged,
  sendSignInLinkToEmail,
  signInWithEmailLink,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth'
import {
  ArrowDown,
  ArrowLeftRight,
  Download,
  Menu,
  MessageSquareDashed,
  MessageSquarePlus,
  PanelLeftOpen,
  ShieldOff,
} from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChatMessageItem } from './components/ChatMessageItem'
import type { CloudSyncStatus } from './components/CloudSyncModal'
import { Composer } from './components/Composer'
import { CursorGlow } from './components/CursorGlow'
import { ModelSwitcher } from './components/ModelSwitcher'
import { Sidebar } from './components/Sidebar'
import { WelcomeScreen } from './components/WelcomeScreen'

const CloudSyncModal = lazy(() =>
  import('./components/CloudSyncModal').then((m) => ({ default: m.CloudSyncModal })),
)
const ContextInspectorDrawer = lazy(() =>
  import('./components/ContextInspectorDrawer').then((m) => ({
    default: m.ContextInspectorDrawer,
  })),
)
const KeyVaultModal = lazy(() =>
  import('./components/KeyVaultModal').then((m) => ({ default: m.KeyVaultModal })),
)
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal })),
)
import {
  detectGradioSpaceCategory,
  getGradioFallbackPresets,
  type GradioSpaceCategory,
  type GradioSpacePreset,
} from './config/gradioSpaces'
import { getProviderPreset } from './config/providers'
import {
  DEFAULT_DARK_THEME_ID,
  DEFAULT_LIGHT_THEME_ID,
  getThemePreset,
} from './config/themes'
import {
  fetchProviderModels,
  generateChatTitleWithGemma,
  isOpenAIImageModel,
  ProviderApiError,
  sendChatCompletion,
} from './lib/aiClient'
import {
  deleteConversationFromCloud,
  fetchAllCloudConversations,
  fetchCloudSettings,
  fetchEncryptedVaultBlob,
  pushConversationToCloud,
  pushSettingsToCloud,
  saveEncryptedVaultToCloud,
  saveEncryptedVaultWithHandle,
  subscribeToCloudConversations,
  subscribeToEncryptedVault,
  unlockEncryptedVault,
  unlockEncryptedVaultWithHandle,
} from './lib/cloudSync'
import { prepareContextPayload } from './lib/contextHandoff'
import {
  clearDeviceVaultHandle,
  decryptConversationFromStorage,
  encryptConversationForStorage,
  isEncryptedConversation,
  loadDeviceVaultHandle,
  saveDeviceVaultHandle,
  type EncryptedVaultBlob,
  type UnlockedVaultHandle,
} from './lib/cryptoVault'
import {
  canUseDecisionModel,
  evaluateAutoSearchDecision,
  evaluateModelRoutingDecision,
  isUncensoredProfileOrModel,
  rerankSearchResultsWithDecision,
  UNCENSORED_PATTERN,
} from './lib/decisionClient'
import { createGoogleProvider, getFirebaseAuth, isFirebaseConfigured } from './lib/firebase'
import { deriveChatTitle, formatTokenCount, generateId } from './lib/id'
import {
  deleteChatMediaFromCloud,
  deleteChatMediaLocally,
  migrateChatMediaEncryption,
  persistAttachmentList,
  persistGeneratedMediaList,
  setActiveMediaVaultHandle,
} from './lib/mediaStore'
import {
  buildExportBundle,
  DEFAULT_SEARCH_CONFIG,
  DEFAULT_SETTINGS,
  exportConversationAsMarkdown,
  hashVaultPin,
  loadActiveChatId,
  loadActiveKeyId,
  loadChatVaultConfig,
  loadConversations,
  loadHelperGeminiKey,
  loadKeyProfiles,
  loadSearchConfig,
  loadSettings,
  loadSyncedChatIds,
  saveActiveChatId,
  saveActiveKeyId,
  saveChatVaultConfig,
  saveConversations,
  saveHelperGeminiKey,
  saveKeyProfiles,
  saveSearchConfig,
  saveSettings,
  saveSyncedChatIds,
  triggerFileDownload,
  verifyVaultPin,
  type ChatVaultConfig,
} from './lib/storage'
import {
  formatSearchContextForPrompt,
  hasExternalSearchKey,
  runExternalWebSearch,
} from './lib/webSearch'
import type {
  ApiKeyProfile,
  AppSettings,
  Attachment,
  ChatMessage,
  Conversation,
  ExportBundle,
  HandoffMode,
  ProviderId,
  SwitchContextMeta,
  ThemeId,
  WebSearchConfig,
  WebSearchSource,
} from './types/chat'

function getVaultFingerprint(
  profiles: ApiKeyProfile[],
  searchConfig?: WebSearchConfig,
  helperGeminiApiKey = '',
  chatVaultConfig?: ChatVaultConfig,
): string {
  return JSON.stringify({
    profiles: profiles.map((k) => ({
      id: k.id,
      label: k.label,
      providerId: k.providerId,
      apiKey: k.apiKey,
      baseUrl: k.baseUrl,
      defaultModel: k.defaultModel,
      customModels: k.customModels,
      enabled: k.enabled,
      pinned: Boolean(k.pinned),
      uncensored: Boolean(k.uncensored),
      useProxy: k.useProxy,
    })),
    searchConfig: searchConfig
      ? {
          provider: searchConfig.provider,
          mode: searchConfig.mode ?? 'quick',
          timeRange: searchConfig.timeRange ?? 'auto',
          tavilyApiKey: searchConfig.tavilyApiKey,
          exaApiKey: searchConfig.exaApiKey,
          exaProxyUrl: searchConfig.exaProxyUrl ?? '',
          maxResults: searchConfig.maxResults,
        }
      : undefined,
    helperGeminiApiKey: helperGeminiApiKey.trim(),
    chatVaultConfig:
      chatVaultConfig && (chatVaultConfig.pinHash || chatVaultConfig.pinSalt)
        ? {
            enabled: Boolean(chatVaultConfig.enabled),
            pinHash: chatVaultConfig.pinHash,
            pinSalt: chatVaultConfig.pinSalt,
          }
        : null,
  })
}

function createTemporaryConversation(
  activeKey?: ApiKeyProfile | null,
  model?: string,
): Conversation {
  const now = Date.now()
  return {
    id: generateId('temp'),
    title: 'Temporary chat',
    messages: [],
    systemPrompt: '',
    pinned: false,
    temporary: true,
    createdAt: now,
    updatedAt: now,
    activeKeyProfileId: activeKey?.id,
    activeModel: model || activeKey?.defaultModel,
  }
}

export function App() {
  const [keyProfiles, setKeyProfiles] = useState<ApiKeyProfile[]>(() => loadKeyProfiles())
  const [conversations, setConversations] = useState<Conversation[]>(() => loadConversations())
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings())
  const [searchConfig, setSearchConfig] = useState<WebSearchConfig>(() => loadSearchConfig())
  const [helperGeminiKey, setHelperGeminiKey] = useState<string>(() => loadHelperGeminiKey())
  const [chatVaultConfig, setChatVaultConfig] = useState<ChatVaultConfig>(() => loadChatVaultConfig())
  const [activeChatId, setActiveChatId] = useState<string | null>(() => {
    const savedId = loadActiveChatId()
    if (!savedId) return null
    // Never leave a vaulted chat visible after a page refresh (Vault always starts locked)
    const savedChats = loadConversations()
    const match = savedChats.find((c) => c.id === savedId)
    return match?.vaulted ? null : savedId
  })
  const [isTemporaryMode, setIsTemporaryMode] = useState(false)
  const [temporaryChat, setTemporaryChat] = useState<Conversation | null>(null)
  const [activeKeyId, setActiveKeyId] = useState<string | null>(() => loadActiveKeyId())
  const [activeModel, setActiveModel] = useState<string>('')

  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  )
  const [keyVaultOpen, setKeyVaultOpen] = useState(false)
  const [keyVaultPreselect, setKeyVaultPreselect] = useState<ProviderId | undefined>(undefined)
  const [inspectorOpen, setInspectorOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [cloudModalOpen, setCloudModalOpen] = useState(false)
  const [cloudUser, setCloudUser] = useState<User | null>(null)
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>('disconnected')
  const [syncError, setSyncError] = useState<string | null>(null)
  const [remoteVaultMeta, setRemoteVaultMeta] = useState<EncryptedVaultBlob | null>(null)
  const [vaultHandle, setVaultHandle] = useState<UnlockedVaultHandle | null>(null)
  const [vaultSyncing, setVaultSyncing] = useState(false)
  const [pendingMagicLinkUrl, setPendingMagicLinkUrl] = useState<string | null>(null)
  const [cursorGlowEnabled, setCursorGlowEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('ultrax_cursor_glow_v1')
      return saved === null ? true : saved === 'true'
    } catch {
      return true
    }
  })
  const [webSearchEnabled, setWebSearchEnabled] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [showScrollBottom, setShowScrollBottom] = useState(false)
  const [generatingChatIds, setGeneratingChatIds] = useState<Set<string>>(() => new Set())

  const abortControllersRef = useRef<Map<string, AbortController>>(new Map())
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const messageListRef = useRef<HTMLDivElement>(null)
  const bottomAnchorRef = useRef<HTMLDivElement>(null)
  const shouldAutoScrollRef = useRef(true)
  const pinUntilRef = useRef<number>(0)
  const lastScrolledChatIdRef = useRef<string | null>(null)
  const lastPushedMapRef = useRef<Map<string, number>>(new Map())
  const knownSyncedIdsRef = useRef<Set<string>>(new Set())
  const initialCloudLoadDoneRef = useRef(false)
  const initialVaultLoadDoneRef = useRef(false)
  const lastSyncedVaultFpRef = useRef<string | null>(null)
  const lastAppliedVaultCipherRef = useRef<string | null>(null)
  const lastDarkThemeIdRef = useRef<ThemeId>(DEFAULT_DARK_THEME_ID)
  const lastLightThemeIdRef = useRef<ThemeId>(DEFAULT_LIGHT_THEME_ID)
  const lastPushedSettingsJsonRef = useRef<string | null>(null)
  const vaultHandleRef = useRef<UnlockedVaultHandle | null>(vaultHandle)
  vaultHandleRef.current = vaultHandle
  const encryptedVaultCacheRef = useRef<Map<string, { sig: string; encrypted: Conversation }>>(new Map())
  const migratedMediaChatIdsRef = useRef<Set<string>>(new Set())
  const saveSeqRef = useRef(0)
  const generatingChatIdsRef = useRef<Set<string>>(generatingChatIds)
  generatingChatIdsRef.current = generatingChatIds
  const activeKeyIdRef = useRef<string | null>(activeKeyId)
  activeKeyIdRef.current = activeKeyId
  const activeChatIdRef = useRef<string | null>(activeChatId)
  useEffect(() => {
    activeChatIdRef.current = activeChatId
  }, [activeChatId])
  const conversationsRef = useRef<Conversation[]>(conversations)
  conversationsRef.current = conversations
  const temporaryChatRef = useRef<Conversation | null>(temporaryChat)
  temporaryChatRef.current = temporaryChat
  const keyProfilesRef = useRef<ApiKeyProfile[]>(keyProfiles)
  keyProfilesRef.current = keyProfiles
  const searchConfigRef = useRef<WebSearchConfig>(searchConfig)
  searchConfigRef.current = searchConfig
  const helperGeminiKeyRef = useRef<string>(helperGeminiKey)
  helperGeminiKeyRef.current = helperGeminiKey
  const chatVaultConfigRef = useRef<ChatVaultConfig>(chatVaultConfig)
  chatVaultConfigRef.current = chatVaultConfig

  const resolveHelperGeminiProfile = useCallback(
    (preferTarget?: ApiKeyProfile | null): ApiKeyProfile | null => {
      const dedicated = helperGeminiKeyRef.current.trim()
      if (dedicated) {
        return {
          id: 'helper_gemini_key',
          label: 'Dedicated Gemini Helper',
          providerId: 'gemini',
          apiKey: dedicated,
          baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
          defaultModel: 'gemma-4-26b-a4b-it',
          customModels: [],
          enabled: true,
          useProxy: false,
          createdAt: 0,
        }
      }
      if (preferTarget && preferTarget.providerId === 'gemini' && preferTarget.apiKey.trim()) {
        return preferTarget
      }
      return (
        keyProfilesRef.current.find(
          (k) => k.enabled && k.providerId === 'gemini' && k.apiKey.trim().length > 0,
        ) ?? null
      )
    },
    [],
  )

  /**
   * Authoritatively replaces local API keys with the decrypted cloud list so
   * deletions and reordering made on another device match 1:1 with zero zombie keys.
   * Only transient runtime status fields (`lastStatus`, `lastError`, `lastUsedAt`)
   * are preserved from matching local profiles.
   */
  const applyCloudVaultContent = useCallback(
    (
      decrypted: {
        profiles: ApiKeyProfile[]
        searchConfig?: WebSearchConfig
        helperGeminiApiKey?: string
        chatVaultConfig?: ChatVaultConfig
      },
      cipher?: string,
    ) => {
      const nextSearch = decrypted.searchConfig
        ? { ...DEFAULT_SEARCH_CONFIG, ...decrypted.searchConfig }
        : searchConfigRef.current
      if (decrypted.searchConfig) {
        setSearchConfig(nextSearch)
      }
      const nextHelperKey =
        decrypted.helperGeminiApiKey !== undefined
          ? decrypted.helperGeminiApiKey
          : helperGeminiKeyRef.current
      if (decrypted.helperGeminiApiKey !== undefined) {
        setHelperGeminiKey(nextHelperKey)
      }

      const remoteChatVault = decrypted.chatVaultConfig
      let nextChatVaultForFp: ChatVaultConfig | undefined
      if (remoteChatVault && (remoteChatVault.pinHash || remoteChatVault.pinSalt)) {
        setChatVaultConfig(remoteChatVault)
        nextChatVaultForFp = remoteChatVault
      } else {
        // Remote blob predates chatVaultConfig syncing: keep local PIN so auto-sync uploads it
        nextChatVaultForFp = undefined
      }

      const localById = new Map(keyProfilesRef.current.map((k) => [k.id, k]))
      const exactCloudProfiles: ApiKeyProfile[] = decrypted.profiles.map((remote) => {
        const local = localById.get(remote.id)
        return local
          ? {
              ...remote,
              lastStatus: local.lastStatus ?? remote.lastStatus,
              lastError: local.lastError ?? remote.lastError,
              lastUsedAt: local.lastUsedAt ?? remote.lastUsedAt,
            }
          : remote
      })

      lastSyncedVaultFpRef.current = getVaultFingerprint(
        exactCloudProfiles,
        nextSearch,
        nextHelperKey,
        nextChatVaultForFp,
      )
      if (cipher) {
        lastAppliedVaultCipherRef.current = cipher
      }
      setKeyProfiles(exactCloudProfiles)

      const currentActiveId = activeKeyIdRef.current
      if (!currentActiveId || !exactCloudProfiles.some((k) => k.id === currentActiveId && k.enabled)) {
        const nextEnabled = [...exactCloudProfiles]
          .filter((k) => k.enabled)
          .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)))[0]
        setActiveKeyId(nextEnabled?.id ?? null)
        setActiveModel(nextEnabled?.defaultModel ?? '')
      }
      return exactCloudProfiles
    },
    [],
  )

  const enabledKeys = useMemo(
    () =>
      keyProfiles
        .filter((k) => k.enabled)
        .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))),
    [keyProfiles],
  )

  const activeKey = useMemo(() => {
    if (enabledKeys.length === 0) return null
    return enabledKeys.find((k) => k.id === activeKeyId) ?? enabledKeys[0]
  }, [enabledKeys, activeKeyId])

  const activeConversation = useMemo(() => {
    if (isTemporaryMode) return temporaryChat
    if (!activeChatId) return null
    return conversations.find((c) => c.id === activeChatId) ?? null
  }, [isTemporaryMode, temporaryChat, conversations, activeChatId])

  const resolvedModel = activeModel || activeKey?.defaultModel || ''

  const contextStats = useMemo(() => {
    if (!activeConversation || !activeKey) return null
    return prepareContextPayload(activeConversation, activeKey, resolvedModel, settings)
  }, [activeConversation, activeKey, resolvedModel, settings])

  const showToast = useCallback((message: string) => {
    setToast(message)
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev))
    }, 2800)
  }, [])

  const activeTheme = useMemo(
    () => getThemePreset(settings.themeId, settings.theme),
    [settings.themeId, settings.theme],
  )

  // Sync active theme palette, dark class, and mobile browser theme-color meta
  useEffect(() => {
    const root = document.documentElement
    root.setAttribute('data-theme', activeTheme.id)
    if (activeTheme.mode === 'dark') {
      root.classList.add('dark')
      lastDarkThemeIdRef.current = activeTheme.id
    } else {
      root.classList.remove('dark')
      lastLightThemeIdRef.current = activeTheme.id
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]')
    if (metaTheme) {
      metaTheme.setAttribute('content', activeTheme.themeColor)
    }
  }, [activeTheme])

  // Keep mediaStore decryption handle synchronized with Cloud Vault lock state
  useEffect(() => {
    setActiveMediaVaultHandle(vaultHandle)
  }, [vaultHandle])

  // Persist conversations to localStorage — vaulted chats are AES-256-GCM encrypted
  // whenever the Cloud Vault is unlocked so DevTools/localStorage only holds ciphertext.
  useEffect(() => {
    const seq = ++saveSeqRef.current
    const handle = vaultHandleRef.current
    const needsEncrypt =
      Boolean(handle) &&
      conversations.some((c) => c.vaulted && !c.temporary && !isEncryptedConversation(c))

    if (!needsEncrypt || !handle) {
      saveConversations(conversations)
      return
    }

    Promise.all(
      conversations.map(async (c) => {
        if (!c.vaulted || c.temporary || isEncryptedConversation(c)) return c
        const sig = `${c.id}:${c.updatedAt}:${c.pinned ? 1 : 0}:${c.messages.length}`
        const cached = encryptedVaultCacheRef.current.get(c.id)
        if (cached && cached.sig === sig) return cached.encrypted
        const encrypted = await encryptConversationForStorage(c, handle)
        encryptedVaultCacheRef.current.set(c.id, { sig, encrypted })
        return encrypted
      }),
    )
      .then((safeList) => {
        if (saveSeqRef.current === seq) {
          saveConversations(safeList)
        }
      })
      .catch(() => {
        // Fallback safety: do not drop data if crypto unexpectedly fails
      })
  }, [conversations, vaultHandle])

  // On Cloud Vault unlock: decrypt any encrypted vaulted chats in memory AND
  // automatically migrate any older plaintext vaulted chats + images to AES-256-GCM.
  useEffect(() => {
    if (!vaultHandle) return
    let cancelled = false
    const handle = vaultHandle
    const uid = cloudUser?.uid ?? null

    const runDecryptAndMigrate = async () => {
      const currentList = conversationsRef.current
      const encryptedTargets = currentList.filter((c) => c.vaulted && isEncryptedConversation(c))
      const plaintextTargets = currentList.filter(
        (c) => c.vaulted && !c.temporary && !isEncryptedConversation(c),
      )

      // 1. Decrypt existing encrypted vaulted chats into memory
      if (encryptedTargets.length > 0) {
        const decryptedMap = new Map<string, Conversation>()
        await Promise.all(
          encryptedTargets.map(async (encConv) => {
            const plain = await decryptConversationFromStorage(encConv, handle)
            if (plain) {
              const sig = `${plain.id}:${plain.updatedAt}:${plain.pinned ? 1 : 0}:${plain.messages.length}`
              encryptedVaultCacheRef.current.set(plain.id, { sig, encrypted: encConv })
              decryptedMap.set(plain.id, plain)
            }
          }),
        )
        if (!cancelled && decryptedMap.size > 0) {
          setConversations((prev) =>
            prev.map((c) => {
              const dec = decryptedMap.get(c.id)
              return dec && isEncryptedConversation(c) ? dec : c
            }),
          )
        }
      }

      // 2. Migrate older plaintext vaulted chats -> encrypted in localStorage & Firestore
      let migratedChats = 0
      for (const plainConv of plaintextTargets) {
        if (cancelled) return
        if (plainConv.messages.some((m) => m.isStreaming)) continue
        try {
          const encrypted = await encryptConversationForStorage(plainConv, handle)
          const sig = `${plainConv.id}:${plainConv.updatedAt}:${plainConv.pinned ? 1 : 0}:${plainConv.messages.length}`
          encryptedVaultCacheRef.current.set(plainConv.id, { sig, encrypted })
          if (uid) {
            await pushConversationToCloud(uid, encrypted, handle)
            lastPushedMapRef.current.set(plainConv.id, plainConv.updatedAt)
            knownSyncedIdsRef.current.add(plainConv.id)
          }
          migratedChats++
        } catch {
          // Leave untouched if encryption fails
        }
      }

      // 3. Migrate older plaintext images belonging to vaulted chats -> encrypted_image
      const allVaultedIds = Array.from(
        new Set([
          ...encryptedTargets.map((c) => c.id),
          ...plaintextTargets.map((c) => c.id),
        ]),
      )
      let migratedImages = 0
      for (const chatId of allVaultedIds) {
        if (cancelled) return
        const migKey = `${handle.salt}:${uid ?? 'local'}:${chatId}`
        if (migratedMediaChatIdsRef.current.has(migKey)) continue
        migratedMediaChatIdsRef.current.add(migKey)
        migratedImages += await migrateChatMediaEncryption(chatId, 'encrypt', handle, uid)
      }

      if (!cancelled && (migratedChats > 0 || migratedImages > 0)) {
        const parts: string[] = []
        if (migratedChats > 0) parts.push(`${migratedChats} chat(s)`)
        if (migratedImages > 0) parts.push(`${migratedImages} image(s)`)
        showToast(`Encrypted ${parts.join(' & ')} in your Private Vault`)
      }
    }

    void runDecryptAndMigrate()
    return () => {
      cancelled = true
    }
  }, [vaultHandle, cloudUser, showToast])

  useEffect(() => {
    saveKeyProfiles(keyProfiles)
  }, [keyProfiles])

  useEffect(() => {
    saveSettings(settings)
  }, [settings])

  useEffect(() => {
    saveSearchConfig(searchConfig)
  }, [searchConfig])

  useEffect(() => {
    saveHelperGeminiKey(helperGeminiKey)
  }, [helperGeminiKey])

  useEffect(() => {
    saveChatVaultConfig(chatVaultConfig)
  }, [chatVaultConfig])

  useEffect(() => {
    try {
      localStorage.setItem('ultrax_cursor_glow_v1', String(cursorGlowEnabled))
    } catch {
      // ignore storage errors
    }
  }, [cursorGlowEnabled])

  useEffect(() => {
    saveActiveChatId(activeChatId)
  }, [activeChatId])

  useEffect(() => {
    saveActiveKeyId(activeKey?.id ?? null)
  }, [activeKey])

  // Complete passwordless Email Magic Link sign-in if the URL contains a Firebase sign-in link
  useEffect(() => {
    if (!isFirebaseConfigured) return
    const auth = getFirebaseAuth()
    if (!auth) return
    const href = window.location.href
    if (!isSignInWithEmailLink(auth, href)) return

    let savedEmail = ''
    try {
      savedEmail = localStorage.getItem('ultrax_email_link_pending_v1') ?? ''
    } catch {
      savedEmail = ''
    }

    if (!savedEmail) {
      // Opened the email link in a different browser/device — ask user to confirm their email
      setPendingMagicLinkUrl(href)
      setCloudModalOpen(true)
      return
    }

    signInWithEmailLink(auth, savedEmail, href)
      .then(() => {
        try {
          localStorage.removeItem('ultrax_email_link_pending_v1')
        } catch {
          // ignore
        }
        window.history.replaceState({}, document.title, window.location.pathname)
        showToast('Signed in via magic link — syncing your Ultrax chats')
      })
      .catch((err) => {
        setSyncError(err instanceof Error ? err.message : 'Magic link sign-in failed or expired.')
        setCloudModalOpen(true)
      })
  }, [showToast])

  // Observe Firebase Auth state when configured
  useEffect(() => {
    if (!isFirebaseConfigured) return
    const auth = getFirebaseAuth()
    if (!auth) return

    return onAuthStateChanged(auth, (user) => {
      setCloudUser(user)
      if (!user) {
        setSyncStatus('disconnected')
        setSyncError(null)
        setRemoteVaultMeta(null)
        setVaultHandle(null)
        lastSyncedVaultFpRef.current = null
        lastAppliedVaultCipherRef.current = null
        lastPushedMapRef.current.clear()
        knownSyncedIdsRef.current.clear()
        initialCloudLoadDoneRef.current = false
        initialVaultLoadDoneRef.current = false
      }
    })
  }, [])

  // Subscribe to real-time Firestore conversations & encrypted vault, plus periodic/focus auto-sync
  useEffect(() => {
    if (!cloudUser) return
    const uid = cloudUser.uid
    knownSyncedIdsRef.current = loadSyncedChatIds(uid)
    initialCloudLoadDoneRef.current = false
    initialVaultLoadDoneRef.current = false
    setSyncStatus('syncing')
    setSyncError(null)

    const syncVaultBlob = async (blob: EncryptedVaultBlob | null, handleOverride?: UnlockedVaultHandle | null) => {
      setRemoteVaultMeta(blob)
      const handle = handleOverride ?? vaultHandleRef.current
      if (!handle) return
      if (!blob) {
        lastSyncedVaultFpRef.current = getVaultFingerprint(
          keyProfilesRef.current,
          searchConfigRef.current,
          helperGeminiKeyRef.current,
          chatVaultConfigRef.current,
        )
        return
      }
      if (blob.salt !== handle.salt) {
        // Passphrase rotated on another device — clear stale handle
        await clearDeviceVaultHandle(uid)
        setVaultHandle(null)
        lastSyncedVaultFpRef.current = null
        lastAppliedVaultCipherRef.current = null
        return
      }
      if (lastAppliedVaultCipherRef.current === blob.ciphertext) return
      try {
        const decrypted = await unlockEncryptedVaultWithHandle(blob, handle)
        applyCloudVaultContent(decrypted, blob.ciphertext)
      } catch {
        await clearDeviceVaultHandle(uid)
        setVaultHandle(null)
      }
    }

    const applyCloudChatsSnapshot = (
      cloudChats: Conversation[],
      removedIds: string[],
      fromCache: boolean,
    ) => {
      const cloudIds = new Set(cloudChats.map((c) => c.id))
      const deletedIds = new Set<string>(removedIds)

      // Authoritative server snapshot: any chat previously synced that is no longer
      // present on the server was deleted on another device — remove it locally!
      if (!fromCache) {
        initialCloudLoadDoneRef.current = true
        for (const knownId of knownSyncedIdsRef.current) {
          if (!cloudIds.has(knownId)) {
            deletedIds.add(knownId)
          }
        }
      }

      if (deletedIds.size > 0) {
        for (const delId of deletedIds) {
          lastPushedMapRef.current.delete(delId)
          knownSyncedIdsRef.current.delete(delId)
        }
        setActiveChatId((curr) => (curr && deletedIds.has(curr) ? null : curr))
      }

      for (const cc of cloudChats) {
        lastPushedMapRef.current.set(cc.id, cc.updatedAt)
        knownSyncedIdsRef.current.add(cc.id)
      }
      saveSyncedChatIds(uid, knownSyncedIdsRef.current)

      setConversations((localChats) => {
        const merged = new Map<string, Conversation>()
        for (const lc of localChats) {
          if (deletedIds.has(lc.id) || lc.temporary || lc.messages.length === 0) continue
          merged.set(lc.id, lc)
        }
        for (const cc of cloudChats) {
          if (cc.messages.length === 0) continue
          const existing = merged.get(cc.id)
          // Don't overwrite an actively streaming local chat
          if (existing?.messages.some((m) => m.isStreaming)) continue
          // If local already holds the decrypted copy at the same or newer timestamp, keep it!
          if (
            existing &&
            !isEncryptedConversation(existing) &&
            isEncryptedConversation(cc) &&
            existing.updatedAt >= cc.updatedAt
          ) {
            continue
          }
          if (!existing || cc.updatedAt > existing.updatedAt) {
            merged.set(cc.id, cc)
          }
        }
        return Array.from(merged.values()).sort((a, b) => {
          if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
          return b.updatedAt - a.updatedAt
        })
      })

      // Decrypt any newly pulled encrypted vaulted chats if Cloud Vault is unlocked
      const activeHandle = vaultHandleRef.current
      if (activeHandle) {
        const newEncrypted = cloudChats.filter((cc) => isEncryptedConversation(cc))
        if (newEncrypted.length > 0) {
          void Promise.all(
            newEncrypted.map(async (encConv) => {
              const plain = await decryptConversationFromStorage(encConv, activeHandle)
              return plain ? { encConv, plain } : null
            }),
          ).then((results) => {
            const updates = new Map<string, Conversation>()
            for (const r of results) {
              if (!r) continue
              const sig = `${r.plain.id}:${r.plain.updatedAt}:${r.plain.pinned ? 1 : 0}:${r.plain.messages.length}`
              encryptedVaultCacheRef.current.set(r.plain.id, { sig, encrypted: r.encConv })
              updates.set(r.plain.id, r.plain)
            }
            if (updates.size > 0) {
              setConversations((prev) =>
                prev.map((c) => {
                  const dec = updates.get(c.id)
                  return dec && isEncryptedConversation(c) ? dec : c
                }),
              )
            }
          })
        }
      }
    }

    // Initial vault load & cached CryptoKey restore
    Promise.all([fetchEncryptedVaultBlob(uid), loadDeviceVaultHandle(uid)])
      .then(async ([blob, cachedHandle]) => {
        if (cachedHandle) {
          setVaultHandle(cachedHandle)
          vaultHandleRef.current = cachedHandle
        }
        await syncVaultBlob(blob, cachedHandle)
      })
      .catch(() => {})
      .finally(() => {
        initialVaultLoadDoneRef.current = true
      })

    fetchCloudSettings(uid)
      .then((remoteSettings) => {
        if (remoteSettings) {
          setSettings((prev) => {
            const merged = { ...prev, ...remoteSettings }
            lastPushedSettingsJsonRef.current = JSON.stringify(merged)
            return merged
          })
        }
      })
      .catch(() => {})

    // Real-time chat sync
    const unsubChats = subscribeToCloudConversations(
      uid,
      ({ conversations: cloudChats, removedIds, fromCache }) => {
        applyCloudChatsSnapshot(cloudChats, removedIds, fromCache)
        setSyncStatus('synced')
        setSyncError(null)
      },
      (err) => {
        setSyncStatus('error')
        setSyncError(err.message)
      },
    )

    // Real-time encrypted API key vault sync (adds, deletes, pins, ordering, search keys)
    const unsubVault = subscribeToEncryptedVault(uid, (blob, fromCache) => {
      if (fromCache && !initialVaultLoadDoneRef.current) return
      void syncVaultBlob(blob)
    })

    // Periodic background pull/push every 60s + on tab focus / reconnect (for mobile wake-up)
    const runBackgroundSync = async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return
      try {
        // 1. Refresh authoritative cloud chats (prunes deletions missed while asleep)
        if (generatingChatIdsRef.current.size === 0) {
          const cloudChats = await fetchAllCloudConversations(uid)
          applyCloudChatsSnapshot(cloudChats, [], false)

          // Push any local non-streaming chats modified offline
          const pendingChats = conversationsRef.current.filter((conv) => {
            if (conv.messages.length === 0) return false
            if (conv.messages.some((m) => m.isStreaming)) return false
            const lastPushed = lastPushedMapRef.current.get(conv.id)
            return !lastPushed || conv.updatedAt > lastPushed
          })
          if (pendingChats.length > 0) {
            await Promise.all(
              pendingChats.map(async (conv) => {
                await pushConversationToCloud(uid, conv, vaultHandleRef.current)
                lastPushedMapRef.current.set(conv.id, conv.updatedAt)
                knownSyncedIdsRef.current.add(conv.id)
              }),
            )
            saveSyncedChatIds(uid, knownSyncedIdsRef.current)
          }
          setSyncStatus('synced')
          setSyncError(null)
        }

        // 2. Refresh encrypted API key vault (pulls remote edits/deletions/reordering)
        const handle = vaultHandleRef.current
        if (handle && initialVaultLoadDoneRef.current) {
          const latestBlob = await fetchEncryptedVaultBlob(uid)
          if (latestBlob && latestBlob.ciphertext !== lastAppliedVaultCipherRef.current) {
            await syncVaultBlob(latestBlob, handle)
          } else {
            const fp = getVaultFingerprint(
              keyProfilesRef.current,
              searchConfigRef.current,
              helperGeminiKeyRef.current,
              chatVaultConfigRef.current,
            )
            if (lastSyncedVaultFpRef.current !== fp) {
              setVaultSyncing(true)
              const uploaded = await saveEncryptedVaultWithHandle(
                uid,
                keyProfilesRef.current,
                handle,
                searchConfigRef.current,
                helperGeminiKeyRef.current,
                chatVaultConfigRef.current,
              )
              lastSyncedVaultFpRef.current = fp
              lastAppliedVaultCipherRef.current = uploaded.ciphertext
              setRemoteVaultMeta(uploaded)
              setVaultSyncing(false)
            }
          }
        }
      } catch {
        setVaultSyncing(false)
      }
    }

    const intervalId = window.setInterval(() => {
      void runBackgroundSync()
    }, 60_000)

    const onVisibilityOrOnline = () => {
      if (document.visibilityState === 'visible') {
        void runBackgroundSync()
      }
    }
    document.addEventListener('visibilitychange', onVisibilityOrOnline)
    window.addEventListener('online', onVisibilityOrOnline)

    return () => {
      unsubChats()
      unsubVault()
      window.clearInterval(intervalId)
      document.removeEventListener('visibilitychange', onVisibilityOrOnline)
      window.removeEventListener('online', onVisibilityOrOnline)
    }
  }, [cloudUser, applyCloudVaultContent])

  // Debounced auto-push of changed non-streaming conversations to Firestore
  useEffect(() => {
    if (!cloudUser) return
    // Wait for first authoritative server snapshot so offline devices never resurrect deleted chats
    if (!initialCloudLoadDoneRef.current) return
    const uid = cloudUser.uid
    const timer = window.setTimeout(() => {
      const pending = conversations.filter((conv) => {
        if (conv.messages.length === 0) return false
        if (conv.messages.some((m) => m.isStreaming) || generatingChatIdsRef.current.has(conv.id)) {
          return false
        }
        const lastPushed = lastPushedMapRef.current.get(conv.id)
        return !lastPushed || conv.updatedAt > lastPushed
      })
      if (pending.length === 0) return

      setSyncStatus('syncing')
      Promise.all(
        pending.map(async (conv) => {
          await pushConversationToCloud(uid, conv, vaultHandleRef.current)
          lastPushedMapRef.current.set(conv.id, conv.updatedAt)
          knownSyncedIdsRef.current.add(conv.id)
        }),
      )
        .then(() => {
          saveSyncedChatIds(uid, knownSyncedIdsRef.current)
          setSyncStatus('synced')
          setSyncError(null)
        })
        .catch((err) => {
          setSyncStatus('error')
          setSyncError(err instanceof Error ? err.message : 'Sync failed')
        })
    }, 900)

    return () => window.clearTimeout(timer)
  }, [conversations, cloudUser, generatingChatIds])

  // Auto-encrypt & push API key + search key + helper Gemini key + Private Vault PIN config to Firestore
  useEffect(() => {
    if (!cloudUser || !vaultHandle || !initialVaultLoadDoneRef.current) return
    const fp = getVaultFingerprint(keyProfiles, searchConfig, helperGeminiKey, chatVaultConfig)
    if (lastSyncedVaultFpRef.current === fp) return

    const uid = cloudUser.uid
    const timer = window.setTimeout(() => {
      setVaultSyncing(true)
      saveEncryptedVaultWithHandle(
        uid,
        keyProfiles,
        vaultHandle,
        searchConfig,
        helperGeminiKey,
        chatVaultConfig,
      )
        .then((blob) => {
          lastSyncedVaultFpRef.current = fp
          lastAppliedVaultCipherRef.current = blob.ciphertext
          setRemoteVaultMeta(blob)
        })
        .catch(() => {})
        .finally(() => setVaultSyncing(false))
    }, 800)

    return () => window.clearTimeout(timer)
  }, [keyProfiles, searchConfig, helperGeminiKey, chatVaultConfig, cloudUser, vaultHandle])

  // Debounced auto-push of settings (including selected theme) to Firestore
  useEffect(() => {
    if (!cloudUser || !initialCloudLoadDoneRef.current) return
    const serialized = JSON.stringify(settings)
    if (lastPushedSettingsJsonRef.current === null) {
      lastPushedSettingsJsonRef.current = serialized
      return
    }
    if (lastPushedSettingsJsonRef.current === serialized) return
    const uid = cloudUser.uid
    const timer = window.setTimeout(() => {
      pushSettingsToCloud(uid, settings, cloudUser.email, cloudUser.displayName)
        .then(() => {
          lastPushedSettingsJsonRef.current = serialized
        })
        .catch(() => {})
    }, 1000)
    return () => window.clearTimeout(timer)
  }, [settings, cloudUser])

  // Keep activeModel synced when activeKey changes initially
  useEffect(() => {
    if (activeKey && !activeModel) {
      setActiveModel(activeKey.defaultModel)
    }
  }, [activeKey, activeModel])

  const isActiveChatGenerating = Boolean(
    activeConversation && generatingChatIds.has(activeConversation.id),
  )

  const abortChatGeneration = useCallback((chatId: string) => {
    const ctrl = abortControllersRef.current.get(chatId)
    if (ctrl) {
      ctrl.abort()
      abortControllersRef.current.delete(chatId)
    }
    setGeneratingChatIds((prev) => {
      if (!prev.has(chatId)) return prev
      const next = new Set(prev)
      next.delete(chatId)
      return next
    })
  }, [])

  const scrollToBottomInstant = useCallback(() => {
    const el = scrollContainerRef.current
    if (!el) return
    el.scrollTop = el.scrollHeight
  }, [])

  // Snap instantly to the latest message whenever opening/switching chats
  // and keep pinned through initial image/markdown/font layout expansion.
  useEffect(() => {
    const chatId = activeConversation?.id ?? null
    if (!chatId || lastScrolledChatIdRef.current === chatId) return
    lastScrolledChatIdRef.current = chatId
    shouldAutoScrollRef.current = true
    pinUntilRef.current = Date.now() + 1800
    scrollToBottomInstant()
    const raf = window.requestAnimationFrame(scrollToBottomInstant)
    return () => window.cancelAnimationFrame(raf)
  }, [activeConversation?.id, scrollToBottomInstant])

  // Keep pinned to bottom when async content (persisted images, KaTeX, code blocks)
  // grows the message list height while the user is at the bottom.
  useEffect(() => {
    const listEl = messageListRef.current
    if (!listEl || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      if (shouldAutoScrollRef.current || Date.now() < pinUntilRef.current) {
        scrollToBottomInstant()
      }
    })
    observer.observe(listEl)
    return () => observer.disconnect()
  }, [activeConversation?.id, scrollToBottomInstant])

  // Auto-scroll chat canvas when new messages arrive or stream in the viewed chat
  // Never scroll the empty Welcome screen to the bottom on mobile!
  useEffect(() => {
    if (!activeConversation || activeConversation.messages.length === 0) {
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0
      }
      setShowScrollBottom(false)
      return
    }
    if (shouldAutoScrollRef.current || Date.now() < pinUntilRef.current) {
      scrollToBottomInstant()
    }
  }, [activeConversation?.id, activeConversation?.messages, isActiveChatGenerating, scrollToBottomInstant])

  const handleChatScroll = () => {
    const el = scrollContainerRef.current
    if (!el) return
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
    shouldAutoScrollRef.current = distanceFromBottom < 140
    setShowScrollBottom(distanceFromBottom > 260)
  }

  const handleUserScrollIntent = () => {
    // User is actively scrolling — release the initial chat-open pin immediately
    pinUntilRef.current = 0
  }

  const updateConversation = useCallback(
    (chatId: string, updater: (conv: Conversation) => Conversation) => {
      if (temporaryChatRef.current && temporaryChatRef.current.id === chatId) {
        setTemporaryChat((prev) => (prev && prev.id === chatId ? updater(prev) : prev))
        return
      }
      setConversations((prev) => {
        const next = prev
          .map((c) => (c.id === chatId ? updater(c) : c))
          .filter((c) => !c.temporary)
        return next.sort((a, b) => {
          if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
          return b.updatedAt - a.updatedAt
        })
      })
    },
    [],
  )

  const handleNewChat = useCallback(() => {
    // Only cancel an in-flight temporary chat (which is being discarded);
    // keep any saved background chats generating undisturbed!
    if (temporaryChatRef.current) {
      abortChatGeneration(temporaryChatRef.current.id)
    }
    // Exit temporary mode and discard any empty chats instead of adding a blank sidebar row
    setIsTemporaryMode(false)
    setTemporaryChat(null)
    setConversations((prev) => prev.filter((c) => !c.temporary && c.messages.length > 0))
    setActiveChatId(null)
    shouldAutoScrollRef.current = true
  }, [abortChatGeneration])

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        handleNewChat()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleNewChat])

  const handleToggleTemporaryChat = useCallback(() => {
    if (temporaryChatRef.current) {
      abortChatGeneration(temporaryChatRef.current.id)
    }
    if (isTemporaryMode) {
      setIsTemporaryMode(false)
      setTemporaryChat(null)
      setActiveChatId(null)
      showToast('Temporary chat ended & discarded')
    } else {
      setConversations((prev) => prev.filter((c) => !c.temporary && c.messages.length > 0))
      setActiveChatId(null)
      setTemporaryChat(null)
      setIsTemporaryMode(true)
      shouldAutoScrollRef.current = true
      showToast("Temporary chat ON — won't be saved or synced")
    }
  }, [isTemporaryMode, abortChatGeneration, showToast])

  const handleSelectChat = useCallback(
    (id: string) => {
      if (isTemporaryMode && temporaryChatRef.current) {
        abortChatGeneration(temporaryChatRef.current.id)
      }
      setIsTemporaryMode(false)
      setTemporaryChat(null)
      setConversations((prev) => prev.filter((c) => !c.temporary && c.messages.length > 0))
      setActiveChatId(id)
      const target = conversations.find((c) => c.id === id)
      if (target) {
        if (target.activeKeyProfileId) {
          if (enabledKeys.some((k) => k.id === target.activeKeyProfileId)) {
            setActiveKeyId(target.activeKeyProfileId)
          } else if (target.activeKeyProfileId.startsWith('gradio_auto:')) {
            // Legacy chat saved during old auto-switch: keep it on a Gradio profile instead of
            // silently falling back to another provider key like Inferway/Gemini.
            const fallbackGradio = enabledKeys.find((k) => k.providerId === 'gradio')
            if (fallbackGradio) {
              setActiveKeyId(fallbackGradio.id)
              setActiveModel(fallbackGradio.defaultModel)
              return
            }
          }
        }
        if (target.activeModel) {
          setActiveModel(target.activeModel)
        }
      }
      shouldAutoScrollRef.current = true
    },
    [conversations, enabledKeys, isTemporaryMode, abortChatGeneration],
  )

  const handleSelectKeyAndModel = useCallback(
    (keyId: string, model: string) => {
      const targetKey = keyProfiles.find((k) => k.id === keyId)
      if (!targetKey) return

      const switching =
        keyId !== activeKey?.id || model !== resolvedModel

      setActiveKeyId(keyId)
      setActiveModel(model)

      if (activeConversation) {
        updateConversation(activeConversation.id, (c) => ({
          ...c,
          activeKeyProfileId: keyId,
          activeModel: model,
        }))
        if (switching && activeConversation.messages.some((m) => m.role === 'assistant')) {
          const preset = getProviderPreset(targetKey.providerId)
          showToast(
            `Switched to ${targetKey.label} (${model}) — full context ready (${preset.shortName})`,
          )
        }
      }
    },
    [keyProfiles, activeKey, resolvedModel, activeConversation, updateConversation, showToast],
  )

  const handleSwitchGradioSpace = useCallback(
    (keyId: string, preset: GradioSpacePreset) => {
      const target = keyProfiles.find((k) => k.id === keyId)
      if (!target || target.providerId !== 'gradio') return
      setKeyProfiles((prev) =>
        prev.map((k) =>
          k.id === keyId
            ? {
                ...k,
                label: preset.label,
                baseUrl: preset.space,
                defaultModel: preset.endpoint,
                lastStatus: 'untested',
                lastError: undefined,
              }
            : k,
        ),
      )
      setActiveKeyId(keyId)
      setActiveModel(preset.endpoint)
      if (activeConversation) {
        updateConversation(activeConversation.id, (c) => ({
          ...c,
          activeKeyProfileId: keyId,
          activeModel: preset.endpoint,
        }))
      }
      const modeNames: Record<GradioSpaceCategory, string> = {
        chat: 'Chat',
        image: 'Image',
        video: 'Video',
        tts: 'TTS',
      }
      showToast(`Switched to ${preset.label} (${modeNames[preset.category]})`)
    },
    [keyProfiles, activeConversation, updateConversation, showToast],
  )

  const handleSwitchGradioCategory = useCallback(
    (category: GradioSpaceCategory) => {
      if (!activeKey || activeKey.providerId !== 'gradio') return
      const currentCategory = detectGradioSpaceCategory(activeKey.baseUrl, resolvedModel)
      if (currentCategory === category) return

      // Prefer another saved enabled Gradio profile in that category if one exists
      const savedInCategory = enabledKeys.find(
        (k) =>
          k.providerId === 'gradio' &&
          k.id !== activeKey.id &&
          detectGradioSpaceCategory(k.baseUrl, k.defaultModel) === category,
      )
      if (savedInCategory) {
        handleSelectKeyAndModel(savedInCategory.id, savedInCategory.defaultModel)
        return
      }

      // Otherwise switch the active Gradio profile to the top curated Space for this mode
      const preset = getGradioFallbackPresets(category, [])[0]
      if (preset) {
        handleSwitchGradioSpace(activeKey.id, preset)
      }
    },
    [activeKey, resolvedModel, enabledKeys, handleSelectKeyAndModel, handleSwitchGradioSpace],
  )

  const handleSaveKey = useCallback(
    (profile: ApiKeyProfile) => {
      setKeyProfiles((prev) => {
        const exists = prev.some((k) => k.id === profile.id)
        if (exists) return prev.map((k) => (k.id === profile.id ? profile : k))
        return [...prev, profile]
      })
      if (!activeKeyId || keyProfiles.length === 0) {
        setActiveKeyId(profile.id)
        setActiveModel(profile.defaultModel)
      }
    },
    [activeKeyId, keyProfiles.length],
  )

  const handleDeleteKey = useCallback(
    (id: string) => {
      setKeyProfiles((prev) => prev.filter((k) => k.id !== id))
      if (activeKeyId === id) {
        const remaining = keyProfiles.filter((k) => k.id !== id && k.enabled)
        setActiveKeyId(remaining[0]?.id ?? null)
        setActiveModel(remaining[0]?.defaultModel ?? '')
      }
    },
    [activeKeyId, keyProfiles],
  )

  const handleToggleKey = useCallback((id: string) => {
    setKeyProfiles((prev) => prev.map((k) => (k.id === id ? { ...k, enabled: !k.enabled } : k)))
  }, [])

  const handleTogglePinKey = useCallback((id: string) => {
    setKeyProfiles((prev) => prev.map((k) => (k.id === id ? { ...k, pinned: !k.pinned } : k)))
  }, [])

  const handleMoveKey = useCallback((id: string, direction: 'up' | 'down') => {
    setKeyProfiles((prev) => {
      // Keep pinned keys grouped at the top and reorder within the same group
      const pinned = prev.filter((k) => k.pinned)
      const unpinned = prev.filter((k) => !k.pinned)
      const moveInList = (list: ApiKeyProfile[]): ApiKeyProfile[] => {
        const idx = list.findIndex((k) => k.id === id)
        if (idx === -1) return list
        const swapIdx = direction === 'up' ? idx - 1 : idx + 1
        if (swapIdx < 0 || swapIdx >= list.length) return list
        const next = [...list]
        const [item] = next.splice(idx, 1)
        next.splice(swapIdx, 0, item)
        return next
      }
      return [...moveInList(pinned), ...moveInList(unpinned)]
    })
  }, [])

  const handleSyncModels = useCallback(
    async (keyId: string) => {
      const target = keyProfiles.find((k) => k.id === keyId)
      if (!target) return
      try {
        const models = await fetchProviderModels(target, settings.preferLocalProxy)
        setKeyProfiles((prev) =>
          prev.map((k) =>
            k.id === keyId
              ? {
                  ...k,
                  customModels: models.slice(0, 60),
                  lastStatus: 'ok',
                  lastError: undefined,
                }
              : k,
          ),
        )
        showToast(`Synced ${models.length} live model(s) from ${target.label}`)
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to sync models'
        showToast(message)
      }
    },
    [keyProfiles, settings.preferLocalProxy, showToast],
  )

  const getNextFallbackKey = useCallback(
    (excludeIds: string[]): ApiKeyProfile | null => {
      const candidates = enabledKeys.filter((k) => !excludeIds.includes(k.id))
      if (candidates.length === 0) return null
      const healthy = candidates.find((k) => k.lastStatus !== 'rate_limited' && k.lastStatus !== 'error')
      return healthy ?? candidates[0]
    },
    [enabledKeys],
  )

  /**
   * Core generation runner: computes exact context handoff metadata when switching
   * providers/keys/models, streams response into assistant bubble, and optionally
   * auto-falls back to the next enabled key if HTTP 429 rate limit occurs.
   */
  const runGeneration = useCallback(
    async (
      convSnapshot: Conversation,
      targetKey: ApiKeyProfile,
      targetModel: string,
      assistantMsgId: string,
      triedKeyIds: string[] = [],
    ) => {
      const payload = prepareContextPayload(convSnapshot, targetKey, targetModel, settings)

      // Determine whether this turn represents a switch from the last assistant turn
      const priorAssistants = convSnapshot.messages.filter(
        (m) => m.role === 'assistant' && !m.error && m.id !== assistantMsgId,
      )
      const lastAssistant = priorAssistants[priorAssistants.length - 1]
      const isModelSwitch =
        Boolean(lastAssistant) &&
        (lastAssistant.keyProfileId !== targetKey.id ||
          lastAssistant.providerId !== targetKey.providerId ||
          lastAssistant.model !== targetModel)

      const switchMeta: SwitchContextMeta | undefined = isModelSwitch
        ? {
            fromKeyLabel: lastAssistant.keyLabel,
            fromProviderId: lastAssistant.providerId,
            fromModel: lastAssistant.model,
            toKeyLabel: targetKey.label,
            toProviderId: targetKey.providerId,
            toModel: targetModel,
            transferredMessages: payload.includedCount,
            estimatedTokens: payload.estimatedTokens,
            mode: payload.mode,
            timestamp: Date.now(),
          }
        : undefined

      const placeholder: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: '',
        reasoning: '',
        timestamp: Date.now(),
        providerId: targetKey.providerId,
        keyProfileId: targetKey.id,
        keyLabel: targetKey.label,
        model: targetModel,
        switchMeta,
        isStreaming: true,
        error: undefined,
        isRateLimit: false,
      }

      updateConversation(convSnapshot.id, (c) => {
        const exists = c.messages.some((m) => m.id === assistantMsgId)
        const shouldPersistKeyRef = !targetKey.id.startsWith('gradio_auto:')
        return {
          ...c,
          updatedAt: Date.now(),
          ...(shouldPersistKeyRef
            ? { activeKeyProfileId: targetKey.id, activeModel: targetModel }
            : {}),
          messages: exists
            ? c.messages.map((m) => (m.id === assistantMsgId ? placeholder : m))
            : [...c.messages, placeholder],
        }
      })

      const controller = new AbortController()
      abortControllersRef.current.set(convSnapshot.id, controller)
      setGeneratingChatIds((prev) => {
        const next = new Set(prev)
        next.add(convSnapshot.id)
        return next
      })
      shouldAutoScrollRef.current = true

      // Optionally enrich the prompt with live Tavily / Exa search results (works with every model!)
      let finalPayload = payload
      let useNativeSearch = webSearchEnabled
      let externalSources: WebSearchSource[] | undefined
      let externalQueries: string[] | undefined

      const latestUserMsg = [...convSnapshot.messages]
        .reverse()
        .find((m) => m.role === 'user' && m.content.trim())

      // Smart Model Routing via Gemini Decision 2 (same non-uncensored key only;
      // strictly bypassed on HF Gradio Spaces, Inferway, image models, and uncensored chats/keys!)
      let effectiveModel = targetModel
      const isImageGen = isOpenAIImageModel(targetKey.providerId, targetModel)
      const helperGeminiKeyProfile = resolveHelperGeminiProfile()
      const decisionAllowed =
        !isImageGen &&
        Boolean(helperGeminiKeyProfile) &&
        canUseDecisionModel(
          settings,
          convSnapshot,
          targetKey,
          targetModel,
          Boolean(helperGeminiKeyProfile),
        )

      // Smart Auto Web Search & Smart Model Routing via Gemini Decision 2
      let shouldRunExternalSearch =
        !isImageGen &&
        webSearchEnabled &&
        searchConfig.provider !== 'native' &&
        hasExternalSearchKey(searchConfig) &&
        Boolean(latestUserMsg)
      let effectiveSearchConfig = searchConfig

      const shouldAutoRoute =
        decisionAllowed &&
        (settings.decisionAutoRouteModel ?? true) &&
        triedKeyIds.length === 0 &&
        Boolean(helperGeminiKeyProfile) &&
        Boolean(latestUserMsg)

      const shouldAutoSearch =
        !shouldRunExternalSearch &&
        decisionAllowed &&
        settings.decisionAutoSearch &&
        !webSearchEnabled &&
        Boolean(helperGeminiKeyProfile) &&
        Boolean(latestUserMsg) &&
        searchConfig.provider !== 'native' &&
        hasExternalSearchKey(searchConfig)

      if (shouldAutoRoute || shouldAutoSearch) {
        const [routingDecision, autoDecision] = await Promise.all([
          shouldAutoRoute && helperGeminiKeyProfile && latestUserMsg
            ? evaluateModelRoutingDecision(
                helperGeminiKeyProfile,
                targetKey,
                targetModel,
                latestUserMsg.content,
                Boolean(latestUserMsg.attachments?.length),
                settings.preferLocalProxy,
                controller.signal,
              )
            : Promise.resolve(null),
          shouldAutoSearch && helperGeminiKeyProfile && latestUserMsg
            ? evaluateAutoSearchDecision(
                helperGeminiKeyProfile,
                latestUserMsg.content,
                settings.preferLocalProxy,
                controller.signal,
              )
            : Promise.resolve(null),
        ])

        if (routingDecision?.model && routingDecision.model !== effectiveModel) {
          effectiveModel = routingDecision.model
          showToast(`Routed → ${routingDecision.model} (${routingDecision.reason})`)
          updateConversation(convSnapshot.id, (c) => ({
            ...c,
            messages: c.messages.map((m) =>
              m.id === assistantMsgId ? { ...m, model: effectiveModel } : m,
            ),
          }))
        }

        if (autoDecision?.needsSearch) {
          shouldRunExternalSearch = true
          effectiveSearchConfig = {
            ...searchConfig,
            mode: autoDecision.mode,
            timeRange: autoDecision.timeRange,
          }
        }
      }

      if (shouldRunExternalSearch && latestUserMsg) {
        useNativeSearch = false
        try {
          let searchResult = await runExternalWebSearch(
            latestUserMsg.content,
            effectiveSearchConfig,
            settings.preferLocalProxy,
            controller.signal,
          )
          // Rerank & drop irrelevant/stale snippets via Decision 2 (when allowed)
          if (decisionAllowed && settings.decisionRerankSearch && helperGeminiKeyProfile) {
            searchResult = await rerankSearchResultsWithDecision(
              helperGeminiKeyProfile,
              latestUserMsg.content,
              searchResult,
              settings.preferLocalProxy,
              controller.signal,
            )
          }
          const searchBlock = formatSearchContextForPrompt(searchResult)
          finalPayload = {
            ...payload,
            systemInstruction: [payload.systemInstruction, searchBlock]
              .filter(Boolean)
              .join('\n\n'),
          }
          externalSources = searchResult.sources
          const metaParts = [
            searchResult.provider === 'tavily' ? 'Tavily' : 'Exa',
            searchResult.topic === 'news' ? 'news' : null,
            searchResult.timeRange ? `past ${searchResult.timeRange}` : null,
          ].filter(Boolean)
          externalQueries = [
            `${metaParts.join(' · ')}: ${searchResult.effectiveQuery.slice(0, 80)}`,
          ]
          updateConversation(convSnapshot.id, (c) => ({
            ...c,
            messages: c.messages.map((m) =>
              m.id === assistantMsgId
                ? { ...m, sources: externalSources, searchQueries: externalQueries }
                : m,
            ),
          }))
        } catch (searchErr) {
          if (searchErr instanceof DOMException && searchErr.name === 'AbortError') {
            updateConversation(convSnapshot.id, (c) => ({
              ...c,
              messages: c.messages.map((m) =>
                m.id === assistantMsgId ? { ...m, isStreaming: false } : m,
              ),
            }))
            if (abortControllersRef.current.get(convSnapshot.id) === controller) {
              abortControllersRef.current.delete(convSnapshot.id)
              setGeneratingChatIds((prev) => {
                if (!prev.has(convSnapshot.id)) return prev
                const next = new Set(prev)
                next.delete(convSnapshot.id)
                return next
              })
            }
            return
          }
          showToast(
            searchErr instanceof Error
              ? `${searchErr.message} — answering without web search`
              : 'Web search failed — answering without web search',
          )
        }
      }

      try {
        const result = await sendChatCompletion({
          profile: targetKey,
          model: effectiveModel,
          payload: finalPayload,
          temperature: settings.temperature,
          streaming: settings.streaming,
          webSearch: useNativeSearch,
          preferLocalProxy: settings.preferLocalProxy,
          signal: controller.signal,
          callbacks: {
            onChunk: (fullText, fullReasoning, grounding, media) => {
              updateConversation(convSnapshot.id, (c) => ({
                ...c,
                messages: c.messages.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        content: fullText,
                        reasoning: fullReasoning,
                        sources: externalSources ?? grounding?.sources,
                        searchQueries: externalQueries ?? grounding?.searchQueries,
                        media,
                        isStreaming: true,
                      }
                    : m,
                ),
              }))
            },
          },
        })

        // Keep temporary chat media strictly in memory (never write to IndexedDB or Firestore)
        const finalMedia =
          result.media && result.media.length > 0
            ? convSnapshot.temporary
              ? result.media
              : await persistGeneratedMediaList(
                  convSnapshot.id,
                  result.media,
                  cloudUser?.uid ?? null,
                  (errMsg) => showToast(errMsg),
                  convSnapshot.vaulted ? vaultHandleRef.current : null,
                )
            : undefined

        const isTurnUncensored =
          Boolean(convSnapshot.uncensored) ||
          isUncensoredProfileOrModel(targetKey, targetModel)

        updateConversation(convSnapshot.id, (c) => ({
          ...c,
          updatedAt: Date.now(),
          messages: c.messages.map((m) =>
            m.id === assistantMsgId
              ? {
                  ...m,
                  content:
                    result.content || (finalMedia && finalMedia.length > 0 ? '' : '(Empty response)'),
                  reasoning: result.reasoning,
                  sources: externalSources ?? result.grounding?.sources,
                  searchQueries: externalQueries ?? result.grounding?.searchQueries,
                  media: finalMedia,
                  uncensored: isTurnUncensored || undefined,
                  isStreaming: false,
                }
              : m,
          ),
        }))

        setKeyProfiles((prev) =>
          prev.map((k) =>
            k.id === targetKey.id
              ? { ...k, lastStatus: 'ok', lastError: undefined, lastUsedAt: Date.now() }
              : k,
          ),
        )

        // Generate a concise smart title using dedicated helper Gemini key first,
        // falling back to any available Gemini key from the API key list.
        // Skip auto-naming for temporary chats (not persisted).
        const userTurns = convSnapshot.messages.filter((m) => m.role === 'user')
        if (!convSnapshot.temporary && userTurns.length === 1 && userTurns[0].content.trim()) {
          const geminiKey = resolveHelperGeminiProfile(targetKey)

          if (geminiKey) {
            const fallbackTitle = convSnapshot.title
            const convId = convSnapshot.id
            const firstPrompt = userTurns[0].content
            void generateChatTitleWithGemma(
              geminiKey,
              firstPrompt,
              result.content || '',
              settings.preferLocalProxy,
            ).then((smartTitle) => {
              if (!smartTitle) return
              updateConversation(convId, (c) => {
                // Respect manual rename if the user already edited the title
                if (c.title !== fallbackTitle && c.title !== 'New chat') return c
                return { ...c, title: smartTitle, updatedAt: Date.now() }
              })
            })
          }
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          updateConversation(convSnapshot.id, (c) => ({
            ...c,
            messages: c.messages.map((m) =>
              m.id === assistantMsgId ? { ...m, isStreaming: false } : m,
            ),
          }))
          return
        }

        const isRateLimit = err instanceof ProviderApiError ? err.isRateLimit : false
        const status = err instanceof ProviderApiError ? err.status : undefined
        const errorMsg = err instanceof Error ? err.message : 'Request failed'

        setKeyProfiles((prev) =>
          prev.map((k) =>
            k.id === targetKey.id
              ? {
                  ...k,
                  lastStatus: isRateLimit ? 'rate_limited' : 'error',
                  lastError: errorMsg,
                }
              : k,
          ),
        )

        // Never auto-switch when using HF Gradio Spaces — stay strictly on the user's selected
        // Space and key until they manually change it.
        const nextTried = [...triedKeyIds, targetKey.id]

        // Auto-fallback to next enabled key if rate-limited!
        // Never fall back from an HF Gradio Space or an image generation model to another API key.
        if (
          isRateLimit &&
          targetKey.providerId !== 'gradio' &&
          !isImageGen &&
          settings.autoFallbackOnRateLimit
        ) {
          const fallback = getNextFallbackKey(nextTried)
          if (fallback) {
            showToast(
              `${targetKey.label} hit rate limit — handing context to ${fallback.label}`,
            )
            if (convSnapshot.id === activeChatIdRef.current) {
              setActiveKeyId(fallback.id)
              setActiveModel(fallback.defaultModel)
            }
            await runGeneration(
              convSnapshot,
              fallback,
              fallback.defaultModel,
              assistantMsgId,
              nextTried,
            )
            return
          }
        }

        updateConversation(convSnapshot.id, (c) => ({
          ...c,
          messages: c.messages.map((m) =>
            m.id === assistantMsgId
              ? {
                  ...m,
                  isStreaming: false,
                  error: errorMsg,
                  errorStatus: status,
                  isRateLimit,
                }
              : m,
          ),
        }))
      } finally {
        if (abortControllersRef.current.get(convSnapshot.id) === controller) {
          abortControllersRef.current.delete(convSnapshot.id)
          setGeneratingChatIds((prev) => {
            if (!prev.has(convSnapshot.id)) return prev
            const next = new Set(prev)
            next.delete(convSnapshot.id)
            return next
          })
        }
      }
    },
    [settings, searchConfig, webSearchEnabled, keyProfiles, enabledKeys, cloudUser, updateConversation, getNextFallbackKey, resolveHelperGeminiProfile, showToast],
  )

  const handleSend = useCallback(
    async (content: string, attachments: Attachment[]) => {
      if (!activeKey) {
        setKeyVaultOpen(true)
        return
      }
      const now = Date.now()
      const isUserTurnUncensored =
        Boolean(activeConversation?.uncensored) ||
        isUncensoredProfileOrModel(activeKey, resolvedModel)
      const userMsg: ChatMessage = {
        id: generateId('msg'),
        role: 'user',
        content,
        attachments: attachments.length > 0 ? attachments : undefined,
        timestamp: now,
        uncensored: isUserTurnUncensored || undefined,
      }

      let targetConv: Conversation
      if (isTemporaryMode) {
        const base = temporaryChat ?? createTemporaryConversation(activeKey, resolvedModel)
        // Automatically clear previous error cards when the user enters a new prompt
        const cleanedMessages = base.messages.filter((m) => !(m.role === 'assistant' && Boolean(m.error)))
        targetConv = {
          ...base,
          title: 'Temporary chat',
          temporary: true,
          messages: [...cleanedMessages, userMsg],
          updatedAt: now,
          activeKeyProfileId: activeKey.id,
          activeModel: resolvedModel,
        }
        temporaryChatRef.current = targetConv
        setTemporaryChat(targetConv)
      } else if (activeConversation) {
        // Automatically clear previous error cards when the user enters a new prompt
        const cleanedMessages = activeConversation.messages.filter(
          (m) => !(m.role === 'assistant' && Boolean(m.error)),
        )
        targetConv = {
          ...activeConversation,
          title:
            cleanedMessages.length === 0
              ? deriveChatTitle(content || attachments[0]?.name || 'New chat')
              : activeConversation.title,
          messages: [...cleanedMessages, userMsg],
          updatedAt: now,
          activeKeyProfileId: activeKey.id,
          activeModel: resolvedModel,
        }
        setConversations((prev) => [
          targetConv,
          ...prev.filter((c) => c.id !== targetConv.id && c.messages.length > 0),
        ])
      } else {
        targetConv = {
          id: generateId('chat'),
          title: deriveChatTitle(content || attachments[0]?.name || 'New chat'),
          messages: [userMsg],
          systemPrompt: '',
          pinned: false,
          createdAt: now,
          updatedAt: now,
          activeKeyProfileId: activeKey.id,
          activeModel: resolvedModel,
        }
        setConversations((prev) => [
          targetConv,
          ...prev.filter((c) => !c.temporary && c.messages.length > 0),
        ])
        setActiveChatId(targetConv.id)
      }

      const assistantMsgId = generateId('msg')
      const genPromise = runGeneration(targetConv, activeKey, resolvedModel, assistantMsgId)

      // Persist user-attached images to IndexedDB + Firestore for non-temporary chats
      // while keeping full data URLs in memory for the active request.
      if (!targetConv.temporary && attachments.some((a) => a.kind === 'image' && a.data)) {
        const chatId = targetConv.id
        const msgId = userMsg.id
        const persistPromise = persistAttachmentList(
          chatId,
          attachments,
          cloudUser?.uid ?? null,
          (errMsg) => showToast(errMsg),
          targetConv.vaulted ? vaultHandleRef.current : null,
        ).then((persisted) => {
          updateConversation(chatId, (c) => ({
            ...c,
            updatedAt: Date.now(),
            messages: c.messages.map((m) =>
              m.id === msgId ? { ...m, attachments: persisted } : m,
            ),
          }))
        })
        await Promise.all([genPromise, persistPromise])
      } else {
        await genPromise
      }
    },
    [activeKey, activeConversation, isTemporaryMode, temporaryChat, resolvedModel, cloudUser, runGeneration, updateConversation, showToast],
  )

  const handleStop = useCallback(() => {
    if (!activeConversation) return
    abortChatGeneration(activeConversation.id)
  }, [activeConversation, abortChatGeneration])

  const handleEditUserMessage = useCallback(
    async (messageId: string, newContent: string) => {
      if (!activeConversation || !activeKey || generatingChatIds.has(activeConversation.id)) return
      const idx = activeConversation.messages.findIndex((m) => m.id === messageId)
      if (idx === -1) return

      const truncated = activeConversation.messages.slice(0, idx + 1).map((m) =>
        m.id === messageId ? { ...m, content: newContent, timestamp: Date.now() } : m,
      )
      const updatedConv: Conversation = {
        ...activeConversation,
        messages: truncated,
        updatedAt: Date.now(),
      }
      if (updatedConv.temporary) {
        temporaryChatRef.current = updatedConv
        setTemporaryChat(updatedConv)
      } else {
        setConversations((prev) => [updatedConv, ...prev.filter((c) => c.id !== updatedConv.id)])
      }
      await runGeneration(updatedConv, activeKey, resolvedModel, generateId('msg'))
    },
    [activeConversation, activeKey, generatingChatIds, resolvedModel, runGeneration],
  )

  const handleRegenerate = useCallback(
    async (assistantMsgId: string, overrideKey?: ApiKeyProfile) => {
      if (!activeConversation || generatingChatIds.has(activeConversation.id)) return
      const keyToUse = overrideKey ?? activeKey
      if (!keyToUse) return
      const modelToUse = overrideKey ? overrideKey.defaultModel : resolvedModel

      const idx = activeConversation.messages.findIndex((m) => m.id === assistantMsgId)
      if (idx === -1) return

      // Keep everything strictly before this assistant turn
      const historyBefore = activeConversation.messages.slice(0, idx)
      const convSnapshot: Conversation = {
        ...activeConversation,
        messages: historyBefore,
        updatedAt: Date.now(),
      }

      if (overrideKey) {
        setActiveKeyId(overrideKey.id)
        setActiveModel(modelToUse)
        showToast(`Switched to ${overrideKey.label} (${modelToUse}) with full context`)
      }

      await runGeneration(convSnapshot, keyToUse, modelToUse, assistantMsgId)
    },
    [activeConversation, generatingChatIds, activeKey, resolvedModel, runGeneration, showToast],
  )

  const handleRetryWithNextKey = useCallback(
    async (assistantMsgId: string) => {
      if (!activeConversation) return
      const msg = activeConversation.messages.find((m) => m.id === assistantMsgId)
      const excludeId = msg?.keyProfileId ?? activeKey?.id
      const nextKey = getNextFallbackKey(excludeId ? [excludeId] : [])
      if (!nextKey) {
        setKeyVaultOpen(true)
        return
      }
      await handleRegenerate(assistantMsgId, nextKey)
    },
    [activeConversation, activeKey, getNextFallbackKey, handleRegenerate],
  )

  const handleDeleteMessage = useCallback(
    (messageId: string) => {
      if (!activeConversation) return
      const remaining = activeConversation.messages.filter((m) => m.id !== messageId)
      if (remaining.length === 0) {
        if (activeConversation.temporary) {
          temporaryChatRef.current = null
          setTemporaryChat(null)
        } else {
          const id = activeConversation.id
          setConversations((prev) => prev.filter((c) => c.id !== id))
          lastPushedMapRef.current.delete(id)
          knownSyncedIdsRef.current.delete(id)
          if (cloudUser) {
            saveSyncedChatIds(cloudUser.uid, knownSyncedIdsRef.current)
            deleteConversationFromCloud(cloudUser.uid, id).catch(() => {})
            deleteChatMediaFromCloud(cloudUser.uid, id).catch(() => {})
          }
          void deleteChatMediaLocally(id)
          setActiveChatId(null)
        }
        return
      }
      updateConversation(activeConversation.id, (c) => ({
        ...c,
        messages: remaining,
      }))
    },
    [activeConversation, cloudUser, updateConversation],
  )

  const handleDeleteChat = useCallback(
    (id: string) => {
      abortChatGeneration(id)
      setConversations((prev) => prev.filter((c) => c.id !== id))
      lastPushedMapRef.current.delete(id)
      knownSyncedIdsRef.current.delete(id)
      if (cloudUser) {
        saveSyncedChatIds(cloudUser.uid, knownSyncedIdsRef.current)
        deleteConversationFromCloud(cloudUser.uid, id).catch(() => {})
        deleteChatMediaFromCloud(cloudUser.uid, id).catch(() => {})
      }
      void deleteChatMediaLocally(id)
      if (activeChatId === id) {
        setActiveChatId(null)
      }
    },
    [activeChatId, cloudUser, abortChatGeneration],
  )

  const handleSignInGoogle = useCallback(async () => {
    const auth = getFirebaseAuth()
    if (!auth) throw new Error('Firebase is not configured yet.')
    await signInWithPopup(auth, createGoogleProvider())
    showToast('Signed in — syncing your Ultrax chats')
  }, [showToast])

  const formatAuthError = (err: unknown): string => {
    const code =
      err && typeof err === 'object' && 'code' in err ? String((err as { code: unknown }).code) : ''
    if (code === 'auth/operation-not-allowed') {
      return 'Enable Email link (passwordless sign-in) in Firebase Console → Authentication → Sign-in method → Email/Password first.'
    }
    if (code === 'auth/unauthorized-continue-uri' || code === 'auth/invalid-continue-uri') {
      return 'Add this domain under Firebase Console → Authentication → Settings → Authorized domains.'
    }
    if (code === 'auth/invalid-action-code' || code === 'auth/expired-action-code') {
      return 'This magic link has expired or was already used. Request a fresh link.'
    }
    if (code === 'auth/too-many-requests') {
      return 'Too many attempts. Please wait a moment and try again.'
    }
    if (code === 'auth/invalid-email') {
      return 'Please enter a valid email address.'
    }
    return err instanceof Error ? err.message : 'Authentication failed.'
  }

  const handleSendMagicLink = useCallback(async (email: string) => {
    const auth = getFirebaseAuth()
    if (!auth) throw new Error('Firebase is not configured yet.')
    const trimmed = email.trim()
    if (!trimmed) throw new Error('Enter your email address.')
    try {
      await sendSignInLinkToEmail(auth, trimmed, {
        url: window.location.origin,
        handleCodeInApp: true,
      })
      try {
        localStorage.setItem('ultrax_email_link_pending_v1', trimmed)
      } catch {
        // ignore storage failure
      }
    } catch (err) {
      throw new Error(formatAuthError(err))
    }
  }, [])

  const handleCompleteMagicLink = useCallback(
    async (email: string) => {
      const auth = getFirebaseAuth()
      if (!auth) throw new Error('Firebase is not configured yet.')
      const linkUrl = pendingMagicLinkUrl ?? window.location.href
      const trimmed = email.trim()
      if (!trimmed) throw new Error('Enter the email address you requested the link for.')
      try {
        await signInWithEmailLink(auth, trimmed, linkUrl)
        try {
          localStorage.removeItem('ultrax_email_link_pending_v1')
        } catch {
          // ignore
        }
        setPendingMagicLinkUrl(null)
        window.history.replaceState({}, document.title, window.location.pathname)
        showToast('Signed in via magic link — syncing your Ultrax chats')
      } catch (err) {
        throw new Error(formatAuthError(err))
      }
    },
    [pendingMagicLinkUrl, showToast],
  )

  const maskVaultedConversationsInMemory = useCallback(() => {
    setActiveMediaVaultHandle(null)
    migratedMediaChatIdsRef.current.clear()
    setConversations((prev) =>
      prev.map((c) => {
        if (!c.vaulted || isEncryptedConversation(c)) return c
        const cached = encryptedVaultCacheRef.current.get(c.id)
        return cached ? cached.encrypted : c
      }),
    )
    setActiveChatId((curr) => {
      if (!curr) return null
      const match = conversationsRef.current.find((c) => c.id === curr)
      return match?.vaulted ? null : curr
    })
  }, [])

  const handleSignOutCloud = useCallback(async () => {
    const auth = getFirebaseAuth()
    if (!auth) return
    if (cloudUser) {
      await clearDeviceVaultHandle(cloudUser.uid)
    }
    maskVaultedConversationsInMemory()
    setVaultHandle(null)
    vaultHandleRef.current = null
    lastSyncedVaultFpRef.current = null
    await signOut(auth)
    showToast('Signed out & vault locked')
  }, [cloudUser, maskVaultedConversationsInMemory, showToast])

  const handlePushAllChats = useCallback(async () => {
    if (!cloudUser) return
    const uid = cloudUser.uid
    setSyncStatus('syncing')
    const list = conversationsRef.current.filter(
      (c) => c.messages.length > 0 && !c.messages.some((m) => m.isStreaming),
    )
    await Promise.all(
      list.map(async (conv) => {
        await pushConversationToCloud(uid, conv, vaultHandleRef.current)
        lastPushedMapRef.current.set(conv.id, conv.updatedAt)
        knownSyncedIdsRef.current.add(conv.id)
      }),
    )
    saveSyncedChatIds(uid, knownSyncedIdsRef.current)
    await pushSettingsToCloud(uid, settings, cloudUser.email, cloudUser.displayName)
    setSyncStatus('synced')
  }, [cloudUser, settings])

  const handleReplaceLocalWithCloud = useCallback(async () => {
    if (!cloudUser) return
    const uid = cloudUser.uid
    setSyncStatus('syncing')
    const cloudChats = await fetchAllCloudConversations(uid)
    lastPushedMapRef.current.clear()
    knownSyncedIdsRef.current.clear()
    const handle = vaultHandleRef.current
    const resolvedChats = await Promise.all(
      cloudChats.map(async (cc) => {
        lastPushedMapRef.current.set(cc.id, cc.updatedAt)
        knownSyncedIdsRef.current.add(cc.id)
        if (handle && isEncryptedConversation(cc)) {
          const dec = await decryptConversationFromStorage(cc, handle)
          if (dec) {
            const sig = `${dec.id}:${dec.updatedAt}:${dec.pinned ? 1 : 0}:${dec.messages.length}`
            encryptedVaultCacheRef.current.set(dec.id, { sig, encrypted: cc })
            return dec
          }
        }
        return cc
      }),
    )
    saveSyncedChatIds(uid, knownSyncedIdsRef.current)
    initialCloudLoadDoneRef.current = true
    setConversations(resolvedChats)
    setActiveChatId((curr) =>
      curr && resolvedChats.some((c) => c.id === curr && !c.vaulted) ? curr : null,
    )
    setSyncStatus('synced')
    showToast(`Matched cloud (${resolvedChats.length} chat(s))`)
  }, [cloudUser, showToast])

  const handleEncryptAndUploadVault = useCallback(
    async (passphrase: string, rememberOnDevice: boolean) => {
      if (!cloudUser) throw new Error('Sign in first.')
      const { blob, handle } = await saveEncryptedVaultToCloud(
        cloudUser.uid,
        keyProfiles,
        passphrase,
        searchConfig,
        helperGeminiKey,
        chatVaultConfig,
      )
      setRemoteVaultMeta(blob)
      setVaultHandle(handle)
      vaultHandleRef.current = handle
      lastSyncedVaultFpRef.current = getVaultFingerprint(
        keyProfiles,
        searchConfig,
        helperGeminiKey,
        chatVaultConfig,
      )
      lastAppliedVaultCipherRef.current = blob.ciphertext
      initialVaultLoadDoneRef.current = true
      if (rememberOnDevice) {
        await saveDeviceVaultHandle(cloudUser.uid, handle)
      } else {
        await clearDeviceVaultHandle(cloudUser.uid)
      }
      showToast('API & search keys encrypted — future changes auto-sync!')
    },
    [cloudUser, keyProfiles, searchConfig, helperGeminiKey, chatVaultConfig, showToast],
  )

  const handleDecryptAndLoadVault = useCallback(
    async (passphrase: string, rememberOnDevice: boolean) => {
      if (!cloudUser) throw new Error('Sign in first.')
      const blob = remoteVaultMeta ?? (await fetchEncryptedVaultBlob(cloudUser.uid))
      if (!blob) throw new Error('No cloud vault found.')
      const { content, handle } = await unlockEncryptedVault(blob, passphrase)
      setVaultHandle(handle)
      vaultHandleRef.current = handle
      if (rememberOnDevice) {
        await saveDeviceVaultHandle(cloudUser.uid, handle)
      } else {
        await clearDeviceVaultHandle(cloudUser.uid)
      }
      const synced = applyCloudVaultContent(content, blob.ciphertext)
      initialVaultLoadDoneRef.current = true
      showToast(`Synced ${synced.length} API key(s) — exact list, order & auto-sync active!`)
    },
    [cloudUser, remoteVaultMeta, applyCloudVaultContent, showToast],
  )

  const handleLockVault = useCallback(async () => {
    if (cloudUser) {
      await clearDeviceVaultHandle(cloudUser.uid)
    }
    maskVaultedConversationsInMemory()
    setVaultHandle(null)
    vaultHandleRef.current = null
    lastSyncedVaultFpRef.current = null
    lastAppliedVaultCipherRef.current = null
    showToast('Vault locked on this device')
  }, [cloudUser, maskVaultedConversationsInMemory, showToast])

  const handleRefreshVaultMeta = useCallback(async () => {
    if (!cloudUser) return
    const blob = await fetchEncryptedVaultBlob(cloudUser.uid)
    setRemoteVaultMeta(blob)
  }, [cloudUser])

  const handleExportChat = useCallback(
    (id: string) => {
      const conv = conversations.find((c) => c.id === id)
      if (!conv) return
      const md = exportConversationAsMarkdown(conv)
      const safeName = conv.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'chat'
      triggerFileDownload(md, `ultrax-${safeName}.md`, 'text/markdown;charset=utf-8')
      showToast('Exported conversation as Markdown')
    },
    [conversations, showToast],
  )

  const handleExportAll = useCallback(
    (includeKeys: boolean) => {
      const bundle = buildExportBundle(conversations, settings, keyProfiles, includeKeys)
      triggerFileDownload(
        JSON.stringify(bundle, null, 2),
        `ultrax-backup-${new Date().toISOString().slice(0, 10)}.json`,
        'application/json',
      )
      showToast('Backup exported')
    },
    [conversations, settings, keyProfiles, showToast],
  )

  const handleImportAll = useCallback(
    (bundle: ExportBundle) => {
      setConversations((prev) => {
        const existingIds = new Set(prev.map((c) => c.id))
        const incoming = bundle.conversations.filter((c) => !existingIds.has(c.id))
        return [...incoming, ...prev].sort((a, b) => b.updatedAt - a.updatedAt)
      })
      if (bundle.keyProfiles && Array.isArray(bundle.keyProfiles)) {
        setKeyProfiles((prev) => {
          const existingIds = new Set(prev.map((k) => k.id))
          return [...prev, ...bundle.keyProfiles!.filter((k) => !existingIds.has(k.id))]
        })
      }
      if (bundle.settings) {
        setSettings((prev) => ({ ...prev, ...bundle.settings }))
      }
      showToast('Backup imported successfully')
    },
    [showToast],
  )

  const handleSaveChatVaultPin = useCallback(async (pin: string) => {
    if (!/^\d{4,8}$/.test(pin)) {
      throw new Error('PIN must be 4 to 8 digits.')
    }
    const { hash, salt } = await hashVaultPin(pin)
    setChatVaultConfig({ enabled: true, pinHash: hash, pinSalt: salt })
  }, [])

  const handleToggleChatVaultEnabled = useCallback((enabled: boolean) => {
    setChatVaultConfig((prev) => ({ ...prev, enabled }))
  }, [])

  const handleVerifyVaultPin = useCallback(
    async (pin: string) => verifyVaultPin(pin, chatVaultConfig),
    [chatVaultConfig],
  )

  const handleToggleChatVault = useCallback(
    (id: string) => {
      const target = conversations.find((c) => c.id === id)
      if (!target) return
      const nextVaulted = !target.vaulted
      const handle = vaultHandleRef.current
      if (!nextVaulted) {
        encryptedVaultCacheRef.current.delete(id)
        for (const k of Array.from(migratedMediaChatIdsRef.current)) {
          if (k.endsWith(`:${id}`)) migratedMediaChatIdsRef.current.delete(k)
        }
      }
      updateConversation(id, (c) => ({
        ...c,
        vaulted: nextVaulted,
        archived: true,
        pinned: nextVaulted ? false : c.pinned,
        updatedAt: Date.now(),
      }))
      if (handle) {
        void migrateChatMediaEncryption(
          id,
          nextVaulted ? 'encrypt' : 'decrypt',
          handle,
          cloudUser?.uid ?? null,
        )
      }
      if (nextVaulted && activeChatId === id) {
        setActiveChatId(null)
      }
      showToast(
        nextVaulted
          ? handle
            ? 'Moved to Private Vault (AES-256-GCM encrypted)'
            : 'Moved to Private Vault — unlock Cloud Vault to encrypt'
          : 'Removed from Vault (moved to Archived)',
      )
    },
    [conversations, activeChatId, cloudUser, updateConversation, showToast],
  )

  const handleClearChatVault = useCallback(async () => {
    const vaultedChats = conversationsRef.current.filter((c) => Boolean(c.vaulted))
    if (vaultedChats.length === 0) return
    const vaultedIds = new Set(vaultedChats.map((c) => c.id))

    // 1. Abort any active generations in vaulted chats
    for (const id of vaultedIds) {
      abortChatGeneration(id)
      lastPushedMapRef.current.delete(id)
      knownSyncedIdsRef.current.delete(id)
      encryptedVaultCacheRef.current.delete(id)
    }

    // 2. Remove from memory & active view immediately
    setConversations((prev) => {
      const remaining = prev.filter((c) => !vaultedIds.has(c.id))
      saveConversations(remaining)
      return remaining
    })
    if (activeChatId && vaultedIds.has(activeChatId)) {
      setActiveChatId(null)
      saveActiveChatId(null)
    }

    // 3. Permanently erase local IndexedDB media and Firestore docs/media (zero trace left)
    await Promise.all(
      Array.from(vaultedIds).map(async (id) => {
        await deleteChatMediaLocally(id)
      }),
    )

    if (cloudUser) {
      saveSyncedChatIds(cloudUser.uid, knownSyncedIdsRef.current)
      await Promise.all(
        Array.from(vaultedIds).map(async (id) => {
          await Promise.allSettled([
            deleteConversationFromCloud(cloudUser.uid, id),
            deleteChatMediaFromCloud(cloudUser.uid, id),
          ])
        }),
      )
    }
    showToast(`Permanently erased ${vaultedChats.length} vaulted chat(s)`)
  }, [activeChatId, cloudUser, abortChatGeneration, showToast])

  const handleClearAllData = useCallback(() => {
    for (const ctrl of abortControllersRef.current.values()) {
      ctrl.abort()
    }
    abortControllersRef.current.clear()
    setGeneratingChatIds(new Set())
    setConversations([])
    setTemporaryChat(null)
    temporaryChatRef.current = null
    setIsTemporaryMode(false)
    setActiveMediaVaultHandle(null)
    encryptedVaultCacheRef.current.clear()
    migratedMediaChatIdsRef.current.clear()
    setVaultHandle(null)
    vaultHandleRef.current = null
    lastSyncedVaultFpRef.current = null
    lastAppliedVaultCipherRef.current = null
    setKeyProfiles([])
    setSettings(DEFAULT_SETTINGS)
    setSearchConfig(DEFAULT_SEARCH_CONFIG)
    setHelperGeminiKey('')
    setChatVaultConfig({ enabled: false, pinHash: '', pinSalt: '' })
    setCursorGlowEnabled(true)
    setActiveChatId(null)
    setActiveKeyId(null)
    setActiveModel('')
    lastPushedMapRef.current.clear()
    knownSyncedIdsRef.current.clear()
    localStorage.clear()
    if (typeof indexedDB !== 'undefined') {
      try {
        indexedDB.deleteDatabase('ultrax_media_db')
        indexedDB.deleteDatabase('ultrax_vault_db')
      } catch {
        // ignore IndexedDB cleanup errors
      }
    }
    showToast('All local Ultrax data cleared')
  }, [showToast])

  const lastAssistantId = useMemo(() => {
    if (!activeConversation) return null
    for (let i = activeConversation.messages.length - 1; i >= 0; i--) {
      if (activeConversation.messages[i].role === 'assistant') {
        return activeConversation.messages[i].id
      }
    }
    return null
  }, [activeConversation])

  const hasAlternateKey = enabledKeys.length > 1

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[var(--ux-bg)] text-[var(--ux-text)]">
      <CursorGlow enabled={cursorGlowEnabled} />
      {/* Sidebar */}
      <Sidebar
        conversations={conversations}
        activeChatId={activeChatId}
        isOpen={sidebarOpen}
        theme={activeTheme.mode}
        themeId={activeTheme.id}
        enabledKeyCount={enabledKeys.length}
        cloudUserEmail={cloudUser?.email ?? null}
        isTemporaryMode={isTemporaryMode}
        generatingChatIds={generatingChatIds}
        chatVaultEnabled={chatVaultConfig.enabled}
        hasChatVaultPin={Boolean(chatVaultConfig.pinHash && chatVaultConfig.pinSalt)}
        onVerifyVaultPin={handleVerifyVaultPin}
        onExitVault={() => {
          const current = conversationsRef.current.find((c) => c.id === activeChatId)
          if (current?.vaulted) {
            setActiveChatId(null)
          }
        }}
        onCloseMobile={() => setSidebarOpen(false)}
        onNewChat={handleNewChat}
        onToggleTemporaryChat={handleToggleTemporaryChat}
        onSelectChat={handleSelectChat}
        onRenameChat={(id, title) =>
          updateConversation(id, (c) => ({ ...c, title, updatedAt: Date.now() }))
        }
        onTogglePin={(id) =>
          updateConversation(id, (c) => ({ ...c, pinned: !c.pinned, updatedAt: Date.now() }))
        }
        onToggleArchive={(id) => {
          const target = conversations.find((c) => c.id === id)
          if (!target) return
          const nextArchived = !target.archived
          updateConversation(id, (c) => ({
            ...c,
            archived: nextArchived,
            pinned: nextArchived ? false : c.pinned,
            updatedAt: Date.now(),
          }))
          if (nextArchived && activeChatId === id) {
            setActiveChatId(null)
          }
          showToast(
            nextArchived
              ? 'Chat archived — view it under Archived chats'
              : 'Chat restored from archive',
          )
        }}
        onToggleVault={handleToggleChatVault}
        onExportChat={handleExportChat}
        onDeleteChat={handleDeleteChat}
        onOpenKeyVault={() => {
          setKeyVaultPreselect(undefined)
          setKeyVaultOpen(true)
        }}
        onOpenCloudSync={() => setCloudModalOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onSelectTheme={(nextThemeId) => {
          const preset = getThemePreset(nextThemeId)
          setSettings((s) => ({ ...s, theme: preset.mode, themeId: preset.id }))
          showToast(`Theme: ${preset.name}`)
        }}
        onToggleTheme={() => {
          const targetId =
            activeTheme.mode === 'dark' ? lastLightThemeIdRef.current : lastDarkThemeIdRef.current
          const preset = getThemePreset(targetId)
          setSettings((s) => ({ ...s, theme: preset.mode, themeId: preset.id }))
        }}
      />

      {/* Main chat pane */}
      <main className="ultrax-ambient-bg relative flex min-w-0 flex-1 flex-col">
        {/* Top bar (blur sits on child layer so fixed mobile popovers stay viewport-anchored) */}
        <header className="relative z-20 flex min-h-13 shrink-0 items-center justify-between gap-1.5 sm:gap-2 border-b border-[var(--ux-border)]/70 px-2 sm:px-4 pt-[env(safe-area-inset-top)]">
          <div className="pointer-events-none absolute inset-0 -z-10 bg-[var(--ux-bg)]/72 backdrop-blur-xl" />
          <div className="flex flex-1 items-center gap-1.5 sm:gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              className={`${
                sidebarOpen ? 'flex lg:hidden' : 'flex'
              } h-9 w-9 items-center justify-center rounded-xl text-[var(--ux-text-muted)] transition hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)] cursor-pointer shrink-0`}
              title={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
              aria-label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
            >
              {sidebarOpen ? (
                <Menu className="h-4.5 w-4.5" />
              ) : (
                <PanelLeftOpen className="h-4.5 w-4.5" />
              )}
            </button>

            <ModelSwitcher
              keyProfiles={keyProfiles}
              activeKeyId={activeKey?.id ?? null}
              activeModel={resolvedModel}
              hasMessages={Boolean(activeConversation?.messages.length)}
              onSelect={handleSelectKeyAndModel}
              onSwitchGradioSpace={handleSwitchGradioSpace}
              onSyncModels={handleSyncModels}
              onTogglePinKey={handleTogglePinKey}
              onMoveKey={handleMoveKey}
              onOpenKeyVault={() => {
                setKeyVaultPreselect(undefined)
                setKeyVaultOpen(true)
              }}
            />
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {/* Temporary chat toggle (icon-only on mobile, label on sm+) */}
            <button
              type="button"
              onClick={handleToggleTemporaryChat}
              className={`inline-flex h-8 w-8 sm:w-auto sm:px-2.5 items-center justify-center gap-1.5 rounded-xl border text-xs font-medium transition cursor-pointer shrink-0 ${
                isTemporaryMode
                  ? 'border-dashed border-red-500 bg-red-600/18 text-red-300'
                  : 'border-transparent bg-transparent text-[var(--ux-text-muted)] hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)]'
              }`}
              title={
                isTemporaryMode
                  ? 'Temporary chat active — click to end & discard'
                  : 'Start temporary chat (not saved to history or cloud)'
              }
              aria-label={isTemporaryMode ? 'End temporary chat' : 'Start temporary chat'}
              aria-pressed={isTemporaryMode}
            >
              <MessageSquareDashed className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">
                {isTemporaryMode ? 'Temporary' : 'Temp'}
              </span>
            </button>

            {/* Active Uncensored bypass indicator (icon-only on mobile, label on md+) */}
            {(activeConversation?.uncensored ||
              isUncensoredProfileOrModel(activeKey, resolvedModel)) && (
              <button
                type="button"
                onClick={() => setInspectorOpen(true)}
                className="inline-flex h-8 w-8 md:w-auto md:px-2 items-center justify-center gap-1 rounded-xl border border-amber-500/35 bg-amber-500/10 text-[11px] font-medium text-amber-400 hover:bg-amber-500/20 cursor-pointer shrink-0"
                title="Uncensored mode active — Gemini Decision 2 is bypassed"
                aria-label="Uncensored mode active"
              >
                <ShieldOff className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden md:inline">Uncensored</span>
              </button>
            )}

            {/* Context Handoff Inspector trigger (icon-only on mobile to prevent header overlap) */}
            <button
              type="button"
              onClick={() => setInspectorOpen(true)}
              className="inline-flex h-8 w-8 sm:w-auto sm:px-2.5 items-center justify-center gap-1.5 rounded-xl bg-transparent text-xs font-medium text-[var(--ux-text-muted)] transition hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)] cursor-pointer shrink-0"
              title="Inspect transferred context & system prompt"
              aria-label="Inspect context handoff"
            >
              <ArrowLeftRight className="h-3.5 w-3.5 text-red-400/90 shrink-0" />
              <span className="hidden sm:inline">Context</span>
              {contextStats && contextStats.totalCount > 0 && (
                <span className="hidden sm:inline rounded-md bg-[var(--ux-surface-hover)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--ux-text-secondary)] tabular-nums">
                  {contextStats.includedCount} · ~{formatTokenCount(contextStats.estimatedTokens)}
                </span>
              )}
            </button>

            {activeConversation && activeConversation.messages.length > 0 && (
              <button
                type="button"
                onClick={() => handleExportChat(activeConversation.id)}
                className="hidden sm:flex h-8 w-8 items-center justify-center rounded-xl text-[var(--ux-text-muted)] transition hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)] cursor-pointer shrink-0"
                title="Export chat as Markdown"
                aria-label="Export chat as Markdown"
              >
                <Download className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              onClick={handleNewChat}
              className="flex h-8 w-8 items-center justify-center rounded-xl text-[var(--ux-text-muted)] transition hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)] cursor-pointer lg:hidden shrink-0"
              title="New chat"
              aria-label="New chat"
            >
              <MessageSquarePlus className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Scrollable chat area */}
        <div
          ref={scrollContainerRef}
          onScroll={handleChatScroll}
          onWheel={handleUserScrollIntent}
          onTouchStart={handleUserScrollIntent}
          className="flex flex-1 flex-col overflow-y-auto"
        >
          {!activeConversation || activeConversation.messages.length === 0 ? (
            <WelcomeScreen
              hasKeys={enabledKeys.length > 0}
              isTemporaryMode={isTemporaryMode}
              onQuickPrompt={(prompt) => handleSend(prompt, [])}
              onOpenKeyVault={(providerId) => {
                setKeyVaultPreselect(providerId)
                setKeyVaultOpen(true)
              }}
            />
          ) : (
            <div ref={messageListRef} className="mx-auto w-full max-w-3xl flex-1 px-4 sm:px-6 py-6 space-y-6">
              {isTemporaryMode && (
                <div className="flex items-center justify-between gap-2 rounded-2xl border border-dashed border-red-500/40 bg-red-600/10 px-3.5 py-2 text-[11px] text-red-200/90">
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <MessageSquareDashed className="h-3.5 w-3.5 text-red-400 shrink-0" />
                    <span className="truncate">
                      Temporary chat — not saved locally or synced to cloud
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={handleToggleTemporaryChat}
                    className="rounded-lg bg-red-600/20 px-2 py-0.5 text-[10.5px] font-semibold text-red-300 hover:bg-red-600 hover:text-white transition cursor-pointer shrink-0"
                  >
                    End
                  </button>
                </div>
              )}
              {activeConversation.messages.map((msg) => {
                const msgProfile = msg.keyProfileId
                  ? keyProfiles.find((k) => k.id === msg.keyProfileId) ?? null
                  : null
                const shouldBlurImages =
                  Boolean(activeConversation.uncensored) ||
                  Boolean(msg.uncensored) ||
                  (msg.role === 'user' && isUncensoredProfileOrModel(activeKey, resolvedModel)) ||
                  msg.providerId === 'inferway' ||
                  msg.providerId === 'gradio' ||
                  Boolean(msgProfile?.uncensored) ||
                  UNCENSORED_PATTERN.test(msg.model ?? '') ||
                  UNCENSORED_PATTERN.test(msg.keyLabel ?? '')

                return (
                  <ChatMessageItem
                    key={msg.id}
                    message={msg}
                    cloudUserId={cloudUser?.uid ?? null}
                    blurUncensoredImages={shouldBlurImages}
                    showContextDivider={settings.showContextDividers}
                    hasAlternateKey={hasAlternateKey}
                    isLastAssistant={msg.id === lastAssistantId}
                    onCopy={(text) => {
                      navigator.clipboard?.writeText(text)
                      showToast('Copied to clipboard')
                    }}
                    onEditUserMessage={handleEditUserMessage}
                    onRegenerate={(id) => handleRegenerate(id)}
                    onRetryWithNextKey={handleRetryWithNextKey}
                    onDelete={handleDeleteMessage}
                    onInspectContext={() => setInspectorOpen(true)}
                  />
                )
              })}
              <div ref={bottomAnchorRef} className="h-2" />
            </div>
          )}
        </div>

        {/* Composer dock with subtle scroll fade & Jump-to-latest pill */}
        <div className="relative z-10 shrink-0">
          <div className="ultrax-scroll-fade pointer-events-none absolute -top-7 left-0 right-0 h-7" />
          {showScrollBottom && activeConversation && activeConversation.messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                shouldAutoScrollRef.current = true
                setShowScrollBottom(false)
                scrollContainerRef.current?.scrollTo({
                  top: scrollContainerRef.current.scrollHeight,
                  behavior: 'smooth',
                })
              }}
              className="ultrax-hairline absolute -top-11 left-1/2 z-20 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-[var(--ux-surface-elevated)]/92 px-3 py-1.5 text-[11px] font-medium text-[var(--ux-text-secondary)] shadow-lg shadow-black/30 backdrop-blur-md transition hover:text-[var(--ux-text)] active:scale-95 cursor-pointer ultrax-animate-in"
              title="Jump to latest message"
              aria-label="Jump to latest message"
            >
              <ArrowDown className="h-3.5 w-3.5 text-red-400" />
              <span>Latest</span>
            </button>
          )}
          <Composer
            activeKey={activeKey}
            activeModel={resolvedModel}
            handoffMode={settings.handoffMode}
            searchConfig={searchConfig}
            webSearchEnabled={webSearchEnabled}
            isGenerating={isActiveChatGenerating}
            hasMessages={Boolean(activeConversation?.messages.length)}
            isTemporaryMode={isTemporaryMode}
            onSend={handleSend}
            onSelectModel={handleSelectKeyAndModel}
            onSwitchGradioSpace={handleSwitchGradioSpace}
            onSwitchGradioCategory={handleSwitchGradioCategory}
            onSyncModels={handleSyncModels}
            onToggleWebSearch={() => {
              setWebSearchEnabled((prev) => {
                const next = !prev
                showToast(next ? 'Web search grounding ON' : 'Web search grounding OFF')
                return next
              })
            }}
            onStop={handleStop}
            onOpenKeyVault={() => {
              setKeyVaultPreselect(undefined)
              setKeyVaultOpen(true)
            }}
            onInspectContext={() => setInspectorOpen(true)}
          />
        </div>

        {/* Floating toast notification */}
        {toast && (
          <div className="ultrax-hairline pointer-events-none fixed bottom-28 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[var(--ux-surface-elevated)]/92 px-4 py-1.5 text-xs font-medium text-[var(--ux-text)] shadow-xl shadow-black/35 backdrop-blur-md ultrax-animate-in">
            {toast}
          </div>
        )}
      </main>

      {/* Modals & Drawers (lazy-loaded on first open) */}
      <Suspense fallback={null}>
        {keyVaultOpen && (
          <KeyVaultModal
            isOpen={keyVaultOpen}
            initialProviderId={keyVaultPreselect}
            keyProfiles={keyProfiles}
            activeKeyId={activeKey?.id ?? null}
            preferLocalProxy={settings.preferLocalProxy}
            vaultAutoSyncState={
              !cloudUser
                ? 'local_only'
                : vaultSyncing
                  ? 'syncing'
                  : vaultHandle
                    ? 'auto_sync'
                    : 'locked'
            }
            onOpenCloudSync={() => {
              setKeyVaultOpen(false)
              setCloudModalOpen(true)
            }}
            onClose={() => {
              setKeyVaultOpen(false)
              setKeyVaultPreselect(undefined)
            }}
            onSaveKey={handleSaveKey}
            onDeleteKey={handleDeleteKey}
            onToggleKey={handleToggleKey}
            onTogglePinKey={handleTogglePinKey}
            onMoveKey={handleMoveKey}
            onSetActiveKey={(id) => {
              const target = keyProfiles.find((k) => k.id === id)
              if (target) {
                handleSelectKeyAndModel(id, target.defaultModel)
              }
              setKeyVaultOpen(false)
            }}
          />
        )}

        {inspectorOpen && (
          <ContextInspectorDrawer
            isOpen={inspectorOpen}
            conversation={activeConversation}
            activeKey={activeKey}
            activeModel={resolvedModel}
            settings={settings}
            onClose={() => setInspectorOpen(false)}
            onUpdateHandoffMode={(mode: HandoffMode) =>
              setSettings((s) => ({ ...s, handoffMode: mode }))
            }
            onUpdateChatSystemPrompt={(prompt) => {
              if (!activeConversation) return
              updateConversation(activeConversation.id, (c) => ({ ...c, systemPrompt: prompt }))
            }}
            onUpdateRollingSummary={(summary) => {
              if (!activeConversation) return
              updateConversation(activeConversation.id, (c) => ({ ...c, rollingSummary: summary }))
            }}
            onToggleChatUncensored={(uncensored) => {
              if (!activeConversation) return
              updateConversation(activeConversation.id, (c) => ({
                ...c,
                uncensored,
                updatedAt: Date.now(),
              }))
              showToast(
                uncensored
                  ? 'Chat marked Uncensored — Decision 2 disabled for this chat'
                  : 'Chat set to standard — Decision 2 allowed (if enabled)',
              )
            }}
          />
        )}

        {settingsOpen && (
          <SettingsModal
            isOpen={settingsOpen}
            settings={settings}
            searchConfig={searchConfig}
            helperGeminiKey={helperGeminiKey}
            fallbackGeminiKey={
              keyProfiles.find((k) => k.enabled && k.providerId === 'gemini' && k.apiKey.trim())?.apiKey ?? ''
            }
            cursorGlowEnabled={cursorGlowEnabled}
            chatVaultEnabled={chatVaultConfig.enabled}
            hasChatVaultPin={Boolean(chatVaultConfig.pinHash && chatVaultConfig.pinSalt)}
            vaultedChatCount={conversations.filter((c) => Boolean(c.vaulted)).length}
            onClose={() => setSettingsOpen(false)}
            onChange={setSettings}
            onChangeSearchConfig={setSearchConfig}
            onChangeHelperGeminiKey={setHelperGeminiKey}
            onToggleCursorGlow={setCursorGlowEnabled}
            onSaveChatVaultPin={handleSaveChatVaultPin}
            onToggleChatVaultEnabled={handleToggleChatVaultEnabled}
            onClearChatVault={handleClearChatVault}
            onExportAll={handleExportAll}
            onImportAll={handleImportAll}
            onClearAllData={handleClearAllData}
          />
        )}

        {cloudModalOpen && (
          <CloudSyncModal
            isOpen={cloudModalOpen}
            isConfigured={isFirebaseConfigured}
            user={cloudUser}
            syncStatus={syncStatus}
            syncError={syncError}
            remoteVaultMeta={remoteVaultMeta}
            vaultUnlocked={Boolean(vaultHandle)}
            vaultSyncing={vaultSyncing}
            localKeyCount={keyProfiles.length}
            localChatCount={conversations.length}
            onClose={() => setCloudModalOpen(false)}
            onSignInGoogle={handleSignInGoogle}
            awaitingMagicLinkEmail={Boolean(pendingMagicLinkUrl)}
            onSendMagicLink={handleSendMagicLink}
            onCompleteMagicLink={handleCompleteMagicLink}
            onSignOut={handleSignOutCloud}
            onPushAllChats={handlePushAllChats}
            onReplaceLocalWithCloud={handleReplaceLocalWithCloud}
            onEncryptAndUploadVault={handleEncryptAndUploadVault}
            onDecryptAndLoadVault={handleDecryptAndLoadVault}
            onLockVault={handleLockVault}
            onRefreshVaultMeta={handleRefreshVaultMeta}
          />
        )}
      </Suspense>
    </div>
  )
}

export default App
