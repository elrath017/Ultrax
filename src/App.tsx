import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth'
import {
  ArrowLeftRight,
  Download,
  Menu,
  MessageSquarePlus,
  PanelLeftOpen,
  ShieldOff,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChatMessageItem } from './components/ChatMessageItem'
import { CloudSyncModal, type CloudSyncStatus } from './components/CloudSyncModal'
import { Composer } from './components/Composer'
import { ContextInspectorDrawer } from './components/ContextInspectorDrawer'
import { KeyVaultModal } from './components/KeyVaultModal'
import { ModelSwitcher } from './components/ModelSwitcher'
import { SettingsModal } from './components/SettingsModal'
import { Sidebar } from './components/Sidebar'
import { WelcomeScreen } from './components/WelcomeScreen'
import {
  detectGradioSpaceCategory,
  getGradioFallbackPresets,
  type GradioSpaceCategory,
  type GradioSpacePreset,
} from './config/gradioSpaces'
import { getProviderPreset } from './config/providers'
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
  loadDeviceVaultHandle,
  saveDeviceVaultHandle,
  type EncryptedVaultBlob,
  type UnlockedVaultHandle,
} from './lib/cryptoVault'
import {
  canUseDecisionModel,
  evaluateAutoSearchDecision,
  isUncensoredProfileOrModel,
  rerankSearchResultsWithDecision,
  UNCENSORED_PATTERN,
} from './lib/decisionClient'
import { createGoogleProvider, getFirebaseAuth, isFirebaseConfigured } from './lib/firebase'
import { deriveChatTitle, formatTokenCount, generateId } from './lib/id'
import {
  deleteChatMediaFromCloud,
  deleteChatMediaLocally,
  persistGeneratedMediaList,
} from './lib/mediaStore'
import {
  buildExportBundle,
  DEFAULT_SEARCH_CONFIG,
  DEFAULT_SETTINGS,
  exportConversationAsMarkdown,
  loadActiveChatId,
  loadActiveKeyId,
  loadConversations,
  loadHelperGeminiKey,
  loadKeyProfiles,
  loadSearchConfig,
  loadSettings,
  loadSyncedChatIds,
  saveActiveChatId,
  saveActiveKeyId,
  saveConversations,
  saveHelperGeminiKey,
  saveKeyProfiles,
  saveSearchConfig,
  saveSettings,
  saveSyncedChatIds,
  triggerFileDownload,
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
  WebSearchConfig,
  WebSearchSource,
} from './types/chat'

function getVaultFingerprint(
  profiles: ApiKeyProfile[],
  searchConfig?: WebSearchConfig,
  helperGeminiApiKey = '',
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
  })
}

function createEmptyConversation(activeKey?: ApiKeyProfile | null, model?: string): Conversation {
  const now = Date.now()
  return {
    id: generateId('chat'),
    title: 'New chat',
    messages: [],
    systemPrompt: '',
    pinned: false,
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
  const [activeChatId, setActiveChatId] = useState<string | null>(() => loadActiveChatId())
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
  const [webSearchEnabled, setWebSearchEnabled] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [isGenerating, setIsGenerating] = useState(false)

  const abortControllerRef = useRef<AbortController | null>(null)
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const bottomAnchorRef = useRef<HTMLDivElement>(null)
  const shouldAutoScrollRef = useRef(true)
  const lastPushedMapRef = useRef<Map<string, number>>(new Map())
  const knownSyncedIdsRef = useRef<Set<string>>(new Set())
  const initialCloudLoadDoneRef = useRef(false)
  const initialVaultLoadDoneRef = useRef(false)
  const lastSyncedVaultFpRef = useRef<string | null>(null)
  const lastAppliedVaultCipherRef = useRef<string | null>(null)
  const vaultHandleRef = useRef<UnlockedVaultHandle | null>(vaultHandle)
  vaultHandleRef.current = vaultHandle
  const isGeneratingRef = useRef<boolean>(isGenerating)
  isGeneratingRef.current = isGenerating
  const activeKeyIdRef = useRef<string | null>(activeKeyId)
  activeKeyIdRef.current = activeKeyId
  const conversationsRef = useRef<Conversation[]>(conversations)
  conversationsRef.current = conversations
  const keyProfilesRef = useRef<ApiKeyProfile[]>(keyProfiles)
  keyProfilesRef.current = keyProfiles
  const searchConfigRef = useRef<WebSearchConfig>(searchConfig)
  searchConfigRef.current = searchConfig
  const helperGeminiKeyRef = useRef<string>(helperGeminiKey)
  helperGeminiKeyRef.current = helperGeminiKey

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
    if (!activeChatId) return null
    return conversations.find((c) => c.id === activeChatId) ?? null
  }, [conversations, activeChatId])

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

  // Sync theme class on <html>
  useEffect(() => {
    const root = document.documentElement
    if (settings.theme === 'dark') {
      root.classList.add('dark')
    } else {
      root.classList.remove('dark')
    }
  }, [settings.theme])

  // Persist to localStorage
  useEffect(() => {
    saveConversations(conversations)
  }, [conversations])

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
    saveActiveChatId(activeChatId)
  }, [activeChatId])

  useEffect(() => {
    saveActiveKeyId(activeKey?.id ?? null)
  }, [activeKey])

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
          if (deletedIds.has(lc.id)) continue
          merged.set(lc.id, lc)
        }
        for (const cc of cloudChats) {
          const existing = merged.get(cc.id)
          // Don't overwrite an actively streaming local chat
          if (existing?.messages.some((m) => m.isStreaming)) continue
          if (!existing || cc.updatedAt > existing.updatedAt) {
            merged.set(cc.id, cc)
          }
        }
        return Array.from(merged.values()).sort((a, b) => {
          if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
          return b.updatedAt - a.updatedAt
        })
      })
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
          setSettings((prev) => ({ ...prev, ...remoteSettings }))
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
        if (!isGeneratingRef.current) {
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
                await pushConversationToCloud(uid, conv)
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
            )
            if (lastSyncedVaultFpRef.current !== fp) {
              setVaultSyncing(true)
              const uploaded = await saveEncryptedVaultWithHandle(
                uid,
                keyProfilesRef.current,
                handle,
                searchConfigRef.current,
                helperGeminiKeyRef.current,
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
    if (!cloudUser || isGenerating) return
    // Wait for first authoritative server snapshot so offline devices never resurrect deleted chats
    if (!initialCloudLoadDoneRef.current) return
    const uid = cloudUser.uid
    const timer = window.setTimeout(() => {
      const pending = conversations.filter((conv) => {
        if (conv.messages.length === 0) return false
        if (conv.messages.some((m) => m.isStreaming)) return false
        const lastPushed = lastPushedMapRef.current.get(conv.id)
        return !lastPushed || conv.updatedAt > lastPushed
      })
      if (pending.length === 0) return

      setSyncStatus('syncing')
      Promise.all(
        pending.map(async (conv) => {
          await pushConversationToCloud(uid, conv)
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
  }, [conversations, cloudUser, isGenerating])

  // Auto-encrypt & push API key + search key + helper Gemini key edits to Firestore
  useEffect(() => {
    if (!cloudUser || !vaultHandle || !initialVaultLoadDoneRef.current) return
    const fp = getVaultFingerprint(keyProfiles, searchConfig, helperGeminiKey)
    if (lastSyncedVaultFpRef.current === fp) return

    const uid = cloudUser.uid
    const timer = window.setTimeout(() => {
      setVaultSyncing(true)
      saveEncryptedVaultWithHandle(uid, keyProfiles, vaultHandle, searchConfig, helperGeminiKey)
        .then((blob) => {
          lastSyncedVaultFpRef.current = fp
          lastAppliedVaultCipherRef.current = blob.ciphertext
          setRemoteVaultMeta(blob)
        })
        .catch(() => {})
        .finally(() => setVaultSyncing(false))
    }, 800)

    return () => window.clearTimeout(timer)
  }, [keyProfiles, searchConfig, helperGeminiKey, cloudUser, vaultHandle])

  // Keep activeModel synced when activeKey changes initially
  useEffect(() => {
    if (activeKey && !activeModel) {
      setActiveModel(activeKey.defaultModel)
    }
  }, [activeKey, activeModel])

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
  })

  // Auto-scroll chat canvas when streaming
  useEffect(() => {
    if (shouldAutoScrollRef.current) {
      bottomAnchorRef.current?.scrollIntoView({ behavior: isGenerating ? 'auto' : 'smooth' })
    }
  }, [activeConversation?.messages, isGenerating])

  const handleChatScroll = () => {
    const el = scrollContainerRef.current
    if (!el) return
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
    shouldAutoScrollRef.current = distanceFromBottom < 140
  }

  const updateConversation = useCallback(
    (chatId: string, updater: (conv: Conversation) => Conversation) => {
      setConversations((prev) => {
        const next = prev.map((c) => (c.id === chatId ? updater(c) : c))
        return next.sort((a, b) => {
          if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
          return b.updatedAt - a.updatedAt
        })
      })
    },
    [],
  )

  const handleNewChat = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort()
      abortControllerRef.current = null
      setIsGenerating(false)
    }
    const fresh = createEmptyConversation(activeKey, resolvedModel)
    setConversations((prev) => [fresh, ...prev])
    setActiveChatId(fresh.id)
    shouldAutoScrollRef.current = true
  }, [activeKey, resolvedModel])

  const handleSelectChat = useCallback(
    (id: string) => {
      setActiveChatId(id)
      const target = conversations.find((c) => c.id === id)
      if (target) {
        if (target.activeKeyProfileId && enabledKeys.some((k) => k.id === target.activeKeyProfileId)) {
          setActiveKeyId(target.activeKeyProfileId)
        }
        if (target.activeModel) {
          setActiveModel(target.activeModel)
        }
      }
      shouldAutoScrollRef.current = true
    },
    [conversations, enabledKeys],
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
        return {
          ...c,
          updatedAt: Date.now(),
          activeKeyProfileId: targetKey.id,
          activeModel: targetModel,
          messages: exists
            ? c.messages.map((m) => (m.id === assistantMsgId ? placeholder : m))
            : [...c.messages, placeholder],
        }
      })

      const controller = new AbortController()
      abortControllerRef.current = controller
      setIsGenerating(true)
      shouldAutoScrollRef.current = true

      // Optionally enrich the prompt with live Tavily / Exa search results (works with every model!)
      let finalPayload = payload
      let useNativeSearch = webSearchEnabled
      let externalSources: WebSearchSource[] | undefined
      let externalQueries: string[] | undefined

      const latestUserMsg = [...convSnapshot.messages]
        .reverse()
        .find((m) => m.role === 'user' && m.content.trim())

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

      let shouldRunExternalSearch =
        !isImageGen &&
        webSearchEnabled &&
        searchConfig.provider !== 'native' &&
        hasExternalSearchKey(searchConfig) &&
        Boolean(latestUserMsg)
      let effectiveSearchConfig = searchConfig

      // Smart Auto Web Search via Gemini Decision 2 (strictly bypassed on uncensored keys/chats!)
      if (
        !shouldRunExternalSearch &&
        decisionAllowed &&
        settings.decisionAutoSearch &&
        !webSearchEnabled &&
        helperGeminiKeyProfile &&
        latestUserMsg &&
        searchConfig.provider !== 'native' &&
        hasExternalSearchKey(searchConfig)
      ) {
        const autoDecision = await evaluateAutoSearchDecision(
          helperGeminiKeyProfile,
          latestUserMsg.content,
          settings.preferLocalProxy,
          controller.signal,
        )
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
            if (abortControllerRef.current === controller) {
              abortControllerRef.current = null
              setIsGenerating(false)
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
          model: targetModel,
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

        const finalMedia =
          result.media && result.media.length > 0
            ? await persistGeneratedMediaList(
                convSnapshot.id,
                result.media,
                cloudUser?.uid ?? null,
                (errMsg) => showToast(errMsg),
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
        const userTurns = convSnapshot.messages.filter((m) => m.role === 'user')
        if (userTurns.length === 1 && userTurns[0].content.trim()) {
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

        // Automatic fallback switching for Gradio Spaces (sleep / error / timeout / 429 / empty)
        // Strictly stays within the same category (Chat->Chat, Image->Image, Video->Video, TTS->TTS)
        // and NEVER sends a private non-Gradio chat to a public third-party Gradio Space.
        const nextTried = [...triedKeyIds, targetKey.id]
        if (targetKey.providerId === 'gradio' && nextTried.length <= 4) {
          const category = detectGradioSpaceCategory(targetKey.baseUrl, targetModel)
          const triedSpaceUrls = new Set(
            nextTried
              .map((id) => {
                if (id.startsWith('gradio_auto:')) return id.slice('gradio_auto:'.length)
                return keyProfiles.find((k) => k.id === id)?.baseUrl ?? ''
              })
              .filter(Boolean)
              .map((s) => s.trim().toLowerCase()),
          )

          // 1) Try another enabled user-added Gradio profile in the same category
          const altUserGradio = enabledKeys.find(
            (k) =>
              k.providerId === 'gradio' &&
              !nextTried.includes(k.id) &&
              !triedSpaceUrls.has(k.baseUrl.trim().toLowerCase()) &&
              detectGradioSpaceCategory(k.baseUrl, k.defaultModel) === category,
          )
          if (altUserGradio) {
            showToast(`${targetKey.label} failed — switching to ${altUserGradio.label}…`)
            await runGeneration(
              convSnapshot,
              altUserGradio,
              altUserGradio.defaultModel,
              assistantMsgId,
              nextTried,
            )
            return
          }

          // 2) Otherwise rotate through the curated Gradio Space pool in the same category
          const nextPreset = getGradioFallbackPresets(category, Array.from(triedSpaceUrls))[0]
          if (nextPreset) {
            const syntheticKey: ApiKeyProfile = {
              id: `gradio_auto:${nextPreset.space}`,
              label: nextPreset.label,
              providerId: 'gradio',
              apiKey: targetKey.apiKey, // reuse optional HF token if user supplied one
              baseUrl: nextPreset.space,
              defaultModel: nextPreset.endpoint,
              customModels: [],
              enabled: true,
              useProxy: targetKey.useProxy,
              createdAt: Date.now(),
            }
            showToast(`${targetKey.label} unavailable — auto-switching to ${nextPreset.label}…`)
            await runGeneration(
              convSnapshot,
              syntheticKey,
              nextPreset.endpoint,
              assistantMsgId,
              nextTried,
            )
            return
          }
        }

        // Auto-fallback to next enabled key if rate-limited!
        // Never fall back from an image generation model to a text-only chat model.
        if (isRateLimit && !isImageGen && settings.autoFallbackOnRateLimit) {
          const fallback = getNextFallbackKey(nextTried)
          if (fallback) {
            showToast(
              `${targetKey.label} hit rate limit — handing context to ${fallback.label}`,
            )
            setActiveKeyId(fallback.id)
            setActiveModel(fallback.defaultModel)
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
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null
          setIsGenerating(false)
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
      const userMsg: ChatMessage = {
        id: generateId('msg'),
        role: 'user',
        content,
        attachments: attachments.length > 0 ? attachments : undefined,
        timestamp: now,
      }

      let targetConv: Conversation
      if (activeConversation) {
        targetConv = {
          ...activeConversation,
          title:
            activeConversation.messages.length === 0
              ? deriveChatTitle(content || attachments[0]?.name || 'New chat')
              : activeConversation.title,
          messages: [...activeConversation.messages, userMsg],
          updatedAt: now,
          activeKeyProfileId: activeKey.id,
          activeModel: resolvedModel,
        }
        setConversations((prev) => [
          targetConv,
          ...prev.filter((c) => c.id !== targetConv.id),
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
        setConversations((prev) => [targetConv, ...prev])
        setActiveChatId(targetConv.id)
      }

      const assistantMsgId = generateId('msg')
      await runGeneration(targetConv, activeKey, resolvedModel, assistantMsgId)
    },
    [activeKey, activeConversation, resolvedModel, runGeneration],
  )

  const handleStop = useCallback(() => {
    abortControllerRef.current?.abort()
    abortControllerRef.current = null
    setIsGenerating(false)
  }, [])

  const handleEditUserMessage = useCallback(
    async (messageId: string, newContent: string) => {
      if (!activeConversation || !activeKey || isGenerating) return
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
      setConversations((prev) => [updatedConv, ...prev.filter((c) => c.id !== updatedConv.id)])
      await runGeneration(updatedConv, activeKey, resolvedModel, generateId('msg'))
    },
    [activeConversation, activeKey, isGenerating, resolvedModel, runGeneration],
  )

  const handleRegenerate = useCallback(
    async (assistantMsgId: string, overrideKey?: ApiKeyProfile) => {
      if (!activeConversation || isGenerating) return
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
    [activeConversation, isGenerating, activeKey, resolvedModel, runGeneration, showToast],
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
      updateConversation(activeConversation.id, (c) => ({
        ...c,
        messages: c.messages.filter((m) => m.id !== messageId),
      }))
    },
    [activeConversation, updateConversation],
  )

  const handleDeleteChat = useCallback(
    (id: string) => {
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
    [activeChatId, cloudUser],
  )

  const handleSignInGoogle = useCallback(async () => {
    const auth = getFirebaseAuth()
    if (!auth) throw new Error('Firebase is not configured yet.')
    await signInWithPopup(auth, createGoogleProvider())
    showToast('Signed in — syncing your Ultrax chats')
  }, [showToast])

  const handleSignOutCloud = useCallback(async () => {
    const auth = getFirebaseAuth()
    if (!auth) return
    if (cloudUser) {
      await clearDeviceVaultHandle(cloudUser.uid)
    }
    setVaultHandle(null)
    lastSyncedVaultFpRef.current = null
    await signOut(auth)
    showToast('Signed out & vault locked')
  }, [cloudUser, showToast])

  const handlePushAllChats = useCallback(async () => {
    if (!cloudUser) return
    const uid = cloudUser.uid
    setSyncStatus('syncing')
    const list = conversationsRef.current.filter(
      (c) => c.messages.length > 0 && !c.messages.some((m) => m.isStreaming),
    )
    await Promise.all(
      list.map(async (conv) => {
        await pushConversationToCloud(uid, conv)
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
    for (const cc of cloudChats) {
      lastPushedMapRef.current.set(cc.id, cc.updatedAt)
      knownSyncedIdsRef.current.add(cc.id)
    }
    saveSyncedChatIds(uid, knownSyncedIdsRef.current)
    initialCloudLoadDoneRef.current = true
    setConversations(cloudChats)
    setActiveChatId((curr) =>
      curr && cloudChats.some((c) => c.id === curr) ? curr : null,
    )
    setSyncStatus('synced')
    showToast(`Matched cloud (${cloudChats.length} chat(s))`)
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
      )
      setRemoteVaultMeta(blob)
      setVaultHandle(handle)
      vaultHandleRef.current = handle
      lastSyncedVaultFpRef.current = getVaultFingerprint(
        keyProfiles,
        searchConfig,
        helperGeminiKey,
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
    [cloudUser, keyProfiles, searchConfig, helperGeminiKey, showToast],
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
    setVaultHandle(null)
    lastSyncedVaultFpRef.current = null
    lastAppliedVaultCipherRef.current = null
    showToast('Vault locked on this device')
  }, [cloudUser, showToast])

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

  const handleClearAllData = useCallback(() => {
    setConversations([])
    setKeyProfiles([])
    setSettings(DEFAULT_SETTINGS)
    setSearchConfig(DEFAULT_SEARCH_CONFIG)
    setActiveChatId(null)
    setActiveKeyId(null)
    setActiveModel('')
    localStorage.clear()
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
      {/* Sidebar */}
      <Sidebar
        conversations={conversations}
        activeChatId={activeChatId}
        isOpen={sidebarOpen}
        theme={settings.theme}
        enabledKeyCount={enabledKeys.length}
        cloudUserEmail={cloudUser?.email ?? null}
        onCloseMobile={() => setSidebarOpen(false)}
        onNewChat={handleNewChat}
        onSelectChat={handleSelectChat}
        onRenameChat={(id, title) =>
          updateConversation(id, (c) => ({ ...c, title, updatedAt: Date.now() }))
        }
        onTogglePin={(id) =>
          updateConversation(id, (c) => ({ ...c, pinned: !c.pinned, updatedAt: Date.now() }))
        }
        onExportChat={handleExportChat}
        onDeleteChat={handleDeleteChat}
        onOpenKeyVault={() => {
          setKeyVaultPreselect(undefined)
          setKeyVaultOpen(true)
        }}
        onOpenCloudSync={() => setCloudModalOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onToggleTheme={() =>
          setSettings((s) => ({ ...s, theme: s.theme === 'dark' ? 'light' : 'dark' }))
        }
      />

      {/* Main chat pane */}
      <main className="relative flex min-w-0 flex-1 flex-col">
        {/* Top bar (blur sits on child layer so fixed mobile popovers stay viewport-anchored) */}
        <header className="relative z-20 flex min-h-14 shrink-0 items-center justify-between gap-1.5 sm:gap-2 border-b border-[var(--ux-border)] px-2 sm:px-4 pt-[env(safe-area-inset-top)]">
          <div className="pointer-events-none absolute inset-0 -z-10 bg-[var(--ux-bg)]/88 backdrop-blur-md" />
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
              className="inline-flex h-8 w-8 sm:w-auto sm:px-2.5 items-center justify-center gap-1.5 rounded-xl border border-[var(--ux-border)] bg-[var(--ux-surface)] text-xs font-medium text-[var(--ux-text-secondary)] transition hover:border-indigo-500/40 hover:text-[var(--ux-text)] cursor-pointer shrink-0"
              title="Inspect transferred context & system prompt"
              aria-label="Inspect context handoff"
            >
              <ArrowLeftRight className="h-3.5 w-3.5 text-indigo-400 shrink-0" />
              <span className="hidden sm:inline">Context</span>
              {contextStats && contextStats.totalCount > 0 && (
                <span className="hidden sm:inline rounded bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[10px] text-indigo-400">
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
          className="flex flex-1 flex-col overflow-y-auto"
        >
          {!activeConversation || activeConversation.messages.length === 0 ? (
            <WelcomeScreen
              hasKeys={enabledKeys.length > 0}
              onQuickPrompt={(prompt) => handleSend(prompt, [])}
              onOpenKeyVault={(providerId) => {
                setKeyVaultPreselect(providerId)
                setKeyVaultOpen(true)
              }}
            />
          ) : (
            <div className="mx-auto w-full max-w-3xl flex-1 px-4 sm:px-6 py-6 space-y-6">
              {activeConversation.messages.map((msg) => {
                const msgProfile = msg.keyProfileId
                  ? keyProfiles.find((k) => k.id === msg.keyProfileId) ?? null
                  : null
                const shouldBlurImages =
                  Boolean(activeConversation.uncensored) ||
                  Boolean(msg.uncensored) ||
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

        {/* Composer */}
        <Composer
          activeKey={activeKey}
          activeModel={resolvedModel}
          handoffMode={settings.handoffMode}
          searchConfig={searchConfig}
          webSearchEnabled={webSearchEnabled}
          isGenerating={isGenerating}
          hasMessages={Boolean(activeConversation?.messages.length)}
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

        {/* Floating toast notification */}
        {toast && (
          <div className="pointer-events-none fixed bottom-28 left-1/2 z-50 -translate-x-1/2 rounded-full border border-indigo-500/35 bg-[var(--ux-surface-elevated)] px-4 py-2 text-xs font-medium text-[var(--ux-text)] shadow-xl ultrax-animate-in">
            {toast}
          </div>
        )}
      </main>

      {/* Modals & Drawers */}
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

      <SettingsModal
        isOpen={settingsOpen}
        settings={settings}
        searchConfig={searchConfig}
        helperGeminiKey={helperGeminiKey}
        fallbackGeminiKey={
          keyProfiles.find((k) => k.enabled && k.providerId === 'gemini' && k.apiKey.trim())?.apiKey ?? ''
        }
        onClose={() => setSettingsOpen(false)}
        onChange={setSettings}
        onChangeSearchConfig={setSearchConfig}
        onChangeHelperGeminiKey={setHelperGeminiKey}
        onExportAll={handleExportAll}
        onImportAll={handleImportAll}
        onClearAllData={handleClearAllData}
      />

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
        onSignOut={handleSignOutCloud}
        onPushAllChats={handlePushAllChats}
        onReplaceLocalWithCloud={handleReplaceLocalWithCloud}
        onEncryptAndUploadVault={handleEncryptAndUploadVault}
        onDecryptAndLoadVault={handleDecryptAndLoadVault}
        onLockVault={handleLockVault}
        onRefreshVaultMeta={handleRefreshVaultMeta}
      />
    </div>
  )
}

export default App
