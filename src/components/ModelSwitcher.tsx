import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  MessageSquare,
  Pin,
  Plus,
  RefreshCw,
  ShieldOff,
  Sparkles,
  Video,
  Volume2,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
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
import type { ApiKeyProfile } from '../types/chat'
import { ProviderBadge } from './ProviderBadge'

interface ModelSwitcherProps {
  keyProfiles: ApiKeyProfile[]
  activeKeyId: string | null
  activeModel: string
  hasMessages: boolean
  onSelect: (keyId: string, model: string) => void
  onSwitchGradioSpace?: (keyId: string, preset: GradioSpacePreset) => void
  onSyncModels: (keyId: string) => Promise<void>
  onTogglePinKey: (keyId: string) => void
  onMoveKey?: (keyId: string, direction: 'up' | 'down') => void
  onOpenKeyVault: () => void
}

export function ModelSwitcher({
  keyProfiles,
  activeKeyId,
  activeModel,
  hasMessages,
  onSelect,
  onSwitchGradioSpace,
  onSyncModels,
  onTogglePinKey,
  onMoveKey,
  onOpenKeyVault,
}: ModelSwitcherProps) {
  const [open, setOpen] = useState(false)
  const [expandedKeyId, setExpandedKeyId] = useState<string | null>(null)
  const [gradioTab, setGradioTab] = useState<GradioSpaceCategory>('chat')
  const [customModelInput, setCustomModelInput] = useState('')
  const [syncingKeyId, setSyncingKeyId] = useState<string | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  const enabledKeys = keyProfiles
    .filter((k) => k.enabled)
    .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)))
  const activeKey = enabledKeys.find((k) => k.id === activeKeyId) ?? enabledKeys[0] ?? null
  const displayModel = activeModel || activeKey?.defaultModel || ''

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
        setExpandedKeyId(null)
      }
    }
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        setExpandedKeyId(null)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [])

  return (
    <div ref={containerRef} className="relative min-w-0 flex-1 sm:flex-initial">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => {
            const next = !v
            if (!next) setExpandedKeyId(null)
            return next
          })
        }}
        className="group flex w-full sm:w-auto items-center gap-1.5 sm:gap-2 rounded-xl border border-[var(--ux-border)] bg-[var(--ux-surface)] px-2 sm:px-3 py-1.5 text-left transition hover:border-[var(--ux-border-strong)] hover:bg-[var(--ux-surface-hover)] cursor-pointer max-w-full sm:max-w-[380px]"
      >
        {activeKey ? (
          <>
            <ProviderBadge providerId={activeKey.providerId} size="xs" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-[13px] font-semibold text-[var(--ux-text)]">
                  {activeKey.label}
                </span>
                <span className="hidden sm:inline text-[var(--ux-text-muted)]">·</span>
                <span className="hidden sm:inline truncate text-[12px] text-[var(--ux-text-muted)] font-mono">
                  {activeKey.providerId === 'gradio'
                    ? activeKey.baseUrl.replace(/^https?:\/\/|\.hf\.space\/?$/g, '') || displayModel
                    : displayModel}
                </span>
                {activeKey.providerId === 'gradio' && (
                  <span
                    className={`hidden md:inline rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase shrink-0 ${
                      activeKey.apiKey.trim()
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : 'bg-slate-500/15 text-[var(--ux-text-muted)]'
                    }`}
                  >
                    {activeKey.apiKey.trim() ? 'Token' : 'Anon'}
                  </span>
                )}
              </div>
            </div>
          </>
        ) : (
          <>
            <KeyRound className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            <span className="text-[13px] font-medium text-[var(--ux-text)]">Add API Key</span>
          </>
        )}
        <ChevronDown
          className={`h-3.5 w-3.5 text-[var(--ux-text-muted)] transition-transform shrink-0 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/40 sm:hidden"
            onClick={() => {
              setOpen(false)
              setExpandedKeyId(null)
            }}
          />
          <div className="fixed inset-x-3 top-[calc(3.5rem+env(safe-area-inset-top)+0.5rem)] z-50 sm:absolute sm:inset-x-auto sm:left-0 sm:top-[calc(100%+8px)] sm:w-[390px] max-h-[calc(100dvh-5.5rem)] flex flex-col overflow-hidden rounded-2xl border border-[var(--ux-border-strong)] bg-white dark:bg-[var(--ux-surface-elevated)] shadow-2xl shadow-black/50 ultrax-animate-in">
          <div className="border-b border-[var(--ux-border)] px-3.5 py-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--ux-text-muted)]">
                Switch API Key &amp; Model
              </span>
              {hasMessages && (
                <span className="inline-flex items-center gap-1 rounded-full bg-red-600/15 px-2 py-0.5 text-[10px] font-medium text-red-400">
                  <ArrowLeftRight className="h-2.5 w-2.5" />
                  Context transfers
                </span>
              )}
            </div>
          </div>

          <div className="min-h-0 flex-1 max-h-[55dvh] sm:max-h-[360px] overflow-y-auto p-2 space-y-2">
            {enabledKeys.length === 0 ? (
              <div className="px-3 py-6 text-center">
                <div className="mx-auto mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-red-600/15 text-red-400">
                  <Sparkles className="h-5 w-5" />
                </div>
                <p className="text-sm font-medium text-[var(--ux-text)]">No API keys added yet</p>
                <p className="mt-1 text-xs text-[var(--ux-text-muted)]">
                  Add free keys from Gemini, Groq, OpenRouter, Cerebras, or Mistral.
                </p>
              </div>
            ) : (
              enabledKeys.map((keyProfile, keyIdx) => {
                const preset = getProviderPreset(keyProfile.providerId)
                const isActiveKey = activeKey?.id === keyProfile.id
                const isDropdownOpen = expandedKeyId === keyProfile.id
                const canMoveUp =
                  keyIdx > 0 &&
                  Boolean(enabledKeys[keyIdx - 1].pinned) === Boolean(keyProfile.pinned)
                const canMoveDown =
                  keyIdx < enabledKeys.length - 1 &&
                  Boolean(enabledKeys[keyIdx + 1].pinned) === Boolean(keyProfile.pinned)
                const modelIds = getSortedProviderModelIds(keyProfile)

                const currentKeyModel = isActiveKey ? displayModel : keyProfile.defaultModel
                const currentModelMeta = preset.models.find((m) => m.id === currentKeyModel)
                const currentModelIsFree = isModelFree(keyProfile.providerId, currentKeyModel)
                const isGradio = keyProfile.providerId === 'gradio'
                const keyGradioCat = isGradio
                  ? detectGradioSpaceCategory(keyProfile.baseUrl, currentKeyModel)
                  : 'chat'
                const gradioModeLabels: Record<GradioSpaceCategory, string> = {
                  chat: 'Chat',
                  image: 'Image',
                  video: 'Video',
                  tts: 'TTS',
                }
                const gradioModeBadgeClass: Record<GradioSpaceCategory, string> = {
                  chat: 'bg-sky-500/15 text-sky-400',
                  image: 'bg-fuchsia-500/15 text-fuchsia-400',
                  video: 'bg-amber-500/15 text-amber-400',
                  tts: 'bg-emerald-500/15 text-emerald-400',
                }

                return (
                  <div
                    key={keyProfile.id}
                    className={`rounded-xl border p-2.5 transition space-y-2 ${
                      isActiveKey
                        ? 'border-red-600/45 bg-red-600/[0.06]'
                        : 'border-[var(--ux-border)] bg-[var(--ux-bg)]/45 hover:border-[var(--ux-border-strong)]'
                    }`}
                  >
                    {/* Key header row — click to activate key with its current default model */}
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onSelect(keyProfile.id, currentKeyModel)
                          setOpen(false)
                          setExpandedKeyId(null)
                        }}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                        title={`Switch to ${keyProfile.label} (${preset.name})`}
                      >
                        <ProviderBadge providerId={keyProfile.providerId} size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {keyProfile.pinned && (
                              <Pin className="h-2.5 w-2.5 text-red-400 fill-red-400 shrink-0" />
                            )}
                            <span className="truncate text-xs font-semibold text-[var(--ux-text)]">
                              {keyProfile.label}
                            </span>
                            {isGradio && enabledKeys.filter((k) => k.providerId === 'gradio').length > 1 && (
                              <span className="rounded bg-[var(--ux-surface-hover)] px-1 py-0.2 text-[9px] font-mono font-semibold text-[var(--ux-text-muted)] shrink-0">
                                #{enabledKeys.filter((k) => k.providerId === 'gradio').findIndex((k) => k.id === keyProfile.id) + 1}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1 text-[10px] text-[var(--ux-text-muted)] mt-0.5">
                            <span className="truncate">{preset.shortName}</span>
                            {isGradio && (
                              <>
                                <span
                                  className={`rounded-full px-1.5 py-0.5 text-[8.5px] font-semibold uppercase shrink-0 ${gradioModeBadgeClass[keyGradioCat]}`}
                                >
                                  {gradioModeLabels[keyGradioCat]}
                                </span>
                                <span
                                  className={`rounded-full px-1.5 py-0.5 text-[8.5px] font-semibold shrink-0 ${
                                    keyProfile.apiKey.trim()
                                      ? 'bg-emerald-500/15 text-emerald-400'
                                      : 'bg-slate-500/15 text-[var(--ux-text-muted)]'
                                  }`}
                                  title={
                                    keyProfile.apiKey.trim()
                                      ? 'Tries anonymous first, falls back to your HF token if quota is full'
                                      : 'Anonymous mode (no HF token)'
                                  }
                                >
                                  {keyProfile.apiKey.trim() ? 'HF Token' : 'Anon'}
                                </span>
                              </>
                            )}
                            {keyProfile.providerId === 'gradio' && (
                              <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[8.5px] font-semibold uppercase text-amber-400 shrink-0">
                                3rd-party
                              </span>
                            )}
                            {(keyProfile.uncensored ||
                              keyProfile.providerId === 'gradio' ||
                              keyProfile.providerId === 'inferway') && (
                              <span
                                className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[8.5px] font-semibold uppercase text-amber-400 shrink-0"
                                title="Uncensored — Gemini Decision 2 bypassed"
                              >
                                <ShieldOff className="h-2.5 w-2.5" />
                                <span className="hidden sm:inline">Uncensored</span>
                              </span>
                            )}
                            {isActiveKey && (
                              <span className="rounded-full bg-red-600/20 px-1.5 py-0.5 text-[8.5px] font-semibold uppercase text-red-400 shrink-0">
                                Active
                              </span>
                            )}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-0.5 shrink-0">
                        {onMoveKey && enabledKeys.length > 1 && (
                          <>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                onMoveKey(keyProfile.id, 'up')
                              }}
                              disabled={!canMoveUp}
                              className="rounded-md p-1 text-[var(--ux-text-muted)] transition hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)] disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer"
                              title="Move up"
                              aria-label={`Move ${keyProfile.label} up`}
                            >
                              <ChevronUp className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                onMoveKey(keyProfile.id, 'down')
                              }}
                              disabled={!canMoveDown}
                              className="rounded-md p-1 text-[var(--ux-text-muted)] transition hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)] disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer"
                              title="Move down"
                              aria-label={`Move ${keyProfile.label} down`}
                            >
                              <ChevronDown className="h-3 w-3" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            onTogglePinKey(keyProfile.id)
                          }}
                          className={`rounded-md p-1 transition cursor-pointer ${
                            keyProfile.pinned
                              ? 'text-red-400 hover:bg-red-600/15'
                              : 'text-[var(--ux-text-muted)] hover:bg-[var(--ux-surface-hover)] hover:text-red-400'
                          }`}
                          title={keyProfile.pinned ? 'Unpin key' : 'Pin key to top'}
                        >
                          <Pin className={`h-3 w-3 ${keyProfile.pinned ? 'fill-current' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation()
                            setSyncingKeyId(keyProfile.id)
                            try {
                              await onSyncModels(keyProfile.id)
                            } finally {
                              setSyncingKeyId(null)
                            }
                          }}
                          disabled={syncingKeyId === keyProfile.id}
                          className="rounded-md p-1 text-[var(--ux-text-muted)] transition hover:bg-[var(--ux-surface-hover)] hover:text-red-400 cursor-pointer disabled:opacity-50"
                          title={`Sync live models from ${preset.shortName}`}
                        >
                          {syncingKeyId === keyProfile.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <RefreshCw className="h-3 w-3" />
                          )}
                        </button>
                        {keyProfile.lastStatus === 'rate_limited' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-400">
                            <AlertTriangle className="h-2.5 w-2.5" />
                            429
                          </span>
                        ) : keyProfile.lastStatus === 'ok' ? (
                          <span className="h-2 w-2 rounded-full bg-emerald-400" title="Connected" />
                        ) : keyProfile.lastStatus === 'error' ? (
                          <span className="h-2 w-2 rounded-full bg-rose-400" title="Error" />
                        ) : null}
                      </div>
                    </div>

                    {/* Compact model / Gradio Space dropdown trigger */}
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => {
                          if (isGradio && expandedKeyId !== keyProfile.id) {
                            setGradioTab(keyGradioCat)
                          }
                          setExpandedKeyId((prev) =>
                            prev === keyProfile.id ? null : keyProfile.id,
                          )
                        }}
                        title={isGradio ? keyProfile.baseUrl : undefined}
                        className="flex w-full items-center justify-between gap-2 rounded-lg border border-[var(--ux-border)] bg-[var(--ux-surface)] px-2.5 py-1.5 text-left text-xs transition hover:border-red-600/40 cursor-pointer"
                      >
                        <div className="min-w-0 flex-1 flex items-center gap-1.5">
                          {isGradio ? (() => {
                            const cleaned = keyProfile.baseUrl
                              .trim()
                              .replace(/^https?:\/\/(huggingface\.co\/spaces\/)?/i, '')
                              .replace(/\.hf\.space\/?$/i, '')
                              .replace(/\/+$/, '')
                            const slashIdx = cleaned.indexOf('/')
                            if (slashIdx > 0) {
                              const owner = cleaned.slice(0, slashIdx)
                              const slug = cleaned.slice(slashIdx + 1)
                              return (
                                <span className="truncate font-mono text-[11px] text-[var(--ux-text)]">
                                  <span className="font-semibold text-red-400">{owner}</span>
                                  <span className="text-[var(--ux-text-muted)]">/</span>
                                  <span>{slug}</span>
                                </span>
                              )
                            }
                            return (
                              <span className="truncate font-mono text-[11px] text-[var(--ux-text)]">
                                {cleaned || currentKeyModel}
                              </span>
                            )
                          })() : (
                            <span className="truncate font-mono text-[11px] text-[var(--ux-text)]">
                              {currentModelMeta?.label || currentKeyModel}
                            </span>
                          )}
                          <span className="text-[10px] text-[var(--ux-text-muted)] shrink-0">
                            ({isGradio ? GRADIO_SPACES.length : modelIds.length})
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {isGradio && (
                            <span
                              className={`rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase ${gradioModeBadgeClass[keyGradioCat]}`}
                            >
                              {gradioModeLabels[keyGradioCat]}
                            </span>
                          )}
                          {currentModelMeta?.image && (
                            <span className="rounded bg-fuchsia-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-fuchsia-400">
                              Image
                            </span>
                          )}
                          {!isGradio && currentModelIsFree && (
                            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-emerald-400">
                              Free
                            </span>
                          )}
                          <ChevronDown
                            className={`h-3.5 w-3.5 text-[var(--ux-text-muted)] transition-transform ${
                              isDropdownOpen ? 'rotate-180' : ''
                            }`}
                          />
                        </div>
                      </button>

                      {/* Expandable list of models or categorized HF Gradio Spaces */}
                      {isDropdownOpen && isGradio && onSwitchGradioSpace && (
                        <div className="mt-1.5 rounded-lg border border-[var(--ux-border-strong)] bg-[var(--ux-bg)] p-1.5 space-y-1.5">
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
                              const tabActive = gradioTab === id
                              return (
                                <button
                                  key={id}
                                  type="button"
                                  onClick={() => setGradioTab(id)}
                                  className={`flex flex-col items-center justify-center rounded-md py-1 text-[10px] font-semibold transition cursor-pointer ${
                                    tabActive
                                      ? 'bg-amber-500 text-slate-950'
                                      : 'bg-[var(--ux-surface)] text-[var(--ux-text-secondary)] hover:bg-[var(--ux-surface-hover)]'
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
                          <div className="max-h-[190px] overflow-y-auto space-y-0.5 pr-0.5">
                            {GRADIO_SPACES.filter((s) => s.category === gradioTab).map((space) => {
                              const isSelected =
                                keyProfile.baseUrl.trim().toLowerCase() ===
                                space.space.toLowerCase()
                              return (
                                <button
                                  key={space.space}
                                  type="button"
                                  onClick={() => {
                                    onSwitchGradioSpace(keyProfile.id, space)
                                    setExpandedKeyId(null)
                                    setOpen(false)
                                  }}
                                  className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs transition cursor-pointer ${
                                    isSelected
                                      ? 'bg-amber-500/20 text-[var(--ux-text)] font-medium'
                                      : 'text-[var(--ux-text-secondary)] hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)]'
                                  }`}
                                >
                                  <div className="min-w-0 flex-1 pr-2">
                                    <div className="truncate text-[11px]">{space.label}</div>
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
                                    {isSelected && <Check className="h-3 w-3 text-amber-400" />}
                                  </div>
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      )}

                      {isDropdownOpen && (!isGradio || !onSwitchGradioSpace) && (
                        <div className="mt-1.5 max-h-[190px] overflow-y-auto rounded-lg border border-[var(--ux-border-strong)] bg-[var(--ux-bg)] p-1 space-y-0.5">
                          {modelIds.map((modelId) => {
                            const presetMeta = preset.models.find((m) => m.id === modelId)
                            const modelIsFree = isModelFree(keyProfile.providerId, modelId)
                            const isSelected = isActiveKey && displayModel === modelId
                            return (
                              <button
                                key={modelId}
                                type="button"
                                onClick={() => {
                                  onSelect(keyProfile.id, modelId)
                                  setExpandedKeyId(null)
                                  setOpen(false)
                                }}
                                className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs transition cursor-pointer ${
                                  isSelected
                                    ? 'bg-red-600/20 text-[var(--ux-text)] font-medium'
                                    : 'text-[var(--ux-text-secondary)] hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)]'
                                }`}
                              >
                                <div className="min-w-0 flex-1 pr-2">
                                  <div className="truncate text-[11px]">
                                    {presetMeta?.label || modelId}
                                  </div>
                                  {presetMeta && (
                                    <div className="truncate font-mono text-[10px] text-[var(--ux-text-muted)]">
                                      {modelId}
                                    </div>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {presetMeta?.image && (
                                    <span className="rounded bg-fuchsia-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-fuchsia-400">
                                      Image
                                    </span>
                                  )}
                                  {presetMeta?.reasoning && (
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
                      )}
                    </div>
                  </div>
                )
              })
            )}
          </div>

          {activeKey && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const trimmed = customModelInput.trim()
                if (!trimmed) return
                onSelect(activeKey.id, trimmed)
                setCustomModelInput('')
                setExpandedKeyId(null)
                setOpen(false)
              }}
              className="border-t border-[var(--ux-border)] px-3 py-2 flex items-center gap-2"
            >
              <input
                type="text"
                value={customModelInput}
                onChange={(e) => setCustomModelInput(e.target.value)}
                placeholder={`Custom model ID for ${activeKey.label}…`}
                className="flex-1 min-w-0 rounded-lg border border-[var(--ux-border)] bg-[var(--ux-bg)] px-2.5 py-1.5 text-base sm:text-xs font-mono text-[var(--ux-text)] placeholder:text-[var(--ux-text-muted)] focus:border-red-600 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!customModelInput.trim()}
                className="rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-medium text-white transition hover:bg-red-700 disabled:opacity-40 cursor-pointer shrink-0"
              >
                Use
              </button>
            </form>
          )}

          <div className="border-t border-[var(--ux-border)] p-2">
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                setExpandedKeyId(null)
                onOpenKeyVault()
              }}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--ux-surface-hover)] px-3 py-2 text-xs font-semibold text-[var(--ux-text)] transition hover:bg-red-600 hover:text-white cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Manage / Add Free API Keys
            </button>
          </div>
          </div>
        </>
      )}
    </div>
  )
}
