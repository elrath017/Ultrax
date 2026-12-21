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
