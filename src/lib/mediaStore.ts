import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
} from 'firebase/firestore'
import { getFirebaseDb } from './firebase'
import { generateId } from './id'
import type { Attachment, GeneratedMedia } from '../types/chat'

export interface PersistedMediaRecord {
  id: string
  chatId: string
  kind: 'image'
  mimeType: 'image/webp' | 'image/jpeg' | 'image/png'
  /** Compressed base64 data URL (safely <= 750 KB for Firestore 1 MiB limit) */
  data: string
  name?: string
  width?: number
  height?: number
  createdAt: number
}

const DB_NAME = 'ultrax_media_db'
const STORE_NAME = 'images'
const DB_VERSION = 1
const MAX_FIRESTORE_DATA_LEN = 750_000

let dbPromise: Promise<IDBDatabase | null> | null = null

function openMediaDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  if (dbPromise) return dbPromise

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' })
          store.createIndex('chatId', 'chatId', { unique: false })
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })

  return dbPromise
}

export async function saveMediaLocally(record: PersistedMediaRecord): Promise<void> {
  const db = await openMediaDb()
  if (!db) return
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).put(record)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    } catch {
      resolve()
    }
  })
}

export async function getMediaLocally(mediaId: string): Promise<PersistedMediaRecord | null> {
  const db = await openMediaDb()
  if (!db) return null
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const req = tx.objectStore(STORE_NAME).get(mediaId)
      req.onsuccess = () => resolve((req.result as PersistedMediaRecord | undefined) ?? null)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

export async function deleteChatMediaLocally(chatId: string): Promise<void> {
  const db = await openMediaDb()
  if (!db) return
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      const store = tx.objectStore(STORE_NAME)
      const index = store.index('chatId')
      const req = index.getAllKeys(chatId)
      req.onsuccess = () => {
        for (const key of req.result ?? []) {
          store.delete(key)
        }
      }
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    } catch {
      resolve()
    }
  })
}

export async function uploadMediaToCloud(
  userId: string,
  record: PersistedMediaRecord,
): Promise<boolean> {
  const db = getFirebaseDb()
  if (!db) return false
  if (record.data.length > MAX_FIRESTORE_DATA_LEN + 100_000) return false
  try {
    const payload: Record<string, unknown> = {
      id: record.id,
      chatId: record.chatId,
      kind: 'image',
      mimeType: record.mimeType,
      data: record.data,
      createdAt: record.createdAt,
    }
    if (record.name) payload.name = record.name.slice(0, 200)
    if (typeof record.width === 'number' && record.width >= 1 && record.width <= 8192) {
      payload.width = Math.round(record.width)
    }
    if (typeof record.height === 'number' && record.height >= 1 && record.height <= 8192) {
      payload.height = Math.round(record.height)
    }
    await setDoc(doc(db, 'users', userId, 'media', record.id), payload)
    return true
  } catch (err) {
    console.warn('[Ultrax media] Cloud upload failed:', err)
    return false
  }
}

export async function fetchMediaFromCloud(
  userId: string,
  mediaId: string,
): Promise<PersistedMediaRecord | null> {
  const db = getFirebaseDb()
  if (!db) return null
  try {
    const snap = await getDoc(doc(db, 'users', userId, 'media', mediaId))
    if (!snap.exists()) return null
    const record = snap.data() as PersistedMediaRecord
    if (record && record.data) {
      // Cache locally in IndexedDB for instant future loads on this device
      await saveMediaLocally(record)
      return record
    }
    return null
  } catch {
    return null
  }
}

export async function deleteChatMediaFromCloud(userId: string, chatId: string): Promise<void> {
  const db = getFirebaseDb()
  if (!db) return
  try {
    const colRef = collection(db, 'users', userId, 'media')
    const snap = await getDocs(query(colRef, where('chatId', '==', chatId)))
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)))
  } catch {
    // Non-blocking cleanup
  }
}

async function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    // Only set crossOrigin on remote http(s) URLs; setting it on data:/blob: URLs can fail in some mobile WebViews
    if (/^https?:\/\//i.test(src)) {
      img.crossOrigin = 'anonymous'
    }
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

async function compressImageSource(
  sourceUrl: string,
): Promise<{
  data: string
  mimeType: 'image/webp' | 'image/jpeg' | 'image/png'
  width: number
  height: number
} | null> {
  let blobUrl: string | null = null
  try {
    let imgSrc = sourceUrl
    if (/^https?:\/\//i.test(sourceUrl)) {
      const res = await fetch(sourceUrl)
      if (!res.ok) return null
      const blob = await res.blob()
      blobUrl = URL.createObjectURL(blob)
      imgSrc = blobUrl
    }

    const img = await loadImageElement(imgSrc)
    if (!img || !img.naturalWidth || !img.naturalHeight) return null

    const steps: Array<{ maxDim: number; quality: number; mime: 'image/webp' | 'image/jpeg' }> = [
      { maxDim: 1280, quality: 0.84, mime: 'image/webp' },
      { maxDim: 1024, quality: 0.8, mime: 'image/webp' },
      { maxDim: 1024, quality: 0.68, mime: 'image/webp' },
      { maxDim: 896, quality: 0.62, mime: 'image/webp' },
      { maxDim: 768, quality: 0.56, mime: 'image/jpeg' },
    ]

    for (const step of steps) {
      const scale = Math.min(1, step.maxDim / Math.max(img.naturalWidth, img.naturalHeight))
      const width = Math.max(1, Math.round(img.naturalWidth * scale))
      const height = Math.max(1, Math.round(img.naturalHeight * scale))
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) return null
      ctx.drawImage(img, 0, 0, width, height)

      const encoded = canvas.toDataURL(step.mime, step.quality)
      if (encoded.startsWith(`data:${step.mime};base64,`) && encoded.length <= MAX_FIRESTORE_DATA_LEN) {
        return { data: encoded, mimeType: step.mime, width, height }
      }
    }

    return null
  } catch {
    return null
  } finally {
    if (blobUrl) URL.revokeObjectURL(blobUrl)
  }
}

/**
 * Persists a generated image to local IndexedDB (zero localStorage 5 MB bloat)
 * and, when signed in, syncs a crisp compressed WebP copy to Firestore
 * `users/{userId}/media/{mediaId}` so it stays available permanently across devices.
 */
export async function persistGeneratedMediaList(
  chatId: string,
  mediaList: GeneratedMedia[],
  userId?: string | null,
  onCloudUploadError?: (msg: string) => void,
): Promise<GeneratedMedia[]> {
  const results: GeneratedMedia[] = []

  for (const item of mediaList) {
    if (item.kind !== 'image' || item.mediaId || !item.url) {
      results.push(item)
      continue
    }

    const compressed = await compressImageSource(item.url)
    if (!compressed) {
      console.warn(
        '[Ultrax media] Could not cache remote image into IndexedDB/Firestore (likely CORS or expired URL):',
        item.url.slice(0, 120),
      )
      results.push(item)
      continue
    }

    const mediaId = generateId('img')
    const ext =
      compressed.mimeType === 'image/webp'
        ? '.webp'
        : compressed.mimeType === 'image/jpeg'
          ? '.jpg'
          : '.png'
    const normalizedName = item.name
      ? item.name.replace(/\.(png|jpe?g|webp)$/i, '') + ext
      : `${mediaId}${ext}`

    const record: PersistedMediaRecord = {
      id: mediaId,
      chatId,
      kind: 'image',
      mimeType: compressed.mimeType,
      data: compressed.data,
      name: normalizedName,
      width: compressed.width,
      height: compressed.height,
      createdAt: Date.now(),
    }

    await saveMediaLocally(record)
    if (userId) {
      // Await upload (with 1 quick retry) so the image exists in Firestore BEFORE
      // the chat document syncs its mediaId pointer to other devices!
      let uploaded = await uploadMediaToCloud(userId, record)
      if (!uploaded) {
        await new Promise((r) => window.setTimeout(r, 1200))
        uploaded = await uploadMediaToCloud(userId, record)
      }
      if (!uploaded) {
        onCloudUploadError?.(
          `Saved "${normalizedName}" on this device, but cloud sync failed.`,
        )
      }
    }

    results.push({
      kind: 'image',
      // Drop heavy data: URL from localStorage/chat doc now that IndexedDB + Firestore hold it.
      // Preserve external https:// URL as an extra backup if present.
      url: item.url.startsWith('data:') ? '' : item.url,
      mediaId,
      mimeType: compressed.mimeType,
      name: normalizedName,
    })
  }

  return results
}

/**
 * Persists user-attached images to IndexedDB and (when signed in) Firestore
 * `users/{userId}/media/{mediaId}` so uploaded images survive refreshes and sync
 * across devices just like generated images.
 */
export async function persistAttachmentList(
  chatId: string,
  attachments: Attachment[],
  userId?: string | null,
  onCloudUploadError?: (msg: string) => void,
): Promise<Attachment[]> {
  const results: Attachment[] = []

  for (const att of attachments) {
    if (att.kind !== 'image' || att.mediaId || !att.data) {
      results.push(att)
      continue
    }

    const compressed = await compressImageSource(att.data)
    if (!compressed) {
      results.push(att)
      continue
    }

    const mediaId = generateId('attimg')
    const ext =
      compressed.mimeType === 'image/webp'
        ? '.webp'
        : compressed.mimeType === 'image/jpeg'
          ? '.jpg'
          : '.png'
    const normalizedName = att.name
      ? att.name.replace(/\.(png|jpe?g|webp|gif)$/i, '') + ext
      : `${mediaId}${ext}`

    const record: PersistedMediaRecord = {
      id: mediaId,
      chatId,
      kind: 'image',
      mimeType: compressed.mimeType,
      data: compressed.data,
      name: normalizedName,
      width: compressed.width,
      height: compressed.height,
      createdAt: Date.now(),
    }

    await saveMediaLocally(record)
    if (userId) {
      let uploaded = await uploadMediaToCloud(userId, record)
      if (!uploaded) {
        await new Promise((r) => window.setTimeout(r, 1200))
        uploaded = await uploadMediaToCloud(userId, record)
      }
      if (!uploaded) {
        onCloudUploadError?.(
          `Saved "${normalizedName}" on this device, but cloud sync failed.`,
        )
      }
    }

    results.push({
      ...att,
      name: normalizedName,
      mimeType: compressed.mimeType,
      data: '',
      mediaId,
    })
  }

  return results
}

const verifiedCloudMediaIds = new Set<string>()

/**
 * Resolves a persisted image URL from IndexedDB first (instant), then Firestore
 * cloud sync (caching locally afterwards), falling back to the raw `item.url`.
 * Also self-heals: if a signed-in device has the image in IndexedDB but the cloud
 * doc was missed earlier, re-uploads it silently in the background.
 */
export async function resolvePersistedImageUrl(
  item: GeneratedMedia,
  userId?: string | null,
): Promise<string> {
  if (item.mediaId) {
    const local = await getMediaLocally(item.mediaId)
    if (local?.data) {
      if (userId && !verifiedCloudMediaIds.has(item.mediaId)) {
        verifiedCloudMediaIds.add(item.mediaId)
        const db = getFirebaseDb()
        if (db) {
          getDoc(doc(db, 'users', userId, 'media', item.mediaId))
            .then((snap) => {
              if (!snap.exists()) {
                return uploadMediaToCloud(userId, local)
              }
              return true
            })
            .catch(() => {
              verifiedCloudMediaIds.delete(item.mediaId!)
            })
        }
      }
      return local.data
    }

    if (userId) {
      const remote = await fetchMediaFromCloud(userId, item.mediaId)
      if (remote?.data) {
        verifiedCloudMediaIds.add(item.mediaId)
        return remote.data
      }
    }
  }
  return item.url || ''
}
