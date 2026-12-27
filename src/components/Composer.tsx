import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowUp,
  Check,
  ChevronUp,
  FileText,
  Globe,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  MessageSquare,
  Paperclip,
  RefreshCw,
  Square,
  Video,
  Volume2,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react'
import {
  detectGradioSpaceCategory,
  GRADIO_SPACES,
  type GradioSpaceCategory,
  type GradioSpacePreset,
} from '../config/gradioSpaces'
import {
  getProviderPreset,
  getSortedProviderModelIds,
  isModelFree,
} from '../config/providers'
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
  isTemporaryMode?: boolean
  onSend: (content: string, attachments: Attachment[]) => void
  onSelectModel?: (keyId: string, model: string) => void
  onSwitchGradioSpace?: (keyId: string, preset: GradioSpacePreset) => void
  onSwitchGradioCategory?: (category: GradioSpaceCategory) => void
  onSyncModels?: (keyId: string) => Promise<void>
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
  isTemporaryMode = false,
  onSend,
  onSelectModel,
  onSwitchGradioSpace,
  onSwitchGradioCategory,
  onSyncModels,
  onToggleWebSearch,
  onStop,
  onOpenKeyVault,
  onInspectContext,
}: ComposerProps) {
  const resolvedActiveModel = activeModel || activeKey?.defaultModel || ''
  const isGradioMode = activeKey?.providerId === 'gradio'
  const gradioCategory: GradioSpaceCategory = isGradioMode && activeKey
    ? detectGradioSpaceCategory(activeKey.baseUrl, resolvedActiveModel)
    : 'chat'
  const isImageMode = activeKey
    ? isOpenAIImageModel(activeKey.providerId, resolvedActiveModel) ||
      (isGradioMode && gradioCategory === 'image')
    : false
  const isVideoMode = isGradioMode && gradioCategory === 'video'
  const isTtsMode = isGradioMode && gradioCategory === 'tts'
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
  const isTouchDevice =
    typeof window !== 'undefined' &&
    (window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0)
  const [modelMenuOpen, setModelMenuOpen] = useState(false)
  const [gradioMenuTab, setGradioMenuTab] = useState<GradioSpaceCategory>('chat')
  const [customModel, setCustomModel] = useState('')
  const [syncingModels, setSyncingModels] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const modelMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!modelMenuOpen) return
    const handleOutside = (e: MouseEvent) => {
      if (modelMenuRef.current && !modelMenuRef.current.contains(e.target as Node)) {
        setModelMenuOpen(false)
      }
    }
    const handleEsc = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setModelMenuOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleEsc)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleEsc)
    }
  }, [modelMenuOpen])

  const activePreset = activeKey ? getProviderPreset(activeKey.providerId) : null
  const activeKeyModels = activeKey ? getSortedProviderModelIds(activeKey) : []
  const activeModelMeta = activePreset?.models.find((m) => m.id === resolvedActiveModel)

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
    // On phones/touch devices, Enter inserts a newline (like Shift+Enter)
    // and only the Send arrow button submits the query.
    if (isTouchDevice) return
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
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/12 px-3 py-2 text-[11px] leading-snug text-amber-900 dark:text-amber-200">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <span className="break-words">
              <strong className="text-amber-950 dark:text-amber-300">3rd-party Space:</strong> sent to{' '}
              <strong>{activeKey.label}</strong>&apos;s server. Avoid private data.
            </span>
          </div>
          {onSwitchGradioCategory && (
            <div
              className="grid grid-cols-4 sm:flex sm:items-center gap-1 rounded-xl border border-amber-500/30 bg-amber-500/10 dark:bg-black/25 p-0.5 shrink-0 w-full sm:w-auto"
              role="tablist"
              aria-label="HF Gradio Space mode"
            >
              {(
                [
                  { id: 'chat', label: 'Chat', icon: MessageSquare },
                  { id: 'image', label: 'Image', icon: ImageIcon },
                  { id: 'video', label: 'Video', icon: Video },
                  { id: 'tts', label: 'TTS', icon: Volume2 },
                ] as const
              ).map(({ id, label, icon: Icon }) => {
                const active = gradioCategory === id
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => onSwitchGradioCategory(id)}
                    className={`inline-flex items-center justify-center gap-1 rounded-lg px-1.5 sm:px-2 py-1 text-[10px] font-semibold transition cursor-pointer ${
                      active
                        ? 'bg-amber-500 text-slate-950 shadow-xs'
                        : 'text-amber-900 dark:text-amber-200/80 hover:bg-amber-500/15 hover:text-amber-950 dark:hover:text-amber-100'
                    }`}
                  >
                    <Icon className="h-3 w-3 shrink-0" />
                    <span>{label}</span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}
      <div
        className={`rounded-3xl border bg-[var(--ux-surface)] shadow-xl shadow-black/25 transition focus-within:ring-2 ${
          isTemporaryMode
            ? 'border-dashed border-red-500/50 focus-within:border-red-400 focus-within:ring-red-600/20'
            : 'border-[var(--ux-border-strong)] focus-within:border-red-600/50 focus-within:ring-red-600/15'
        }`}
      >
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
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-600/15 text-red-400">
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
          enterKeyHint={isTouchDevice ? 'enter' : 'send'}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={
            activeKey
              ? isImageMode
                ? `Describe the image to generate with ${activeKey.label}…`
                : isVideoMode
                  ? `Describe the video clip to generate with ${activeKey.label}…`
                  : isTtsMode
                    ? `Enter text to speak aloud with ${activeKey.label}…`
                    : isTemporaryMode
                      ? `Temporary chat with ${activeKey.label}… (not saved)`
                      : `Message ${activeKey.label}…`
              : 'Add a free API key to start…'
          }
          className="w-full resize-none bg-transparent px-4 sm:px-5 pt-3.5 sm:pt-4 pb-2.5 text-base sm:text-[0.95rem] leading-relaxed text-[var(--ux-text)] placeholder:text-[var(--ux-text-muted)] focus:outline-none min-h-[52px] max-h-[180px] sm:max-h-[210px]"
        />

        {/* Toolbar */}
        <div className="flex items-center justify-between gap-1.5 sm:gap-2 px-2.5 sm:px-3 pb-2.5 sm:pb-3 pt-1">
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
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
              <Globe className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">
                {webSearchEnabled && externalSearchReady ? searchLabel : 'Search'}
              </span>
            </button>

            <button
              type="button"
              onClick={onInspectContext}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-medium text-[var(--ux-text-muted)] transition hover:bg-[var(--ux-surface-hover)] hover:text-red-400 cursor-pointer"
              title="Inspect or change context handoff mode"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              <span>{HANDOFF_LABELS[handoffMode]}</span>
              {hasMessages && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />}
            </button>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            {activeKey ? (
              <div ref={modelMenuRef} className="relative min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    if (isGradioMode && !modelMenuOpen) {
                      setGradioMenuTab(gradioCategory)
                    }
                    setModelMenuOpen((v) => !v)
                  }}
                  className="inline-flex w-full items-center gap-1.5 rounded-xl bg-[var(--ux-bg)]/80 px-2 sm:px-2.5 py-1.5 text-[11px] font-medium text-[var(--ux-text-secondary)] border border-[var(--ux-border)] transition hover:border-red-600/45 hover:text-[var(--ux-text)] cursor-pointer max-w-[calc(100vw-156px)] sm:max-w-[260px]"
                  title={`Select model for ${activeKey.label}`}
                >
                  <ProviderBadge providerId={activeKey.providerId} size="xs" />
                  <span className="truncate hidden sm:inline font-medium text-[var(--ux-text)]">
                    {activeKey.label}
                  </span>
                  <span className="hidden sm:inline text-[var(--ux-text-muted)]">·</span>
                  <span className="truncate font-mono text-[10.5px] text-[var(--ux-text-muted)]" title={isGradioMode ? activeKey.baseUrl : resolvedActiveModel}>
                    {isGradioMode
                      ? activeKey.baseUrl
                          .trim()
                          .replace(/^https?:\/\/(huggingface\.co\/spaces\/)?/i, '')
                          .replace(/\.hf\.space\/?$/i, '')
                          .replace(/\/+$/, '') || resolvedActiveModel
                      : activeModelMeta?.label || resolvedActiveModel}
                  </span>
                  {isGradioMode && (
                    <span
                      className={`hidden sm:inline rounded px-1 py-0.5 text-[8.5px] font-semibold uppercase shrink-0 ${
                        activeKey.apiKey.trim()
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : 'bg-slate-500/15 text-[var(--ux-text-muted)]'
                      }`}
                    >
                      {activeKey.apiKey.trim() ? 'Token' : 'Anon'}
                    </span>
                  )}
                  <ChevronUp
                    className={`h-3 w-3 shrink-0 text-[var(--ux-text-muted)] transition-transform ${
                      modelMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {modelMenuOpen && activePreset && (
                  <>
                    <div
                      className="fixed inset-0 z-40 bg-black/40 sm:hidden"
                      onClick={() => setModelMenuOpen(false)}
                    />
                    <div className="fixed inset-x-3 bottom-[calc(5.2rem+env(safe-area-inset-bottom))] z-50 sm:absolute sm:inset-x-auto sm:bottom-[calc(100%+10px)] sm:right-0 sm:w-[320px] max-h-[65dvh] flex flex-col overflow-hidden rounded-2xl border border-[var(--ux-border-strong)] bg-white dark:bg-[var(--ux-surface-elevated)] shadow-2xl shadow-black/45 ultrax-animate-in">
                    {/* Popover header */}
                    <div className="flex items-center justify-between gap-2 border-b border-[var(--ux-border)] px-3 py-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <ProviderBadge providerId={activeKey.providerId} size="xs" />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-[var(--ux-text)]">
                            {activeKey.label}
                          </div>
                          <div className="text-[10px] text-[var(--ux-text-muted)]">
                            {isGradioMode
                              ? `Choose Space (${GRADIO_SPACES.length})`
                              : `${activePreset.shortName} models (${activeKeyModels.length})`}
                          </div>
                        </div>
                      </div>
                      {onSyncModels && (
                        <button
                          type="button"
                          onClick={async () => {
                            setSyncingModels(true)
                            try {
                              await onSyncModels(activeKey.id)
                            } finally {
                              setSyncingModels(false)
                            }
                          }}
                          disabled={syncingModels}
                          className="rounded-lg p-1.5 text-[var(--ux-text-muted)] transition hover:bg-[var(--ux-surface-hover)] hover:text-red-400 cursor-pointer disabled:opacity-50"
                          title={`Sync live models from ${activePreset.shortName}`}
                        >
                          {syncingModels ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="h-3.5 w-3.5" />
                          )}
                        </button>
                      )}
                    </div>

                    {/* Categorized HF Gradio Spaces or standard model list */}
                    {isGradioMode && onSwitchGradioSpace ? (
                      <div className="min-h-0 flex-1 flex flex-col p-2 space-y-2 overflow-hidden">
                        <div className="grid grid-cols-4 gap-1">
                          {(
                            [
                              { id: 'chat', label: 'Chat', icon: MessageSquare },
                              { id: 'image', label: 'Image', icon: ImageIcon },
                              { id: 'video', label: 'Video', icon: Video },
                              { id: 'tts', label: 'TTS', icon: Volume2 },
                            ] as const
                          ).map(({ id, label, icon: Icon }) => {
                            const count = GRADIO_SPACES.filter((s) => s.category === id).length
                            const tabActive = gradioMenuTab === id
                            return (
                              <button
                                key={id}
                                type="button"
                                onClick={() => setGradioMenuTab(id)}
                                className={`flex flex-col items-center justify-center rounded-lg py-1 text-[10px] font-semibold transition cursor-pointer ${
                                  tabActive
                                    ? 'bg-amber-500 text-slate-950'
                                    : 'bg-[var(--ux-bg)] text-[var(--ux-text-secondary)] hover:bg-[var(--ux-surface-hover)]'
                                }`}
                              >
                                <span className="inline-flex items-center gap-1">
                                  <Icon className="h-2.5 w-2.5" />
                                  {label}
                                </span>
                                <span className={`text-[9px] ${tabActive ? 'opacity-75' : 'text-[var(--ux-text-muted)]'}`}>
                                  {count}
                                </span>
                              </button>
                            )
                          })}
                        </div>
                        <div className="max-h-[220px] overflow-y-auto space-y-0.5 pr-0.5">
                          {GRADIO_SPACES.filter((s) => s.category === gradioMenuTab).map((space) => {
                            const isSelected =
                              activeKey.baseUrl.trim().toLowerCase() === space.space.toLowerCase()
                            return (
                              <button
                                key={space.space}
                                type="button"
                                onClick={() => {
                                  onSwitchGradioSpace(activeKey.id, space)
                                  setModelMenuOpen(false)
                                }}
                                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left transition cursor-pointer ${
                                  isSelected
                                    ? 'bg-amber-500/20 text-[var(--ux-text)] font-medium'
                                    : 'text-[var(--ux-text-secondary)] hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)]'
                                }`}
                              >
                                <div className="min-w-0 flex-1 pr-2">
                                  <div className="truncate text-[11.5px]">{space.label}</div>
                                  <div className="truncate font-mono text-[9.5px] text-[var(--ux-text-muted)]">
                                    {space.space}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <span
                                    className={`rounded px-1 py-0.5 text-[9px] font-semibold uppercase ${
                                      space.hw === 'GPU'
                                        ? 'bg-red-600/15 text-red-400'
                                        : 'bg-slate-500/15 text-slate-400'
                                    }`}
                                  >
                                    {space.hw}
                                  </span>
                                  {isSelected && <Check className="h-3.5 w-3.5 text-amber-400" />}
                                </div>
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="max-h-[240px] overflow-y-auto p-1.5 space-y-0.5">
                          {activeKeyModels.map((modelId) => {
                            const meta = activePreset.models.find((m) => m.id === modelId)
                            const modelIsFree = isModelFree(activeKey.providerId, modelId)
                            const isSelected = resolvedActiveModel === modelId
                            return (
                              <button
                                key={modelId}
                                type="button"
                                onClick={() => {
                                  onSelectModel?.(activeKey.id, modelId)
                                  setModelMenuOpen(false)
                                }}
                                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left transition cursor-pointer ${
                                  isSelected
                                    ? 'bg-red-600/20 text-[var(--ux-text)] font-medium'
                                    : 'text-[var(--ux-text-secondary)] hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)]'
                                }`}
                              >
                                <div className="min-w-0 flex-1 pr-2">
                                  <div className="truncate text-[11.5px]">
                                    {meta?.label || modelId}
                                  </div>
                                  {meta && (
                                    <div className="truncate font-mono text-[9.5px] text-[var(--ux-text-muted)]">
                                      {modelId}
                                    </div>
                                  )}
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  {meta?.image && (
                                    <span className="rounded bg-fuchsia-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-fuchsia-400">
                                      Image
                                    </span>
                                  )}
                                  {meta?.reasoning && (
                                    <span className="rounded bg-red-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-red-400">
                                      Think
                                    </span>
                                  )}
                                  {modelIsFree && (
                                    <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-emerald-400">
                                      Free
                                    </span>
                                  )}
                                  {isSelected && <Check className="h-3.5 w-3.5 text-red-400" />}
                                </div>
                              </button>
                            )
                          })}
                        </div>

                        {onSelectModel && (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault()
                              const trimmed = customModel.trim()
                              if (!trimmed) return
                              onSelectModel(activeKey.id, trimmed)
                              setCustomModel('')
                              setModelMenuOpen(false)
                            }}
                            className="flex items-center gap-1.5 border-t border-[var(--ux-border)] p-2"
                          >
                            <input
                              type="text"
                              value={customModel}
                              onChange={(e) => setCustomModel(e.target.value)}
                              placeholder="Custom model ID…"
                              className="flex-1 min-w-0 rounded-lg border border-[var(--ux-border)] bg-[var(--ux-bg)] px-2.5 py-1 text-base sm:text-[11px] font-mono text-[var(--ux-text)] placeholder:text-[var(--ux-text-muted)] focus:border-red-600 focus:outline-none"
                            />
                            <button
                              type="submit"
                              disabled={!customModel.trim()}
                              className="rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-medium text-white transition hover:bg-red-700 disabled:opacity-40 cursor-pointer shrink-0"
                            >
                              Use
                            </button>
                          </form>
                        )}
                      </>
                    )}
                    </div>
                  </>
                )}
              </div>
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
                    ? 'ultrax-gradient-bg text-white shadow-md shadow-red-600/25 hover:brightness-110'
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
