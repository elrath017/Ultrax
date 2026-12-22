import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowUp,
  FileText,
  Globe,
  KeyRound,
  Paperclip,
  Square,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react'
import { isOpenAIImageModel, supportsNativeWebSearch } from '../lib/aiClient'
import { formatFileSize, generateId } from '../lib/id'
import { hasExternalSearchKey } from '../lib/webSearch'
import type { ApiKeyProfile, Attachment, HandoffMode, WebSearchConfig } from '../types/chat'
import { ProviderBadge } from './ProviderBadge'

interface ComposerProps {
  activeKey: ApiKeyProfile | null
  activeModel: string
  handoffMode: HandoffMode
  searchConfig: WebSearchConfig
  webSearchEnabled: boolean
  isGenerating: boolean
  hasMessages: boolean
  onSend: (content: string, attachments: Attachment[]) => void
  onToggleWebSearch: () => void
  onStop: () => void
  onOpenKeyVault: () => void
  onInspectContext: () => void
}

const HANDOFF_LABELS: Record<HandoffMode, string> = {
  full: 'Full history',
  hybrid: 'Summary + recent',
  recent: 'Recent window',
}

export function Composer({
  activeKey,
  activeModel,
  handoffMode,
  searchConfig,
  webSearchEnabled,
  isGenerating,
  hasMessages,
  onSend,
  onToggleWebSearch,
  onStop,
  onOpenKeyVault,
  onInspectContext,
}: ComposerProps) {
  const resolvedActiveModel = activeModel || activeKey?.defaultModel || ''
  const isImageMode = activeKey
    ? isOpenAIImageModel(activeKey.providerId, resolvedActiveModel)
    : false
  const nativeSearchSupported = supportsNativeWebSearch(
    activeKey,
    resolvedActiveModel,
  )
  const externalSearchReady =
    searchConfig.provider !== 'native' && hasExternalSearchKey(searchConfig)
  const searchSupported = externalSearchReady || nativeSearchSupported
  const searchLabel = externalSearchReady
    ? searchConfig.provider === 'exa' && searchConfig.exaApiKey.trim()
      ? 'Exa'
      : searchConfig.tavilyApiKey.trim()
        ? 'Tavily'
        : 'Exa'
    : 'Search'
  const [text, setText] = useState('')
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 210)}px`
  }, [text])

  const handleSubmit = () => {
    if (isGenerating) return
    const trimmed = text.trim()
    if (!trimmed && attachments.length === 0) return
    if (!activeKey) {
      onOpenKeyVault()
      return
    }
    onSend(trimmed, attachments)
    setText('')
    setAttachments([])
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
    }
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSubmit()
    }
  }

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (files.length === 0) return

    const nextAttachments: Attachment[] = []
    for (const file of files.slice(0, 6)) {
      if (file.size > 4 * 1024 * 1024) continue
      if (file.type.startsWith('image/')) {
        const dataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader()
          reader.onload = () => resolve(String(reader.result || ''))
          reader.readAsDataURL(file)
        })
        if (dataUrl) {
          nextAttachments.push({
            id: generateId('att'),
            name: file.name,
            mimeType: file.type,
            size: file.size,
            kind: 'image',
            data: dataUrl,
          })
        }
      } else {
        const content = await file.text()
        nextAttachments.push({
          id: generateId('att'),
          name: file.name,
          mimeType: file.type || 'text/plain',
          size: file.size,
          kind: 'text',
          data: content,
        })
      }
    }
    setAttachments((prev) => [...prev, ...nextAttachments])
  }

  const canSend = Boolean(activeKey && (text.trim() || attachments.length > 0))

  return (
    <div className="mx-auto w-full max-w-3xl px-2.5 sm:px-6 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-1.5 sm:pt-2 space-y-2">
      {activeKey?.providerId === 'gradio' && (
        <div className="flex items-start gap-2 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] leading-snug text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
          <span>
            <strong className="text-amber-300">Third-party public Space:</strong> messages &amp;
            handoff history are sent to <strong>{activeKey.label}</strong>&apos;s owner server and
            may be logged. Do not share personal or sensitive data.
          </span>
        </div>
      )}
      <div className="rounded-3xl border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] shadow-xl shadow-black/15 transition focus-within:border-indigo-500/50 focus-within:ring-2 focus-within:ring-indigo-500/15">
        {/* Pending attachments strip */}
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 px-4 pt-3 pb-1">
            {attachments.map((att) => (
              <div
                key={att.id}
                className="relative flex items-center gap-2 rounded-xl border border-[var(--ux-border)] bg-[var(--ux-bg)] p-1.5 pr-7"
              >
                {att.kind === 'image' ? (
                  <img
                    src={att.data}
                    alt={att.name}
                    className="h-9 w-9 rounded-lg object-cover"
                  />
                ) : (
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400">
                    <FileText className="h-4 w-4" />
                  </div>
                )}
                <div className="max-w-[140px]">
                  <div className="truncate text-xs font-medium text-[var(--ux-text)]">
                    {att.name}
                  </div>
                  <div className="text-[10px] text-[var(--ux-text-muted)]">
                    {formatFileSize(att.size)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                  className="absolute right-1.5 top-1.5 rounded-full p-0.5 text-[var(--ux-text-muted)] hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Textarea */}
        <textarea
          ref={textareaRef}
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={
            activeKey
              ? isImageMode
                ? `Describe the image to generate with ${activeKey.label}…`
                : `Message ${activeKey.label}…`
              : 'Add a free API key to start…'
          }
          className="w-full resize-none bg-transparent px-4 sm:px-5 pt-3.5 sm:pt-4 pb-2.5 text-base sm:text-[0.95rem] leading-relaxed text-[var(--ux-text)] placeholder:text-[var(--ux-text-muted)] focus:outline-none min-h-[52px] max-h-[180px] sm:max-h-[210px]"
        />

        {/* Toolbar */}
        <div className="flex items-center justify-between gap-2 px-3 pb-3 pt-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,.txt,.md,.json,.csv,.js,.ts,.tsx,.jsx,.py,.java,.c,.cpp,.h,.go,.rs,.html,.css,.sql,.yaml,.yml,.xml,.log"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex h-8 w-8 items-center justify-center rounded-xl text-[var(--ux-text-muted)] transition hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)] cursor-pointer shrink-0"
              title="Attach image, code, or text file"
            >
              <Paperclip className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={onToggleWebSearch}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium transition cursor-pointer shrink-0 ${
                webSearchEnabled && searchSupported
                  ? 'border-sky-500/45 bg-sky-500/15 text-sky-400'
                  : webSearchEnabled && !searchSupported
                    ? 'border-amber-500/40 bg-amber-500/10 text-amber-400'
                    : 'border-transparent text-[var(--ux-text-muted)] hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)]'
              }`}
              title={
                externalSearchReady
                  ? `Toggle live web search via ${searchLabel} (works with every model)`
                  : nativeSearchSupported
                    ? activeKey?.providerId === 'gemini'
                      ? 'Toggle native Google Search grounding (requires billing-linked Gemini key) — or add free Tavily/Exa in Settings'
                      : 'Toggle live Browser Search (Groq GPT-OSS)'
                    : 'Add a free Tavily or Exa key in Settings → Web Search to search with any model'
              }
            >
              <Globe className="h-3.5 w-3.5" />
              <span className="hidden xs:inline sm:inline">
                {webSearchEnabled && externalSearchReady ? searchLabel : 'Search'}
              </span>
            </button>

            <button
              type="button"
              onClick={onInspectContext}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-medium text-[var(--ux-text-muted)] transition hover:bg-[var(--ux-surface-hover)] hover:text-indigo-400 cursor-pointer"
              title="Inspect or change context handoff mode"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              <span>{HANDOFF_LABELS[handoffMode]}</span>
              {hasMessages && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />}
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeKey ? (
              <span className="hidden md:inline-flex items-center gap-1.5 rounded-lg bg-[var(--ux-bg)]/80 px-2 py-1 text-[11px] text-[var(--ux-text-muted)] border border-[var(--ux-border)] max-w-[190px]">
                <ProviderBadge providerId={activeKey.providerId} size="xs" />
                <span className="truncate">{activeKey.label}</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={onOpenKeyVault}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/15 px-2.5 py-1.5 text-xs font-medium text-amber-400 hover:bg-amber-500/25 cursor-pointer"
              >
                <KeyRound className="h-3.5 w-3.5" />
                Add key
              </button>
            )}

            {isGenerating ? (
              <button
                type="button"
                onClick={onStop}
                className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[var(--ux-text)] text-[var(--ux-bg)] shadow-sm transition hover:opacity-90 cursor-pointer"
                title="Stop generating"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmit}
                disabled={!canSend && Boolean(activeKey)}
                className={`flex h-9 w-9 items-center justify-center rounded-2xl transition cursor-pointer ${
                  canSend
                    ? 'ultrax-gradient-bg text-white shadow-md shadow-indigo-500/25 hover:brightness-110'
                    : 'bg-[var(--ux-surface-hover)] text-[var(--ux-text-muted)] cursor-not-allowed opacity-60'
                }`}
                title="Send message (Enter)"
              >
                <ArrowUp className="h-4.5 w-4.5 stroke-[2.5]" />
              </button>
            )}
          </div>
        </div>
      </div>

      <p className="mt-1.5 sm:mt-2 hidden sm:block text-center text-[11px] text-[var(--ux-text-muted)]">
        API keys stay locally in your browser · Switching keys seamlessly carries over the full conversation context
      </p>
    </div>
  )
}
