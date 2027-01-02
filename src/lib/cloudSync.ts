import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore'
import {
  decryptVaultData,
  decryptWithVaultHandle,
  encryptConversationForStorage,
  encryptVaultData,
  encryptWithVaultHandle,
  isEncryptedConversation,
  type EncryptedVaultBlob,
  type UnlockedVaultHandle,
} from './cryptoVault'
import { getFirebaseDb } from './firebase'
import type {
  ApiKeyProfile,
  AppSettings,
  ChatMessage,
  Conversation,
  WebSearchConfig,
} from '../types/chat'
import type { ChatVaultConfig } from './storage'

export interface VaultPayloadV2 {
  version: 2
  profiles: ApiKeyProfile[]
  searchConfig?: WebSearchConfig
  helperGeminiApiKey?: string
  chatVaultConfig?: ChatVaultConfig
}

export interface DecryptedVaultContent {
  profiles: ApiKeyProfile[]
  searchConfig?: WebSearchConfig
  helperGeminiApiKey?: string
  chatVaultConfig?: ChatVaultConfig
}

function normalizeDecryptedVault(raw: unknown): DecryptedVaultContent {
  if (Array.isArray(raw)) {
    return { profiles: raw as ApiKeyProfile[] }
  }
  if (raw && typeof raw === 'object' && Array.isArray((raw as VaultPayloadV2).profiles)) {
    const v2 = raw as VaultPayloadV2
    const cv = v2.chatVaultConfig
    return {
      profiles: v2.profiles,
      searchConfig: v2.searchConfig,
      helperGeminiApiKey: v2.helperGeminiApiKey,
      chatVaultConfig:
        cv && typeof cv === 'object'
          ? {
              enabled: Boolean(cv.enabled),
              pinHash: typeof cv.pinHash === 'string' ? cv.pinHash : '',
              pinSalt: typeof cv.pinSalt === 'string' ? cv.pinSalt : '',
            }
          : undefined,
    }
  }
  throw new Error('Decrypted vault format is invalid.')
}

/**
 * Recursively strips `undefined` values so Firestore never rejects nested objects
 * (e.g. `sources[].publishedDate` or `switchMeta.from*`).
 */
function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v)
      }
    }
    return out as T
  }
  return value
}

/**
 * Strips heavy base64 image data from Firestore copies so conversations stay
 * well below Firestore's 1 MiB document limit while keeping text & code files.
 */
function sanitizeConversationForCloud(conv: Conversation): Record<string, unknown> {
  if (isEncryptedConversation(conv)) {
    return {
      id: conv.id,
      title: 'Locked Vault Chat',
      messages: conv.messages.slice(0, 500).map((m) => ({
        id: m.id,
        role: 'system',
        content: m.content,
        timestamp: m.timestamp,
      })),
      systemPrompt: '',
      pinned: Boolean(conv.pinned),
      archived: true,
      vaulted: true,
      createdAt: conv.createdAt,
      updatedAt: conv.updatedAt,
    }
  }

  const sanitizedMessages: ChatMessage[] = conv.messages
    .filter((m) => !m.isStreaming)
    .slice(-500)
    .map((m) => {
      const cleaned: ChatMessage = {
        ...m,
        content: typeof m.content === 'string' && m.content.length > 500000 ? m.content.slice(0, 500000) : m.content,
        isStreaming: false,
      }
      if (m.attachments && m.attachments.length > 0) {
        cleaned.attachments = m.attachments.map((att) =>
          att.kind === 'image'
            ? { ...att, data: '' } // Skip raw base64 image blob in Firestore doc
            : {
                ...att,
                data: att.data.length > 18000 ? `${att.data.slice(0, 18000)}\n...(truncated)` : att.data,
              },
        )
      }
      if (m.media && m.media.length > 0) {
        cleaned.media = m.media.map((item) =>
          item.url.startsWith('data:') && item.url.length > 2000
            ? { ...item, url: '' } // Skip raw base64 generated image in Firestore doc
            : item,
        )
      }
      return stripUndefinedDeep(cleaned)
    })

  const payload: Record<string, unknown> = {
    id: conv.id,
    title: (conv.title || 'New chat').slice(0, 200),
    messages: sanitizedMessages,
    systemPrompt: (conv.systemPrompt || '').slice(0, 10000),
    pinned: Boolean(conv.pinned),
    archived: Boolean(conv.archived),
    vaulted: Boolean(conv.vaulted),
    uncensored: Boolean(conv.uncensored),
    createdAt: conv.createdAt,
    updatedAt: conv.updatedAt,
  }

  if (conv.rollingSummary) {
    payload.rollingSummary = conv.rollingSummary.slice(0, 20000)
  }
  if (conv.activeKeyProfileId) {
    payload.activeKeyProfileId = conv.activeKeyProfileId.slice(0, 128)
  }
  if (conv.activeModel) {
    payload.activeModel = conv.activeModel.slice(0, 200)
  }

  return payload
}

export async function pushConversationToCloud(
  userId: string,
  conversation: Conversation,
  vaultHandle?: UnlockedVaultHandle | null,
): Promise<void> {
  const db = getFirebaseDb()
  if (!db) return
  const payloadConv =
    conversation.vaulted && vaultHandle && !isEncryptedConversation(conversation)
      ? await encryptConversationForStorage(conversation, vaultHandle)
      : conversation
  const ref = doc(db, 'users', userId, 'conversations', payloadConv.id)
  const sanitized = sanitizeConversationForCloud(payloadConv)
  // For encrypted vaulted chats, do a full overwrite (no merge) so any legacy
  // plaintext fields (rollingSummary, activeModel, activeKeyProfileId, uncensored)
  // are completely wiped from Firestore.
  if (isEncryptedConversation(payloadConv)) {
    await setDoc(ref, sanitized)
  } else {
    await setDoc(ref, sanitized, { merge: true })
  }
}

export async function deleteConversationFromCloud(
  userId: string,
  chatId: string,
): Promise<void> {
  const db = getFirebaseDb()
  if (!db) return
  const ref = doc(db, 'users', userId, 'conversations', chatId)
  await deleteDoc(ref)
}

export interface CloudConversationsUpdate {
  conversations: Conversation[]
  removedIds: string[]
  fromCache: boolean
}

export function subscribeToCloudConversations(
  userId: string,
  onUpdate: (update: CloudConversationsUpdate) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const db = getFirebaseDb()
  if (!db) return () => {}

  const colRef = collection(db, 'users', userId, 'conversations')
  return onSnapshot(
    colRef,
    { includeMetadataChanges: false },
    (snapshot) => {
      const items: Conversation[] = []
      const removedIds: string[] = []
      snapshot.docChanges().forEach((change) => {
        if (change.type === 'removed') {
          removedIds.push(change.doc.id)
        }
      })
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as Conversation
        if (data && data.id && Array.isArray(data.messages)) {
          items.push({
            ...data,
            messages: data.messages.map((m) => ({ ...m, isStreaming: false })),
          })
        }
      })
      items.sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
        return b.updatedAt - a.updatedAt
      })
      onUpdate({
        conversations: items,
        removedIds,
        fromCache: snapshot.metadata.fromCache,
      })
    },
    (error) => {
      onError?.(error)
    },
  )
}

export async function fetchAllCloudConversations(userId: string): Promise<Conversation[]> {
  const db = getFirebaseDb()
  if (!db) return []
  const colRef = collection(db, 'users', userId, 'conversations')
  const snapshot = await getDocs(colRef)
  const items: Conversation[] = []
  snapshot.forEach((docSnap) => {
    const data = docSnap.data() as Conversation
    if (data && data.id && Array.isArray(data.messages)) {
      items.push({
        ...data,
        messages: data.messages.map((m) => ({ ...m, isStreaming: false })),
      })
    }
  })
  items.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
    return b.updatedAt - a.updatedAt
  })
  return items
}

export async function pushSettingsToCloud(
  userId: string,
  settings: AppSettings,
  email?: string | null,
  displayName?: string | null,
): Promise<void> {
  const db = getFirebaseDb()
  if (!db) return
  const ref = doc(db, 'users', userId)
  const payload: Record<string, unknown> = {
    settings: stripUndefinedDeep(settings),
    updatedAt: Date.now(),
  }
  if (email) payload.email = email
  if (displayName) payload.displayName = displayName
  await setDoc(ref, payload, { merge: true })
}

export async function fetchCloudSettings(userId: string): Promise<Partial<AppSettings> | null> {
  const db = getFirebaseDb()
  if (!db) return null
  const ref = doc(db, 'users', userId)
  const snap = await getDoc(ref)
  if (!snap.exists()) return null
  const data = snap.data() as { settings?: Partial<AppSettings> }
  return data.settings ?? null
}

/**
 * Encrypts API keys (plus optional Tavily/Exa search keys) client-side with
 * AES-256-GCM before uploading to Firestore.
 */
export async function saveEncryptedVaultToCloud(
  userId: string,
  keyProfiles: ApiKeyProfile[],
  passphrase: string,
  searchConfig?: WebSearchConfig,
  helperGeminiApiKey?: string,
  chatVaultConfig?: ChatVaultConfig,
): Promise<{ blob: EncryptedVaultBlob; handle: UnlockedVaultHandle }> {
  const db = getFirebaseDb()
  if (!db) {
    throw new Error('Firebase is not configured yet.')
  }
  const payload: VaultPayloadV2 = {
    version: 2,
    profiles: keyProfiles,
    searchConfig,
    helperGeminiApiKey: helperGeminiApiKey?.trim() ?? '',
    chatVaultConfig:
      chatVaultConfig && (chatVaultConfig.pinHash || chatVaultConfig.pinSalt)
        ? {
            enabled: Boolean(chatVaultConfig.enabled),
            pinHash: chatVaultConfig.pinHash,
            pinSalt: chatVaultConfig.pinSalt,
          }
        : undefined,
  }
  const { blob, handle } = await encryptVaultData(payload, passphrase, keyProfiles.length)
  const ref = doc(db, 'users', userId, 'vault', 'apiKeys')
  await setDoc(ref, blob)
  return { blob, handle }
}

/**
 * Re-encrypts and uploads API keys (plus search, helper Gemini & Private Vault PIN config)
 * using an already-unlocked non-extractable CryptoKey.
 */
export async function saveEncryptedVaultWithHandle(
  userId: string,
  keyProfiles: ApiKeyProfile[],
  handle: UnlockedVaultHandle,
  searchConfig?: WebSearchConfig,
  helperGeminiApiKey?: string,
  chatVaultConfig?: ChatVaultConfig,
): Promise<EncryptedVaultBlob> {
  const db = getFirebaseDb()
  if (!db) {
    throw new Error('Firebase is not configured yet.')
  }
  const payload: VaultPayloadV2 = {
    version: 2,
    profiles: keyProfiles,
    searchConfig,
    helperGeminiApiKey: helperGeminiApiKey?.trim() ?? '',
    chatVaultConfig:
      chatVaultConfig && (chatVaultConfig.pinHash || chatVaultConfig.pinSalt)
        ? {
            enabled: Boolean(chatVaultConfig.enabled),
            pinHash: chatVaultConfig.pinHash,
            pinSalt: chatVaultConfig.pinSalt,
          }
        : undefined,
  }
  const blob = await encryptWithVaultHandle(payload, handle, keyProfiles.length)
  const ref = doc(db, 'users', userId, 'vault', 'apiKeys')
  await setDoc(ref, blob)
  return blob
}

/**
 * Fetches only the opaque encrypted vault metadata (salt, iv, ciphertext, count).
 */
export async function fetchEncryptedVaultBlob(
  userId: string,
): Promise<EncryptedVaultBlob | null> {
  const db = getFirebaseDb()
  if (!db) return null
  const ref = doc(db, 'users', userId, 'vault', 'apiKeys')
  const snap = await getDoc(ref)
  if (!snap.exists()) return null
  return snap.data() as EncryptedVaultBlob
}

/**
 * Subscribes in real time to encrypted vault changes from other devices
 * (adds, deletes, edits, pins, reordering, and search key updates).
 */
export function subscribeToEncryptedVault(
  userId: string,
  onUpdate: (blob: EncryptedVaultBlob | null, fromCache: boolean) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const db = getFirebaseDb()
  if (!db) return () => {}

  const ref = doc(db, 'users', userId, 'vault', 'apiKeys')
  return onSnapshot(
    ref,
    { includeMetadataChanges: false },
    (snap) => {
      onUpdate(
        snap.exists() ? (snap.data() as EncryptedVaultBlob) : null,
        snap.metadata.fromCache,
      )
    },
    (error) => {
      onError?.(error)
    },
  )
}

/**
 * Decrypts the remote encrypted vault using the user's passphrase in the browser.
 * Supports both legacy v1 array vaults and v2 vaults containing search keys.
 */
export async function unlockEncryptedVault(
  blob: EncryptedVaultBlob,
  passphrase: string,
): Promise<{ content: DecryptedVaultContent; handle: UnlockedVaultHandle }> {
  const { data, handle } = await decryptVaultData<unknown>(blob, passphrase)
  return { content: normalizeDecryptedVault(data), handle }
}

/**
 * Decrypts the remote encrypted vault using a cached non-extractable CryptoKey handle.
 */
export async function unlockEncryptedVaultWithHandle(
  blob: EncryptedVaultBlob,
  handle: UnlockedVaultHandle,
): Promise<DecryptedVaultContent> {
  const data = await decryptWithVaultHandle<unknown>(blob, handle)
  return normalizeDecryptedVault(data)
}
