/**
 * Client-side AES-256-GCM encryption for API key vault sync.
 * Keys are encrypted in the browser with a user passphrase BEFORE ever leaving
 * the device, so Firestore only ever stores opaque ciphertext + salt + IV.
 *
 * When unlocked, a NON-EXTRACTABLE AES-GCM CryptoKey can be cached in memory
 * (and optionally in IndexedDB for that device) so subsequent key edits
 * auto-encrypt and sync without retyping the passphrase — and the raw key
 * bytes or passphrase can never be exported back out.
 */

export interface EncryptedVaultBlob {
  version: 1
  kdf: 'PBKDF2-SHA256'
  iterations: number
  salt: string // base64
  iv: string // base64
  ciphertext: string // base64
  updatedAt: number
  keyCount: number
}

export interface UnlockedVaultHandle {
  key: CryptoKey // non-extractable AES-256-GCM key
  salt: string // base64
  iterations: number
}

const DEFAULT_ITERATIONS = 210_000
const IDB_NAME = 'ultrax_vault_db'
const IDB_STORE = 'handles'
const IDB_VERSION = 1

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary)
}

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64)
  const buffer = new ArrayBuffer(binary.length)
  const bytes = new Uint8Array(buffer)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<CryptoKey> {
  const encoder = new TextEncoder()
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  )

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false, // non-extractable!
    ['encrypt', 'decrypt'],
  )
}

export async function deriveVaultHandle(
  passphrase: string,
  existingSalt?: string,
  iterations = DEFAULT_ITERATIONS,
): Promise<UnlockedVaultHandle> {
  const trimmed = passphrase.trim()
  if (trimmed.length < 6) {
    throw new Error('Passphrase must be at least 6 characters.')
  }
  const saltBytes = existingSalt
    ? base64ToBytes(existingSalt)
    : crypto.getRandomValues(new Uint8Array(16))
  const key = await deriveAesKey(trimmed, saltBytes, iterations)
  return {
    key,
    salt: existingSalt ?? bytesToBase64(saltBytes),
    iterations,
  }
}

export async function encryptWithVaultHandle<T>(
  data: T,
  handle: UnlockedVaultHandle,
  keyCount: number,
): Promise<EncryptedVaultBlob> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const plaintext = new TextEncoder().encode(JSON.stringify(data))
  const encryptedBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    handle.key,
    plaintext,
  )

  return {
    version: 1,
    kdf: 'PBKDF2-SHA256',
    iterations: handle.iterations,
    salt: handle.salt,
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encryptedBuffer)),
    updatedAt: Date.now(),
    keyCount,
  }
}

export async function decryptWithVaultHandle<T>(
  blob: EncryptedVaultBlob,
  handle: UnlockedVaultHandle,
): Promise<T> {
  if (blob.salt !== handle.salt) {
    throw new Error('Vault key does not match the latest cloud vault — please unlock with your passphrase.')
  }
  const iv = base64ToBytes(blob.iv)
  const ciphertext = base64ToBytes(blob.ciphertext)

  try {
    const decryptedBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      handle.key,
      ciphertext,
    )
    const json = new TextDecoder().decode(decryptedBuffer)
    return JSON.parse(json) as T
  } catch {
    throw new Error('Incorrect passphrase or corrupted vault data.')
  }
}

export async function encryptVaultData<T>(
  data: T,
  passphrase: string,
  keyCount: number,
): Promise<{ blob: EncryptedVaultBlob; handle: UnlockedVaultHandle }> {
  const handle = await deriveVaultHandle(passphrase)
  const blob = await encryptWithVaultHandle(data, handle, keyCount)
  return { blob, handle }
}

export async function decryptVaultData<T>(
  blob: EncryptedVaultBlob,
  passphrase: string,
): Promise<{ data: T; handle: UnlockedVaultHandle }> {
  const trimmed = passphrase.trim()
  if (!trimmed) {
    throw new Error('Enter your vault passphrase.')
  }
  const saltBytes = base64ToBytes(blob.salt)
  const iterations = blob.iterations || DEFAULT_ITERATIONS
  const key = await deriveAesKey(trimmed, saltBytes, iterations)
  const handle: UnlockedVaultHandle = { key, salt: blob.salt, iterations }
  const data = await decryptWithVaultHandle<T>(blob, handle)
  return { data, handle }
}

// ---------------------------------------------------------------------------
// Optional IndexedDB persistence for the non-extractable CryptoKey handle
// ---------------------------------------------------------------------------

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export async function saveDeviceVaultHandle(
  userId: string,
  handle: UnlockedVaultHandle,
): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  try {
    const db = await openVaultDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite')
      tx.objectStore(IDB_STORE).put(handle, userId)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    db.close()
  } catch {
    // ignore IndexedDB errors (e.g., private browsing restrictions)
  }
}

export async function loadDeviceVaultHandle(
  userId: string,
): Promise<UnlockedVaultHandle | null> {
  if (typeof indexedDB === 'undefined') return null
  try {
    const db = await openVaultDb()
    const result = await new Promise<UnlockedVaultHandle | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly')
      const req = tx.objectStore(IDB_STORE).get(userId)
      req.onsuccess = () => resolve((req.result as UnlockedVaultHandle | undefined) ?? null)
      req.onerror = () => reject(req.error)
    })
    db.close()
    if (result && result.key && result.salt && result.iterations) {
      return result
    }
    return null
  } catch {
    return null
  }
}

export async function clearDeviceVaultHandle(userId: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  try {
    const db = await openVaultDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite')
      tx.objectStore(IDB_STORE).delete(userId)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    db.close()
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// Zero-knowledge AES-256-GCM encryption for Private Vault chats & images
// ---------------------------------------------------------------------------

import type { Conversation } from '../types/chat'

export const ENC_CHAT_PREFIX = 'uxchatenc1:'
export const ENC_MEDIA_PREFIX = 'uxenc1:'
const ENC_CHAT_CHUNK_SIZE = 440_000

function uint8ToBase64Chunked(bytes: Uint8Array): string {
  const chunkSize = 0x8000
  let binary = ''
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
  }
  return btoa(binary)
}

export function isEncryptedConversation(conv: Conversation): boolean {
  return (
    Array.isArray(conv.messages) &&
    conv.messages.length > 0 &&
    conv.messages[0].role === 'system' &&
    typeof conv.messages[0].content === 'string' &&
    conv.messages[0].content.startsWith(ENC_CHAT_PREFIX)
  )
}

/**
 * Encrypts a vaulted Conversation's private content (title, messages, systemPrompt,
 * rollingSummary, activeKeyProfileId, activeModel) into an opaque AES-256-GCM envelope.
 * Preserves only structural metadata required by Firestore rules and sorting.
 */
export async function encryptConversationForStorage(
  conv: Conversation,
  handle: UnlockedVaultHandle,
): Promise<Conversation> {
  if (isEncryptedConversation(conv)) return conv

  const secretPayload = {
    title: conv.title,
    messages: conv.messages.map((m) => ({ ...m, isStreaming: false })),
    systemPrompt: conv.systemPrompt || '',
    rollingSummary: conv.rollingSummary,
    activeKeyProfileId: conv.activeKeyProfileId,
    activeModel: conv.activeModel,
    uncensored: conv.uncensored,
  }

  const iv = crypto.getRandomValues(new Uint8Array(12))
  const plaintext = new TextEncoder().encode(JSON.stringify(secretPayload))
  const encryptedBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    handle.key,
    plaintext,
  )

  const headerAndBody = `${ENC_CHAT_PREFIX}${handle.salt}:${bytesToBase64(iv)}:${uint8ToBase64Chunked(new Uint8Array(encryptedBuffer))}`

  const chunks: string[] = []
  for (let i = 0; i < headerAndBody.length; i += ENC_CHAT_CHUNK_SIZE) {
    chunks.push(headerAndBody.slice(i, i + ENC_CHAT_CHUNK_SIZE))
  }

  return {
    id: conv.id,
    title: 'Locked Vault Chat',
    messages: chunks.map((content, idx) => ({
      id: idx === 0 ? 'enc_v1' : `enc_v1_${idx}`,
      role: 'system' as const,
      content,
      timestamp: conv.createdAt,
    })),
    systemPrompt: '',
    pinned: Boolean(conv.pinned),
    archived: true,
    vaulted: true,
    createdAt: conv.createdAt,
    updatedAt: conv.updatedAt,
  }
}

/**
 * Decrypts an encrypted vaulted Conversation back into memory using the unlocked
 * AES-256-GCM handle. Returns `null` if the salt doesn't match or decryption fails.
 */
export async function decryptConversationFromStorage(
  conv: Conversation,
  handle: UnlockedVaultHandle,
): Promise<Conversation | null> {
  if (!isEncryptedConversation(conv)) return conv

  try {
    const joined = conv.messages.map((m) => m.content).join('')
    if (!joined.startsWith(ENC_CHAT_PREFIX)) return null
    const rest = joined.slice(ENC_CHAT_PREFIX.length)
    const parts = rest.split(':')
    if (parts.length !== 3) return null
    const [salt, ivB64, ctB64] = parts
    if (salt !== handle.salt) return null

    const iv = base64ToBytes(ivB64)
    const ciphertext = base64ToBytes(ctB64)
    const decryptedBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      handle.key,
      ciphertext,
    )
    const parsed = JSON.parse(new TextDecoder().decode(decryptedBuffer)) as {
      title?: string
      messages?: Conversation['messages']
      systemPrompt?: string
      rollingSummary?: string
      activeKeyProfileId?: string
      activeModel?: string
      uncensored?: boolean
    }
    if (!Array.isArray(parsed.messages)) return null

    return {
      ...conv,
      title: parsed.title || 'New chat',
      messages: parsed.messages.map((m) => ({ ...m, isStreaming: false })),
      systemPrompt: parsed.systemPrompt || '',
      rollingSummary: parsed.rollingSummary,
      activeKeyProfileId: parsed.activeKeyProfileId,
      activeModel: parsed.activeModel,
      uncensored: parsed.uncensored,
      archived: true,
      vaulted: true,
    }
  } catch {
    return null
  }
}

export interface DecryptedMediaPayload {
  dataUrl: string
  mimeType: 'image/webp' | 'image/jpeg' | 'image/png'
  name?: string
  width?: number
  height?: number
}

/**
 * Encrypts raw image bytes + metadata (mimeType, name, dimensions) into a compact
 * AES-256-GCM string: `uxenc1:<salt>:<iv>:<ciphertext>`.
 * Near-zero size overhead (+28 bytes + tiny header) so images stay safely under Firestore limits.
 */
export async function encryptMediaDataUrl(
  dataUrl: string,
  mimeType: 'image/webp' | 'image/jpeg' | 'image/png',
  meta: { name?: string; width?: number; height?: number },
  handle: UnlockedVaultHandle,
): Promise<string> {
  const commaIdx = dataUrl.indexOf(',')
  if (commaIdx === -1) {
    throw new Error('Invalid image data URL.')
  }
  const rawBytes = base64ToBytes(dataUrl.slice(commaIdx + 1))
  const headerBytes = new TextEncoder().encode(
    JSON.stringify({ m: mimeType, n: meta.name, w: meta.width, h: meta.height }),
  )
  if (headerBytes.length > 65_535) {
    throw new Error('Media metadata too large.')
  }

  const plaintext = new Uint8Array(2 + headerBytes.length + rawBytes.length)
  plaintext[0] = (headerBytes.length >> 8) & 0xff
  plaintext[1] = headerBytes.length & 0xff
  plaintext.set(headerBytes, 2)
  plaintext.set(rawBytes, 2 + headerBytes.length)

  const iv = crypto.getRandomValues(new Uint8Array(12))
  const encryptedBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    handle.key,
    plaintext,
  )

  return `${ENC_MEDIA_PREFIX}${handle.salt}:${bytesToBase64(iv)}:${uint8ToBase64Chunked(new Uint8Array(encryptedBuffer))}`
}

/**
 * Decrypts a compact `uxenc1:...` media record back into a browser `data:image/...;base64,...` URL.
 */
export async function decryptMediaPayload(
  encoded: string,
  handle: UnlockedVaultHandle,
): Promise<DecryptedMediaPayload | null> {
  if (!encoded.startsWith(ENC_MEDIA_PREFIX)) return null
  try {
    const parts = encoded.slice(ENC_MEDIA_PREFIX.length).split(':')
    if (parts.length !== 3) return null
    const [salt, ivB64, ctB64] = parts
    if (salt !== handle.salt) return null

    const iv = base64ToBytes(ivB64)
    const ciphertext = base64ToBytes(ctB64)
    const decryptedBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      handle.key,
      ciphertext,
    )
    const plain = new Uint8Array(decryptedBuffer)
    if (plain.length < 2) return null
    const headerLen = (plain[0] << 8) | plain[1]
    if (plain.length < 2 + headerLen) return null
    const headerJson = new TextDecoder().decode(plain.subarray(2, 2 + headerLen))
    const header = JSON.parse(headerJson) as {
      m?: 'image/webp' | 'image/jpeg' | 'image/png'
      n?: string
      w?: number
      h?: number
    }
    const mimeType =
      header.m === 'image/jpeg' || header.m === 'image/png' ? header.m : 'image/webp'
    const rawB64 = uint8ToBase64Chunked(plain.subarray(2 + headerLen))
    return {
      dataUrl: `data:${mimeType};base64,${rawB64}`,
      mimeType,
      name: header.n,
      width: header.w,
      height: header.h,
    }
  } catch {
    return null
  }
}
