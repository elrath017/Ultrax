import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore'
import {
  decryptVaultData,
  decryptWithVaultHandle,
  encryptVaultData,
  encryptWithVaultHandle,
  type EncryptedVaultBlob,
  type UnlockedVaultHandle,
} from './cryptoVault'
import { getFirebaseDb } from './firebase'
import type { ApiKeyProfile, AppSettings, ChatMessage, Conversation } from '../types/chat'

/**
 * Strips heavy base64 image data from Firestore copies so conversations stay
 * well below Firestore's 1 MiB document limit while keeping text & code files.
 */
function sanitizeConversationForCloud(conv: Conversation): Record<string, unknown> {
  const sanitizedMessages: ChatMessage[] = conv.messages
    .filter((m) => !m.isStreaming)
    .slice(-500)
    .map((m) => {
      const cleaned: ChatMessage = {
        ...m,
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
      // Remove undefined fields so Firestore accepts the object cleanly
      return Object.fromEntries(
        Object.entries(cleaned).filter(([, v]) => v !== undefined),
      ) as unknown as ChatMessage
    })

  const payload: Record<string, unknown> = {
    id: conv.id,
    title: (conv.title || 'New chat').slice(0, 200),
    messages: sanitizedMessages,
    systemPrompt: (conv.systemPrompt || '').slice(0, 10000),
    pinned: Boolean(conv.pinned),
    createdAt: conv.createdAt,
    updatedAt: conv.updatedAt,
  }

  if (conv.rollingSummary) {
    payload.rollingSummary = conv.rollingSummary.slice(0, 20000)
  }
  if (conv.activeKeyProfileId) {
    payload.activeKeyProfileId = conv.activeKeyProfileId
  }
  if (conv.activeModel) {
    payload.activeModel = conv.activeModel
  }

  return payload
}

export async function pushConversationToCloud(
  userId: string,
  conversation: Conversation,
): Promise<void> {
  const db = getFirebaseDb()
  if (!db) return
  const ref = doc(db, 'users', userId, 'conversations', conversation.id)
  await setDoc(ref, sanitizeConversationForCloud(conversation), { merge: true })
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

export function subscribeToCloudConversations(
  userId: string,
  onUpdate: (conversations: Conversation[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const db = getFirebaseDb()
  if (!db) return () => {}

  const colRef = collection(db, 'users', userId, 'conversations')
  return onSnapshot(
    colRef,
    (snapshot) => {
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
      onUpdate(items)
    },
    (error) => {
      onError?.(error)
    },
  )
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
    settings,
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
 * Encrypts API keys client-side with AES-256-GCM before uploading to Firestore.
 * Returns both the uploaded opaque blob and the non-extractable session handle.
 */
export async function saveEncryptedVaultToCloud(
  userId: string,
  keyProfiles: ApiKeyProfile[],
  passphrase: string,
): Promise<{ blob: EncryptedVaultBlob; handle: UnlockedVaultHandle }> {
  const db = getFirebaseDb()
  if (!db) {
    throw new Error('Firebase is not configured yet.')
  }
  const { blob, handle } = await encryptVaultData(keyProfiles, passphrase, keyProfiles.length)
  const ref = doc(db, 'users', userId, 'vault', 'apiKeys')
  await setDoc(ref, blob)
  return { blob, handle }
}

/**
 * Re-encrypts and uploads API keys using an already-unlocked non-extractable CryptoKey.
 */
export async function saveEncryptedVaultWithHandle(
  userId: string,
  keyProfiles: ApiKeyProfile[],
  handle: UnlockedVaultHandle,
): Promise<EncryptedVaultBlob> {
  const db = getFirebaseDb()
  if (!db) {
    throw new Error('Firebase is not configured yet.')
  }
  const blob = await encryptWithVaultHandle(keyProfiles, handle, keyProfiles.length)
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
 * Decrypts the remote encrypted vault using the user's passphrase in the browser.
 * Returns both decrypted profiles and the non-extractable CryptoKey handle.
 */
export async function unlockEncryptedVault(
  blob: EncryptedVaultBlob,
  passphrase: string,
): Promise<{ profiles: ApiKeyProfile[]; handle: UnlockedVaultHandle }> {
  const { data, handle } = await decryptVaultData<ApiKeyProfile[]>(blob, passphrase)
  if (!Array.isArray(data)) {
    throw new Error('Decrypted vault format is invalid.')
  }
  return { profiles: data, handle }
}

/**
 * Decrypts the remote encrypted vault using a cached non-extractable CryptoKey handle.
 */
export async function unlockEncryptedVaultWithHandle(
  blob: EncryptedVaultBlob,
  handle: UnlockedVaultHandle,
): Promise<ApiKeyProfile[]> {
  const data = await decryptWithVaultHandle<ApiKeyProfile[]>(blob, handle)
  if (!Array.isArray(data)) {
    throw new Error('Decrypted vault format is invalid.')
  }
  return data
}
