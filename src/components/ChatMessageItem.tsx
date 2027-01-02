import {
  AlertTriangle,
  ArrowLeftRight,
  Brain,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Globe,
  Maximize2,
  Pencil,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { getProviderPreset } from '../config/providers'
import { formatTokenCount } from '../lib/id'
import { resolvePersistedImageUrl } from '../lib/mediaStore'
import type { Attachment, ChatMessage, GeneratedMedia } from '../types/chat'
import { MarkdownRenderer } from './MarkdownRenderer'
import { ProviderBadge } from './ProviderBadge'

function PersistedAttachmentImage({
  att,
  cloudUserId,
  defaultBlurred = false,
}: {
  att: Attachment
  cloudUserId?: string | null
  defaultBlurred?: boolean
}) {
  const [resolvedUrl, setResolvedUrl] = useState<string>(
    att.mediaId ? (att.data || '') : att.data,
  )
  const [loading, setLoading] = useState<boolean>(Boolean(att.mediaId && !att.data))
  const [revealed, setRevealed] = useState<boolean>(!defaultBlurred)
  const [fullscreen, setFullscreen] = useState<boolean>(false)

  useEffect(() => {
    setRevealed(!defaultBlurred)
  }, [defaultBlurred])

  useEffect(() => {
    if (!fullscreen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false)
    }
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [fullscreen])

  useEffect(() => {
    let cancelled = false
    if (!att.mediaId) {
      setResolvedUrl(att.data)
      setLoading(false)
      return
    }
    if (att.data) {
      setResolvedUrl(att.data)
      setLoading(false)
      return
    }
    setLoading(true)
    resolvePersistedImageUrl(
      {
        kind: 'image',
        url: att.data,
        mediaId: att.mediaId,
        mimeType: att.mimeType,
        name: att.name,
      },
      cloudUserId,
    )
      .then((url) => {
        if (!cancelled) {
          setResolvedUrl(url)
          setLoading(false)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setResolvedUrl('')
          setLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [att, cloudUserId])

  if (loading) {
    return (
      <div className="h-28 w-28 animate-pulse rounded-xl border border-[var(--ux-border-strong)] bg-[var(--ux-surface-hover)]" />
    )
  }

  if (!resolvedUrl) {
    return (
      <div className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-[var(--ux-border-strong)] bg-[var(--ux-surface)] px-2.5 py-2 text-[11px] text-[var(--ux-text-muted)]">
        <FileText className="h-3.5 w-3.5 shrink-0" />
        <span className="max-w-[160px] truncate">{att.name || 'Attached image'}</span>
      </div>
    )
  }

  const isDataUrl = resolvedUrl.startsWith('data:')
  const isBlurred = defaultBlurred && !revealed
  return (
    <>
      <div className="relative overflow-hidden rounded-xl border border-[var(--ux-border-strong)] bg-black/20 shadow-sm">
        {isBlurred ? (
          <button
            type="button"
            onClick={() => setRevealed(true)}
            className="group relative block cursor-pointer focus:outline-none"
            aria-label="Reveal blurred uncensored attachment"
            title="Click to reveal"
          >
            <img
              src={resolvedUrl}
              alt="Blurred attachment — click to reveal"
              className="h-28 w-auto min-w-[128px] max-w-[220px] object-cover blur-2xl scale-110 select-none pointer-events-none transition-[filter,transform] duration-300"
            />
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/40 p-2 text-center">
              <span className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-black/70 px-2.5 py-1 text-[10.5px] font-semibold text-white backdrop-blur-xs transition group-hover:scale-105">
                <Eye className="h-3 w-3 text-amber-400" />
                Reveal
              </span>
            </div>
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setFullscreen(true)}
              className="group relative block cursor-zoom-in focus:outline-none"
              title="Click to view full screen"
              aria-label={`View ${att.name || 'attached image'} full screen`}
            >
              <img
                src={resolvedUrl}
                alt={att.name}
                className="h-28 w-auto max-w-[220px] object-cover transition-[filter,transform] duration-300"
              />
              <span className="pointer-events-none absolute right-1.5 top-1.5 inline-flex h-6 w-6 items-center justify-center rounded-md bg-black/55 text-white opacity-0 backdrop-blur-xs transition group-hover:opacity-100">
                <Maximize2 className="h-3 w-3" />
              </span>
            </button>
            {defaultBlurred && (
              <button
                type="button"
                onClick={() => setRevealed(false)}
                className="absolute left-1.5 top-1.5 inline-flex items-center gap-0.5 rounded-md bg-black/65 px-1.5 py-0.5 text-[9.5px] font-medium text-amber-300 backdrop-blur-xs hover:bg-black/85 cursor-pointer"
                title="Blur image for privacy"
                aria-label="Blur image"
              >
                <EyeOff className="h-2.5 w-2.5" />
                Hide
              </button>
            )}
          </>
        )}
      </div>

      {fullscreen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex flex-col bg-black/92 backdrop-blur-sm ultrax-animate-in"
            role="dialog"
            aria-modal="true"
            aria-label={att.name || 'Full screen attached image'}
            onClick={() => setFullscreen(false)}
          >
            <div
              className="flex items-center justify-between gap-3 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 text-white/90"
              onClick={(e) => e.stopPropagation()}
            >
              <span className="truncate text-xs sm:text-sm font-medium">
                {att.name || 'Attached image'}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={resolvedUrl}
                  download={isDataUrl ? (att.name || 'ultrax-attachment.webp') : undefined}
                  target={isDataUrl ? undefined : '_blank'}
                  rel={isDataUrl ? undefined : 'noopener noreferrer'}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20 transition"
                >
                  {isDataUrl ? 'Download' : 'Open original'}
                  {!isDataUrl && <ExternalLink className="h-3 w-3" />}
                </a>
                <button
                  type="button"
                  onClick={() => setFullscreen(false)}
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 transition cursor-pointer"
                  aria-label="Close full screen viewer"
                >
                  <X className="h-4.5 w-4.5" />
                </button>
              </div>
            </div>

            <div className="flex flex-1 min-h-0 items-center justify-center px-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <img
                src={resolvedUrl}
                alt={att.name || 'Attached image'}
                onClick={(e) => e.stopPropagation()}
                className="max-h-[86dvh] max-w-[95vw] rounded-xl object-contain shadow-2xl"
              />
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}

function PersistedImageCard({
  item,
  cloudUserId,
  defaultBlurred = false,
}: {
  item: GeneratedMedia
  cloudUserId?: string | null
  defaultBlurred?: boolean
}) {
  const [resolvedUrl, setResolvedUrl] = useState<string>(
    item.mediaId ? '' : item.url,
  )
  const [loading, setLoading] = useState<boolean>(Boolean(item.mediaId))
  const [revealed, setRevealed] = useState<boolean>(!defaultBlurred)
  const [fullscreen, setFullscreen] = useState<boolean>(false)

  useEffect(() => {
    setRevealed(!defaultBlurred)
  }, [defaultBlurred])

  useEffect(() => {
    if (!fullscreen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false)
    }
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [fullscreen])

  useEffect(() => {
    let cancelled = false
    if (!item.mediaId) {
      setResolvedUrl(item.url)
      setLoading(false)
      return
    }
    setLoading(true)
    resolvePersistedImageUrl(item, cloudUserId)
      .then((url) => {
        if (!cancelled) {
          setResolvedUrl(url)
          setLoading(false)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setResolvedUrl(item.url || '')
          setLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [item, cloudUserId])

  if (loading) {
    return (
      <div className="overflow-hidden rounded-2xl border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] max-w-md">
        <div className="h-52 w-full animate-pulse bg-[var(--ux-surface-hover)]" />
        <div className="flex items-center justify-between px-3 py-1.5 text-[11px] text-[var(--ux-text-muted)] border-t border-[var(--ux-border)]">
          <span className="truncate">{item.name || 'Loading image…'}</span>
          <span>Syncing…</span>
        </div>
      </div>
    )
  }

  if (!resolvedUrl) {
    return (
      <div className="rounded-2xl border border-dashed border-[var(--ux-border-strong)] bg-[var(--ux-surface)] px-3.5 py-3 text-xs text-[var(--ux-text-muted)] max-w-md">
        {item.name || 'Generated image'} —{' '}
        {item.mediaId && !cloudUserId
          ? 'sign in to retrieve this synced image.'
          : 'stored locally on the device that generated it.'}
      </div>
    )
  }

  const isDataUrl = resolvedUrl.startsWith('data:')
  const isBlurred = defaultBlurred && !revealed
  return (
    <div className="overflow-hidden rounded-2xl border border-[var(--ux-border-strong)] bg-[var(--ux-bg)]/60 max-w-md">
      <div className="relative overflow-hidden bg-black/20">
        {isBlurred ? (
          <button
            type="button"
            onClick={() => setRevealed(true)}
            className="group relative block w-full cursor-pointer focus:outline-none"
            aria-label="Reveal blurred uncensored image"
          >
            <img
              src={resolvedUrl}
              alt="Blurred image — click to reveal"
              className="w-full h-auto object-contain blur-2xl scale-105 select-none pointer-events-none transition-[filter,transform] duration-300"
            />
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-black/35 p-4 text-center">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/65 px-3.5 py-1.5 text-xs font-semibold text-white shadow-lg backdrop-blur-xs transition group-hover:scale-105 group-hover:bg-black/80">
                <Eye className="h-3.5 w-3.5 text-amber-400" />
                Click to reveal
              </span>
              <span className="text-[10.5px] font-medium text-white/80">
                Blurred for privacy · Uncensored model
              </span>
            </div>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setFullscreen(true)}
            className="group relative block w-full cursor-zoom-in focus:outline-none"
            aria-label="Open image full screen"
            title="Click to view full screen"
          >
            <img
              src={resolvedUrl}
              alt={item.name || 'Generated image'}
              className="w-full h-auto object-contain transition-[filter,transform] duration-300"
            />
            <span className="pointer-events-none absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-lg bg-black/55 text-white opacity-0 backdrop-blur-xs transition group-hover:opacity-100">
              <Maximize2 className="h-3.5 w-3.5" />
            </span>
          </button>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 text-[11px] text-[var(--ux-text-muted)] border-t border-[var(--ux-border)]">
        <span className="truncate">{item.name || 'Generated image'}</span>
        <div className="flex items-center gap-2.5 shrink-0">
          {defaultBlurred && (
            <button
              type="button"
              onClick={() => setRevealed((v) => !v)}
              className="inline-flex items-center gap-1 text-amber-400 hover:underline cursor-pointer"
              title={isBlurred ? 'Show image' : 'Blur image for privacy'}
            >
              {isBlurred ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
              <span>{isBlurred ? 'Show' : 'Hide'}</span>
            </button>
          )}
          {!isBlurred && (
            <button
              type="button"
              onClick={() => setFullscreen(true)}
              className="inline-flex items-center gap-1 text-[var(--ux-text-secondary)] hover:text-[var(--ux-text)] cursor-pointer"
              title="Open full screen"
            >
              <Maximize2 className="h-3 w-3" />
            </button>
          )}
          <a
            href={resolvedUrl}
            download={isDataUrl ? (item.name || 'ultrax-image.webp') : undefined}
            target={isDataUrl ? undefined : '_blank'}
            rel={isDataUrl ? undefined : 'noopener noreferrer'}
            className="text-red-400 hover:underline shrink-0"
          >
            {isDataUrl ? 'Download' : 'Open'}
          </a>
        </div>
      </div>

      {/* Full-screen lightbox portal */}
      {fullscreen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex flex-col bg-black/92 backdrop-blur-sm ultrax-animate-in"
            role="dialog"
            aria-modal="true"
            aria-label={item.name || 'Full screen image viewer'}
            onClick={() => setFullscreen(false)}
          >
            <div
              className="flex items-center justify-between gap-3 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 text-white/90"
              onClick={(e) => e.stopPropagation()}
            >
              <span className="truncate text-xs sm:text-sm font-medium">
                {item.name || 'Generated image'}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={resolvedUrl}
                  download={isDataUrl ? (item.name || 'ultrax-image.webp') : undefined}
                  target={isDataUrl ? undefined : '_blank'}
                  rel={isDataUrl ? undefined : 'noopener noreferrer'}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20 transition"
                >
                  {isDataUrl ? 'Download' : 'Open original'}
                  {!isDataUrl && <ExternalLink className="h-3 w-3" />}
                </a>
                <button
                  type="button"
                  onClick={() => setFullscreen(false)}
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 transition cursor-pointer"
                  aria-label="Close full screen viewer"
                >
                  <X className="h-4.5 w-4.5" />
                </button>
              </div>
            </div>

            <div className="flex flex-1 min-h-0 items-center justify-center px-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <img
                src={resolvedUrl}
                alt={item.name || 'Generated image'}
                onClick={(e) => e.stopPropagation()}
                className="max-h-[86dvh] max-w-[95vw] rounded-xl object-contain shadow-2xl"
              />
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

interface ChatMessageItemProps {
  message: ChatMessage
  cloudUserId?: string | null
  blurUncensoredImages?: boolean
  showContextDivider: boolean
  hasAlternateKey: boolean
  isLastAssistant: boolean
  onCopy: (text: string) => void
  onEditUserMessage: (messageId: string, newContent: string) => void
  onRegenerate: (messageId: string) => void
  onRetryWithNextKey: (messageId: string) => void
  onDelete: (messageId: string) => void
  onInspectContext: () => void
}

export function ChatMessageItem({
  message,
  cloudUserId,
  blurUncensoredImages = false,
  showContextDivider,
  hasAlternateKey,
  isLastAssistant,
  onCopy,
  onEditUserMessage,
  onRegenerate,
  onRetryWithNextKey,
  onDelete,
  onInspectContext,
}: ChatMessageItemProps) {
  const [copied, setCopied] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [draft, setDraft] = useState(message.content)
  const [showReasoning, setShowReasoning] = useState(false)

  const handleCopy = () => {
    onCopy(message.content)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  const handleSaveEdit = () => {
    const trimmed = draft.trim()
    if (trimmed) {
      onEditUserMessage(message.id, trimmed)
    }
    setIsEditing(false)
  }

  const preset = message.providerId ? getProviderPreset(message.providerId) : null

  return (
    <div className="space-y-4 ultrax-animate-in">
      {/* Context handoff divider when user switched API key or model */}
      {showContextDivider && message.switchMeta && (
        <div className="flex items-center gap-3 py-1">
          <div className="h-px flex-1 bg-gradient-to-r from-transparent via-red-600/35 to-red-600/35" />
          <button
            type="button"
            onClick={onInspectContext}
            className="group inline-flex items-center gap-2 rounded-full border border-red-600/30 bg-red-600/10 px-3 py-1 text-[11px] font-medium text-red-300 transition hover:border-red-400/60 hover:bg-red-600/20 cursor-pointer"
            title="Click to inspect the exact context handed off"
          >
            <ArrowLeftRight className="h-3 w-3 text-red-400" />
            <span>
              Switched to{' '}
              <strong className="font-semibold text-[var(--ux-text)]">
                {message.switchMeta.toKeyLabel}
              </strong>{' '}
              <span className="font-mono text-[10px] opacity-80">
                ({message.switchMeta.toModel})
              </span>
            </span>
            <span className="hidden sm:inline text-red-400/70">·</span>
            <span className="hidden sm:inline text-[10px] text-red-400">
              {message.switchMeta.transferredMessages} msg (~
              {formatTokenCount(message.switchMeta.estimatedTokens)} tok) transferred
            </span>
          </button>
          <div className="h-px flex-1 bg-gradient-to-l from-transparent via-red-600/35 to-red-600/35" />
        </div>
      )}

      {message.role === 'user' ? (
        <div className="group flex flex-col items-end gap-1.5">
          {/* Attachments */}
          {message.attachments && message.attachments.length > 0 && (
            <div className="flex max-w-[85%] flex-wrap justify-end gap-2">
              {message.attachments.map((att) =>
                att.kind === 'image' ? (
                  <PersistedAttachmentImage
                    key={att.id}
                    att={att}
                    cloudUserId={cloudUserId}
                    defaultBlurred={blurUncensoredImages}
                  />
                ) : (
                  <div
                    key={att.id}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ux-border)] bg-[var(--ux-surface)] px-2.5 py-1.5 text-xs text-[var(--ux-text-secondary)]"
                  >
                    <FileText className="h-3.5 w-3.5 text-red-400" />
                    <span className="max-w-[180px] truncate">{att.name}</span>
                  </div>
                ),
              )}
            </div>
          )}

          {isEditing ? (
            <div className="w-full max-w-[85%] rounded-2xl border border-red-600/50 bg-[var(--ux-surface)] p-3 shadow-lg">
              <textarea
                autoFocus
                rows={Math.min(8, Math.max(2, draft.split('\n').length))}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                className="w-full resize-none bg-transparent text-[0.95rem] leading-relaxed text-[var(--ux-text)] focus:outline-none"
              />
              <div className="mt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDraft(message.content)
                    setIsEditing(false)
                  }}
                  className="rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--ux-text-secondary)] hover:bg-[var(--ux-surface-hover)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer"
                >
                  Save & Resend
                </button>
              </div>
            </div>
          ) : (
            <div className="max-w-[85%] sm:max-w-[78%] rounded-[22px] rounded-br-md border border-[var(--ux-user-bubble-border)] bg-[var(--ux-user-bubble)] px-4 py-2.5 text-[0.945rem] leading-relaxed text-[var(--ux-text)] whitespace-pre-wrap break-words">
              {message.content}
            </div>
          )}

          {/* User hover/touch actions */}
          {!isEditing && (
            <div className="flex items-center gap-1 opacity-75 lg:opacity-0 transition lg:group-hover:opacity-100">
              <button
                type="button"
                onClick={handleCopy}
                className="rounded-lg p-1.5 text-[var(--ux-text-muted)] transition hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)] cursor-pointer"
                title="Copy prompt"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraft(message.content)
                  setIsEditing(true)
                }}
                className="rounded-lg p-1.5 text-[var(--ux-text-muted)] transition hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)] cursor-pointer"
                title="Edit and resend"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onDelete(message.id)}
                className="rounded-lg p-1.5 text-[var(--ux-text-muted)] transition hover:bg-rose-500/15 hover:text-rose-400 cursor-pointer"
                title="Delete message"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      ) : (
        /* Assistant message */
        <div className="group flex items-start gap-3 sm:gap-4">
          <div className="mt-0.5 shrink-0">
            {message.providerId ? (
              <ProviderBadge providerId={message.providerId} size="md" />
            ) : (
              <div className="flex h-7 w-7 items-center justify-center rounded-lg ultrax-gradient-bg text-xs font-bold text-white">
                U
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1 overflow-x-hidden space-y-2">
            {/* Attribution line */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px]">
              <span className="font-medium tracking-[-0.01em] text-[var(--ux-text)]">
                {message.keyLabel || preset?.name || 'Ultrax AI'}
              </span>
              {message.model && (
                <span className="font-mono text-[10.5px] text-[var(--ux-text-muted)] tabular-nums">
                  {message.model}
                </span>
              )}
              {message.providerId === 'gradio' && (
                <span
                  className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/8 px-1.5 py-0.5 text-[9.5px] font-medium text-amber-400"
                  title="Response came from a public third-party Hugging Face Space"
                >
                  <AlertTriangle className="h-2.5 w-2.5" />
                  3rd-party
                </span>
              )}
              {message.isStreaming && (
                <span className="inline-flex items-center gap-1 text-[10px] font-medium text-red-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-red-400 animate-pulse" />
                  Generating
                </span>
              )}
            </div>

            {/* Collapsible reasoning / thinking block (calm hairline accordion) */}
            {message.reasoning && (
              <div className="overflow-hidden rounded-xl border border-[var(--ux-border)] bg-[var(--ux-surface)]/55">
                <button
                  type="button"
                  onClick={() => setShowReasoning((v) => !v)}
                  className="flex w-full items-center justify-between px-3 py-1.5 text-[11.5px] font-medium text-[var(--ux-text-secondary)] hover:bg-[var(--ux-surface-hover)]/60 hover:text-[var(--ux-text)] transition cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Brain className={`h-3.5 w-3.5 ${message.isStreaming && !message.content ? 'text-red-400 animate-pulse' : 'text-[var(--ux-text-muted)]'}`} />
                    {message.isStreaming && !message.content ? 'Thinking…' : 'Thought process'}
                  </span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 text-[var(--ux-text-muted)] transition-transform ${showReasoning ? 'rotate-180' : ''}`}
                  />
                </button>
                {showReasoning && (
                  <div className="border-t border-[var(--ux-border)] px-3.5 py-2.5 text-[11.5px] leading-relaxed text-[var(--ux-text-muted)] whitespace-pre-wrap font-mono">
                    {message.reasoning}
                  </div>
                )}
              </div>
            )}

            {/* Error state */}
            {message.error ? (
              <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 space-y-2.5">
                <div className="flex items-start gap-2.5 text-sm text-rose-300">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-rose-200">
                      {message.isRateLimit
                        ? 'Rate limit / quota reached on this API key'
                        : 'Request failed'}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-rose-300/90 break-words">
                      {message.error}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {hasAlternateKey && (
                    <button
                      type="button"
                      onClick={() => onRetryWithNextKey(message.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-red-700 cursor-pointer"
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5" />
                      Switch key & continue with full context
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onRegenerate(message.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-[var(--ux-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ux-text)] transition hover:bg-[var(--ux-surface-hover)] cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry same key
                  </button>
                </div>
              </div>
            ) : message.isStreaming && !message.content && !message.reasoning ? (
              <div className="flex items-center gap-1.5 py-2">
                <span className="h-2 w-2 rounded-full bg-red-400 ultrax-dot" />
                <span className="h-2 w-2 rounded-full bg-red-400 ultrax-dot" />
                <span className="h-2 w-2 rounded-full bg-red-700 ultrax-dot" />
              </div>
            ) : (
              <>
                {message.content && (
                  <MarkdownRenderer content={message.content} isStreaming={message.isStreaming} />
                )}
                {message.media && message.media.length > 0 && (
                  <div className="mt-2.5 space-y-2.5">
                    {message.media.map((item, idx) =>
                      item.kind === 'image' ? (
                        <PersistedImageCard
                          key={`${item.mediaId ?? item.url.slice(0, 64)}-${idx}`}
                          item={item}
                          cloudUserId={cloudUserId}
                          defaultBlurred={blurUncensoredImages}
                        />
                      ) : item.kind === 'video' ? (
                        <div
                          key={`${item.url}-${idx}`}
                          className="overflow-hidden rounded-2xl border border-[var(--ux-border-strong)] bg-black max-w-lg"
                        >
                          <video
                            src={item.url}
                            controls
                            playsInline
                            className="w-full h-auto max-h-[380px]"
                          />
                          <div className="flex items-center justify-between bg-[var(--ux-surface)] px-3 py-1.5 text-[11px] text-[var(--ux-text-muted)] border-t border-[var(--ux-border)]">
                            <span className="truncate">{item.name || 'Generated video'}</span>
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-red-400 hover:underline shrink-0 ml-2"
                            >
                              Download
                            </a>
                          </div>
                        </div>
                      ) : (
                        <div
                          key={`${item.url}-${idx}`}
                          className="rounded-2xl border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] p-3 space-y-2 max-w-md"
                        >
                          <audio src={item.url} controls className="w-full" />
                          <div className="flex items-center justify-between text-[11px] text-[var(--ux-text-muted)]">
                            <span className="truncate">{item.name || 'Generated audio / TTS'}</span>
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-red-400 hover:underline shrink-0 ml-2"
                            >
                              Download
                            </a>
                          </div>
                        </div>
                      ),
                    )}
                  </div>
                )}
              </>
            )}

            {/* Web search sources / citations */}
            {((message.sources && message.sources.length > 0) ||
              (message.searchQueries && message.searchQueries.length > 0)) && (
              <div className="pt-1.5 space-y-2">
                {message.searchQueries && message.searchQueries.length > 0 && (
                  <div className="flex items-center gap-1.5 text-[11px] text-[var(--ux-text-muted)]">
                    <Globe className="h-3 w-3 text-sky-400 shrink-0" />
                    <span className="truncate">
                      Searched: {message.searchQueries.slice(0, 3).join(' · ')}
                    </span>
                  </div>
                )}
                {message.sources && message.sources.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {message.sources.slice(0, 8).map((source) => {
                      let domain = ''
                      try {
                        domain = new URL(source.url).hostname.replace(/^www\./, '')
                      } catch {
                        domain = source.url
                      }
                      const shortDate = source.publishedDate
                        ? (() => {
                            const parsed = Date.parse(source.publishedDate)
                            if (Number.isNaN(parsed)) return null
                            return new Date(parsed).toLocaleDateString(undefined, {
                              month: 'short',
                              day: 'numeric',
                            })
                          })()
                        : null
                      return (
                        <a
                          key={source.url}
                          href={source.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ux-border)] bg-[var(--ux-surface)] px-2.5 py-1 text-[11px] text-[var(--ux-text-secondary)] transition hover:border-sky-500/40 hover:bg-sky-500/10 hover:text-[var(--ux-text)] max-w-[270px]"
                          title={
                            source.publishedDate
                              ? `${source.title} (${source.publishedDate.slice(0, 10)})`
                              : source.title
                          }
                        >
                          <span className="truncate font-medium">
                            {source.title && source.title !== source.url ? source.title : domain}
                          </span>
                          {shortDate && (
                            <span className="rounded bg-[var(--ux-bg)]/80 px-1 py-0.5 text-[9px] font-mono text-[var(--ux-text-muted)] shrink-0">
                              {shortDate}
                            </span>
                          )}
                          <ExternalLink className="h-2.5 w-2.5 shrink-0 text-sky-400" />
                        </a>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Assistant footer actions */}
            {!message.isStreaming && !message.error && (
              <div
                className={`flex flex-wrap items-center gap-1 pt-0.5 transition ${
                  isLastAssistant ? 'opacity-100' : 'opacity-70 lg:opacity-0 lg:group-hover:opacity-100'
                }`}
              >
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-[var(--ux-text-muted)] transition hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)] cursor-pointer"
                  title="Copy response"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span className="text-emerald-400">Copied</span>
                    </>
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onRegenerate(message.id)}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-[var(--ux-text-muted)] transition hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)] cursor-pointer"
                  title="Regenerate with active model"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Regenerate</span>
                </button>
                {hasAlternateKey && (
                  <button
                    type="button"
                    onClick={() => onRetryWithNextKey(message.id)}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-[var(--ux-text-muted)] transition hover:bg-red-600/15 hover:text-red-400 cursor-pointer"
                    title="Ask your next API key / AI to answer this turn with full context"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Ask another AI</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onDelete(message.id)}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-[var(--ux-text-muted)] transition hover:bg-rose-500/15 hover:text-rose-400 cursor-pointer"
                  title="Delete message"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
