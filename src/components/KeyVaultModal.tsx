import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShieldOff,
  Trash2,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  detectGradioSpaceCategory,
  GRADIO_SPACES,
  type GradioSpaceCategory,
} from '../config/gradioSpaces'
import { getProviderPreset, PROVIDER_ORDER } from '../config/providers'
import { fetchProviderModels, testApiKeyConnection } from '../lib/aiClient'
import { generateId, maskApiKey } from '../lib/id'
import type { ApiKeyProfile, ProviderId } from '../types/chat'
import { ProviderBadge } from './ProviderBadge'

interface KeyVaultModalProps {
  isOpen: boolean
  initialProviderId?: ProviderId
  keyProfiles: ApiKeyProfile[]
  activeKeyId: string | null
  preferLocalProxy: boolean
  vaultAutoSyncState?: 'local_only' | 'locked' | 'auto_sync' | 'syncing'
  onOpenCloudSync?: () => void
  onClose: () => void
  onSaveKey: (profile: ApiKeyProfile) => void
  onDeleteKey: (id: string) => void
  onToggleKey: (id: string) => void
  onTogglePinKey: (id: string) => void
  onMoveKey: (id: string, direction: 'up' | 'down') => void
  onSetActiveKey: (id: string) => void
}

interface FormState {
  id: string | null
  providerId: ProviderId
  label: string
  apiKey: string
  baseUrl: string
  defaultModel: string
  useProxy: boolean
  uncensored: boolean
}

function makeEmptyForm(providerId: ProviderId = 'gemini'): FormState {
  const preset = getProviderPreset(providerId)
  return {
    id: null,
    providerId,
    label: preset.name,
    apiKey: '',
    baseUrl: preset.baseUrl,
    defaultModel: preset.defaultModel,
    useProxy: Boolean(preset.requiresProxy),
    uncensored: providerId === 'gradio' || providerId === 'inferway',
  }
}

export function KeyVaultModal({
  isOpen,
  initialProviderId,
  keyProfiles,
  activeKeyId,
  preferLocalProxy,
  vaultAutoSyncState = 'local_only',
  onOpenCloudSync,
  onClose,
  onSaveKey,
  onDeleteKey,
  onToggleKey,
  onTogglePinKey,
  onMoveKey,
  onSetActiveKey,
}: KeyVaultModalProps) {
  const [view, setView] = useState<'list' | 'form'>('list')
  const [form, setForm] = useState<FormState>(() => makeEmptyForm('gemini'))
  const [showKeyText, setShowKeyText] = useState(false)
  const [gradioRiskAccepted, setGradioRiskAccepted] = useState(false)
  const [spaceHwFilter, setSpaceHwFilter] = useState<'ALL' | 'GPU' | 'CPU'>('ALL')
  const [spaceCategoryFilter, setSpaceCategoryFilter] = useState<'all' | GradioSpaceCategory>('all')
  const [formError, setFormError] = useState('')
  const [testingId, setTestingId] = useState<string | null>(null)
  const [testMessages, setTestMessages] = useState<Record<string, { ok: boolean; text: string }>>({})
  const [fetchingModels, setFetchingModels] = useState(false)
  const [fetchedModels, setFetchedModels] = useState<string[]>([])

  useEffect(() => {
    if (!isOpen) return
    if (initialProviderId) {
      setForm(makeEmptyForm(initialProviderId))
      setFetchedModels([])
      setFormError('')
      setView('form')
    } else if (keyProfiles.length === 0) {
      setForm(makeEmptyForm('gemini'))
      setFetchedModels([])
      setFormError('')
      setView('form')
    } else {
      setView('list')
    }
  }, [isOpen, initialProviderId, keyProfiles.length])

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  const activePreset = getProviderPreset(form.providerId)

  const handleProviderChange = (providerId: ProviderId) => {
    const preset = getProviderPreset(providerId)
    setForm((prev) => ({
      ...prev,
      providerId,
      label: prev.id ? prev.label : preset.name,
      baseUrl: preset.baseUrl,
      defaultModel: preset.defaultModel,
      useProxy: Boolean(preset.requiresProxy),
      uncensored: prev.id
        ? prev.uncensored
        : providerId === 'gradio' || providerId === 'inferway',
    }))
    setFetchedModels([])
    setFormError('')
    setGradioRiskAccepted(false)
  }

  const handleEdit = (profile: ApiKeyProfile) => {
    setForm({
      id: profile.id,
      providerId: profile.providerId,
      label: profile.label,
      apiKey: profile.apiKey,
      baseUrl: profile.baseUrl,
      defaultModel: profile.defaultModel,
      useProxy: profile.useProxy,
      uncensored:
        profile.uncensored ??
        (profile.providerId === 'gradio' || profile.providerId === 'inferway'),
    })
    setFetchedModels(profile.customModels)
    setFormError('')
    setShowKeyText(false)
    setGradioRiskAccepted(profile.providerId === 'gradio')
    setView('form')
  }

  const handleFetchModels = async () => {
    setFormError('')
    const draft: ApiKeyProfile = {
      id: form.id ?? 'draft',
      label: form.label || activePreset.name,
      providerId: form.providerId,
      apiKey: form.apiKey.trim(),
      baseUrl: form.baseUrl.trim() || activePreset.baseUrl,
      defaultModel: form.defaultModel.trim(),
      customModels: [],
      enabled: true,
      useProxy: form.useProxy,
      createdAt: Date.now(),
    }
    setFetchingModels(true)
    try {
      const models = await fetchProviderModels(draft, preferLocalProxy)
      setFetchedModels(models)
      if (models.length > 0 && !form.defaultModel.trim()) {
        setForm((prev) => ({ ...prev, defaultModel: models[0] }))
      }
      setTestMessages((prev) => ({
        ...prev,
        form: { ok: true, text: `Loaded ${models.length} models from ${activePreset.shortName}.` },
      }))
    } catch (err) {
      setTestMessages((prev) => ({
        ...prev,
        form: { ok: false, text: err instanceof Error ? err.message : 'Failed to load models.' },
      }))
    } finally {
      setFetchingModels(false)
    }
  }

  const handleSave = () => {
    const trimmedLabel = form.label.trim()
    const trimmedKey = form.apiKey.trim()
    const trimmedUrl = form.baseUrl.trim() || activePreset.baseUrl
    const trimmedModel = form.defaultModel.trim()

    if (!trimmedLabel) {
      setFormError('Give this key a friendly label (e.g., "Gemini Personal").')
      return
    }
    if (!trimmedKey && !activePreset.supportsNoKey) {
      setFormError(`Paste your ${activePreset.name} API key.`)
      return
    }
    if (!trimmedUrl) {
      setFormError('Enter an API base URL.')
      return
    }
    if (!trimmedModel) {
      setFormError(
        form.providerId === 'gradio'
          ? 'Enter a Gradio API endpoint (e.g., /respond or /chat).'
          : 'Select or enter a default model ID.',
      )
      return
    }
    if (form.providerId === 'gradio' && !gradioRiskAccepted) {
      setFormError('Please read and acknowledge the third-party privacy warning before saving.')
      return
    }

    const existing = form.id ? keyProfiles.find((k) => k.id === form.id) : undefined
    const profile: ApiKeyProfile = {
      id: existing?.id ?? generateId('key'),
      label: trimmedLabel,
      providerId: form.providerId,
      apiKey: trimmedKey,
      baseUrl: trimmedUrl,
      defaultModel: trimmedModel,
      customModels: fetchedModels.length > 0 ? fetchedModels.slice(0, 60) : (existing?.customModels ?? []),
      enabled: existing?.enabled ?? true,
      pinned: existing?.pinned ?? false,
      uncensored: form.uncensored,
      useProxy: form.useProxy,
      createdAt: existing?.createdAt ?? Date.now(),
      lastUsedAt: existing?.lastUsedAt,
      lastStatus: existing?.lastStatus ?? 'untested',
      lastError: existing?.lastError,
    }

    onSaveKey(profile)
    setView('list')
    setFormError('')
    setTestMessages((prev) => {
      const next = { ...prev }
      delete next.form
      return next
    })
  }

  const handleTestExisting = async (profile: ApiKeyProfile) => {
    setTestingId(profile.id)
    const result = await testApiKeyConnection(profile, preferLocalProxy)
    setTestMessages((prev) => ({
      ...prev,
      [profile.id]: { ok: result.ok, text: result.message },
    }))
    onSaveKey({
      ...profile,
      lastStatus: result.ok ? 'ok' : 'error',
      lastError: result.ok ? undefined : result.message,
    })
    setTestingId(null)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-6 backdrop-blur-sm">
      <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] shadow-2xl ultrax-animate-in">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--ux-border)] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-600/15 text-red-400">
              <KeyRound className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[var(--ux-text)]">
                API Key Vault
              </h2>
              <p className="text-xs text-[var(--ux-text-muted)]">
                Add any free or paid API keys — switch anytime with full history intact
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-[var(--ux-text-muted)] transition hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)] cursor-pointer"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-5">
          {view === 'list' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {vaultAutoSyncState === 'auto_sync' ? (
                  <div className="inline-flex items-center gap-1.5 text-xs text-emerald-400">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Auto-encrypting & syncing changes to cloud vault
                  </div>
                ) : vaultAutoSyncState === 'syncing' ? (
                  <div className="inline-flex items-center gap-1.5 text-xs text-red-400">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Encrypting & syncing to cloud vault…
                  </div>
                ) : vaultAutoSyncState === 'locked' && onOpenCloudSync ? (
                  <button
                    type="button"
                    onClick={onOpenCloudSync}
                    className="inline-flex items-center gap-1.5 text-xs text-amber-400 hover:underline cursor-pointer"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Cloud vault locked — unlock once to auto-sync keys
                  </button>
                ) : (
                  <div className="inline-flex items-center gap-1.5 text-xs text-emerald-400">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Stored only in this browser&apos;s local storage
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setForm(makeEmptyForm('gemini'))
                    setFetchedModels([])
                    setFormError('')
                    setShowKeyText(false)
                    setView('form')
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl ultrax-gradient-bg px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:brightness-110 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add API Key
                </button>
              </div>

              {keyProfiles.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[var(--ux-border-strong)] p-8 text-center">
                  <p className="text-sm font-medium text-[var(--ux-text)]">No keys configured</p>
                  <p className="mt-1 text-xs text-[var(--ux-text-muted)]">
                    Add Gemini, Groq, OpenRouter, Cerebras, Mistral, GitHub Models, or any OpenAI-compatible key.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {(() => {
                    const ordered = [...keyProfiles].sort(
                      (a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)),
                    )
                    return ordered.map((profile, idx) => {
                    const preset = getProviderPreset(profile.providerId)
                    const isActive = profile.id === activeKeyId
                    const isGradio = profile.providerId === 'gradio'
                    const hasHfToken = isGradio && profile.apiKey.trim().length > 0
                    const gradioCategory = isGradio
                      ? detectGradioSpaceCategory(profile.baseUrl, profile.defaultModel)
                      : 'chat'
                    const gradioCatClass: Record<GradioSpaceCategory, string> = {
                      chat: 'bg-sky-500/15 text-sky-400',
                      image: 'bg-fuchsia-500/15 text-fuchsia-400',
                      video: 'bg-amber-500/15 text-amber-400',
                      tts: 'bg-emerald-500/15 text-emerald-400',
                    }
                    const gradioCatLabel: Record<GradioSpaceCategory, string> = {
                      chat: 'Chat',
                      image: 'Image',
                      video: 'Video',
                      tts: 'TTS',
                    }
                    const testResult = testMessages[profile.id]
                    const canMoveUp =
                      idx > 0 && Boolean(ordered[idx - 1].pinned) === Boolean(profile.pinned)
                    const canMoveDown =
                      idx < ordered.length - 1 &&
                      Boolean(ordered[idx + 1].pinned) === Boolean(profile.pinned)

                    return (
                      <div
                        key={profile.id}
                        className={`rounded-2xl border p-4 transition ${
                          isActive
                            ? 'border-red-600/50 bg-red-600/[0.06]'
                            : profile.pinned
                              ? 'border-red-600/30 bg-[var(--ux-bg)]/60'
                              : 'border-[var(--ux-border)] bg-[var(--ux-bg)]/50'
                        } ${!profile.enabled ? 'opacity-60' : ''}`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <ProviderBadge providerId={profile.providerId} size="md" />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                {profile.pinned && (
                                  <Pin className="h-3 w-3 text-red-400 fill-red-400 shrink-0" />
                                )}
                                <span className="truncate text-sm font-semibold text-[var(--ux-text)]">
                                  {profile.label}
                                </span>
                                <span className="rounded-md bg-[var(--ux-surface-hover)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--ux-text-secondary)]">
                                  {preset.shortName}
                                </span>
                                {isGradio && (
                                  <>
                                    <span
                                      className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold uppercase ${gradioCatClass[gradioCategory]}`}
                                    >
                                      {gradioCatLabel[gradioCategory]}
                                    </span>
                                    <span
                                      className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold ${
                                        hasHfToken
                                          ? 'bg-emerald-500/15 text-emerald-400'
                                          : 'bg-slate-500/15 text-[var(--ux-text-muted)]'
                                      }`}
                                      title={
                                        hasHfToken
                                          ? 'Tries anonymous first, falls back to your HF token if quota is full'
                                          : 'Anonymous mode (no HF token)'
                                      }
                                    >
                                      {hasHfToken ? 'HF Token' : 'Anon'}
                                    </span>
                                  </>
                                )}
                                {(profile.uncensored ||
                                  profile.providerId === 'gradio' ||
                                  profile.providerId === 'inferway') && (
                                  <span
                                    className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/15 px-1.5 sm:px-2 py-0.5 text-[10px] font-semibold text-amber-400"
                                    title="Uncensored — Gemini Decision 2 bypassed"
                                  >
                                    <ShieldOff className="h-2.5 w-2.5" />
                                    <span className="hidden sm:inline">Uncensored</span>
                                  </span>
                                )}
                                {isActive && (
                                  <span className="rounded-full bg-red-600/20 px-2 py-0.5 text-[10px] font-semibold text-red-400">
                                    Active
                                  </span>
                                )}
                                {profile.lastStatus === 'rate_limited' && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-400">
                                    <AlertTriangle className="h-2.5 w-2.5" />
                                    Rate limited
                                  </span>
                                )}
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-x-2 sm:gap-x-3 gap-y-0.5 text-[11px] font-mono text-[var(--ux-text-muted)]">
                                {isGradio ? (
                                  <>
                                    <span className="truncate max-w-full text-[var(--ux-text-secondary)]">
                                      {profile.baseUrl || '(No Space set)'}
                                    </span>
                                    <span className="hidden sm:inline">·</span>
                                    <span>{profile.defaultModel}</span>
                                  </>
                                ) : (
                                  <>
                                    <span>{maskApiKey(profile.apiKey)}</span>
                                    <span className="hidden sm:inline">·</span>
                                    <span className="truncate max-w-full">{profile.defaultModel}</span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            {!isActive && profile.enabled && (
                              <button
                                type="button"
                                onClick={() => onSetActiveKey(profile.id)}
                                className="rounded-lg bg-red-600/15 px-2.5 py-1.5 text-[11px] font-semibold text-red-400 transition hover:bg-red-600 hover:text-white cursor-pointer"
                              >
                                Use
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleTestExisting(profile)}
                              disabled={testingId === profile.id}
                              className="inline-flex items-center gap-1 rounded-lg border border-[var(--ux-border)] bg-[var(--ux-surface)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--ux-text-secondary)] hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)] cursor-pointer disabled:opacity-50"
                            >
                              {testingId === profile.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <RefreshCw className="h-3 w-3" />
                              )}
                              Test
                            </button>
                            <button
                              type="button"
                              onClick={() => onToggleKey(profile.id)}
                              className="rounded-lg border border-[var(--ux-border)] bg-[var(--ux-surface)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--ux-text-secondary)] hover:bg-[var(--ux-surface-hover)] cursor-pointer"
                              title={profile.enabled ? 'Disable key' : 'Enable key'}
                            >
                              {profile.enabled ? 'On' : 'Off'}
                            </button>
                            <div className="inline-flex items-center rounded-lg border border-[var(--ux-border)] bg-[var(--ux-surface)] overflow-hidden">
                              <button
                                type="button"
                                onClick={() => onMoveKey(profile.id, 'up')}
                                disabled={!canMoveUp}
                                className="p-1.5 text-[var(--ux-text-muted)] transition hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                                title="Move up"
                                aria-label={`Move ${profile.label} up`}
                              >
                                <ChevronUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onMoveKey(profile.id, 'down')}
                                disabled={!canMoveDown}
                                className="p-1.5 border-l border-[var(--ux-border)] text-[var(--ux-text-muted)] transition hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                                title="Move down"
                                aria-label={`Move ${profile.label} down`}
                              >
                                <ChevronDown className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => onTogglePinKey(profile.id)}
                              className={`rounded-lg p-1.5 transition cursor-pointer ${
                                profile.pinned
                                  ? 'bg-red-600/15 text-red-400 hover:bg-red-600/25'
                                  : 'text-[var(--ux-text-muted)] hover:bg-[var(--ux-surface-hover)] hover:text-red-400'
                              }`}
                              title={profile.pinned ? 'Unpin key' : 'Pin key to top'}
                            >
                              <Pin className={`h-3.5 w-3.5 ${profile.pinned ? 'fill-current' : ''}`} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleEdit(profile)}
                              className="rounded-lg p-1.5 text-[var(--ux-text-muted)] hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)] cursor-pointer"
                              title="Edit"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteKey(profile.id)}
                              className="rounded-lg p-1.5 text-[var(--ux-text-muted)] hover:bg-rose-500/15 hover:text-rose-400 cursor-pointer"
                              title="Delete"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {testResult && (
                          <div
                            className={`mt-2.5 flex items-start gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] ${
                              testResult.ok
                                ? 'bg-emerald-500/10 text-emerald-400'
                                : 'bg-rose-500/10 text-rose-400'
                            }`}
                          >
                            {testResult.ok ? (
                              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            ) : (
                              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            )}
                            <span className="break-words">{testResult.text}</span>
                          </div>
                        )}
                      </div>
                    )
                  })
                  })()}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Provider selector grid */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-wider text-[var(--ux-text-muted)]">
                    Choose Provider
                  </label>
                  <a
                    href={activePreset.getKeyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-red-400 hover:text-red-300"
                  >
                    Get {activePreset.shortName} key
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {PROVIDER_ORDER.map((providerId) => {
                    const preset = getProviderPreset(providerId)
                    const selected = form.providerId === providerId
                    return (
                      <button
                        key={providerId}
                        type="button"
                        onClick={() => handleProviderChange(providerId)}
                        className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition cursor-pointer ${
                          selected
                            ? 'border-red-600 bg-red-600/15 text-[var(--ux-text)]'
                            : 'border-[var(--ux-border)] bg-[var(--ux-bg)]/50 text-[var(--ux-text-secondary)] hover:border-[var(--ux-border-strong)] hover:text-[var(--ux-text)]'
                        }`}
                      >
                        <ProviderBadge providerId={providerId} size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[11px] font-semibold">
                            {preset.id === 'custom' ? (
                              'Custom API'
                            ) : preset.id === 'gradio' ? (
                              'HF Gradio Space'
                            ) : preset.id === 'anthropic' ? (
                              <>
                                <span className="hidden sm:inline">Anthropic </span>Claude
                              </>
                            ) : (
                              preset.name
                            )}
                          </div>
                          {preset.id === 'gradio' ? (
                            <div className="text-[9px] text-amber-400">3rd-party · Free</div>
                          ) : preset.hasFreeTier && providerId !== 'custom' ? (
                            <div className="text-[9px] text-emerald-400">Free tier</div>
                          ) : null}
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Form fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[var(--ux-text-secondary)]">
                    Key Label
                  </label>
                  <input
                    type="text"
                    value={form.label}
                    onChange={(e) => setForm((p) => ({ ...p, label: e.target.value }))}
                    placeholder="e.g., Gemini Free #1"
                    className="w-full rounded-xl border border-[var(--ux-border-strong)] bg-[var(--ux-bg)] px-3.5 py-2 text-sm text-[var(--ux-text)] focus:border-red-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[var(--ux-text-secondary)]">
                    API Key {activePreset.supportsNoKey && <span className="text-[var(--ux-text-muted)]">(optional)</span>}
                  </label>
                  <div className="relative">
                    <input
                      type={showKeyText ? 'text' : 'password'}
                      value={form.apiKey}
                      onChange={(e) => setForm((p) => ({ ...p, apiKey: e.target.value }))}
                      placeholder={activePreset.keyPlaceholder}
                      autoComplete="off"
                      className="w-full rounded-xl border border-[var(--ux-border-strong)] bg-[var(--ux-bg)] px-3.5 py-2 pr-10 text-sm font-mono text-[var(--ux-text)] focus:border-red-600 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKeyText((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--ux-text-muted)] hover:text-[var(--ux-text)] cursor-pointer"
                    >
                      {showKeyText ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </div>

              {/* Third-party privacy & security warning for Gradio Spaces */}
              {form.providerId === 'gradio' && (
                <div className="rounded-2xl border border-amber-500/45 bg-amber-500/10 p-3.5 space-y-2.5 text-xs text-amber-100">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 text-amber-400 shrink-0" />
                    <div className="space-y-1">
                      <div className="font-semibold text-amber-300">
                        Privacy &amp; Reliability Warning — Third-Party Public Space
                      </div>
                      <ul className="list-disc pl-4 space-y-1 text-[11px] leading-relaxed text-amber-100/90">
                        <li>
                          Public Spaces are hosted by <strong>independent third-party users</strong>,
                          not Hugging Face or Ultrax. Your prompts — <strong>and any transferred
                          chat history</strong> — are sent directly to that server and may be logged
                          or viewed by its owner.
                        </li>
                        <li>
                          <strong>Never</strong> send passwords, private/personal data, financial
                          details, confidential code, or API keys. Avoid switching into a Space
                          from a sensitive chat.
                        </li>
                        <li>
                          Spaces can sleep (1–2 min cold start), hit free ZeroGPU queues/quotas, or
                          change/break endpoints anytime. Use only for legal purposes.
                        </li>
                      </ul>
                    </div>
                  </div>
                  <label className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-black/20 p-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={gradioRiskAccepted}
                      onChange={(e) => setGradioRiskAccepted(e.target.checked)}
                      className="mt-0.5 accent-amber-500"
                    />
                    <span className="text-[11px] font-medium text-amber-200">
                      I understand this Space is hosted by an untrusted third party and I will not
                      send private or sensitive data to it.
                    </span>
                  </label>
                </div>
              )}

              {/* Quick Space presets for Gradio */}
              {form.providerId === 'gradio' && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-medium text-[var(--ux-text-secondary)]">
                      Public Gradio Spaces ({GRADIO_SPACES.length})
                    </label>
                    <div className="inline-flex rounded-lg border border-[var(--ux-border)] bg-[var(--ux-bg)] p-0.5 text-[10px]">
                      {(['ALL', 'GPU', 'CPU'] as const).map((hw) => (
                        <button
                          key={hw}
                          type="button"
                          onClick={() => setSpaceHwFilter(hw)}
                          className={`rounded-md px-2 py-0.5 font-semibold transition cursor-pointer ${
                            spaceHwFilter === hw
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'text-[var(--ux-text-muted)] hover:text-[var(--ux-text)]'
                          }`}
                        >
                          {hw === 'ALL' ? 'All' : hw === 'GPU' ? 'ZeroGPU' : 'CPU'}
                        </button>
                      ))}
                    </div>
                  </div>
                  {/* Category filter */}
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'chat', label: 'Chat' },
                        { id: 'image', label: 'Image' },
                        { id: 'video', label: 'Video' },
                        { id: 'tts', label: 'TTS / Audio' },
                      ] as const
                    ).map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setSpaceCategoryFilter(cat.id)}
                        className={`rounded-lg border px-2.5 py-1 text-[10px] font-semibold transition cursor-pointer ${
                          spaceCategoryFilter === cat.id
                            ? 'border-red-600 bg-red-600/20 text-red-300'
                            : 'border-[var(--ux-border)] bg-[var(--ux-bg)] text-[var(--ux-text-muted)] hover:text-[var(--ux-text)]'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                  <div className="grid max-h-48 grid-cols-1 sm:grid-cols-2 gap-1.5 overflow-y-auto pr-1">
                    {GRADIO_SPACES.filter(
                      (item) =>
                        (spaceCategoryFilter === 'all' || item.category === spaceCategoryFilter) &&
                        (spaceHwFilter === 'ALL' || item.hw === spaceHwFilter),
                    ).map((item) => (
                      <button
                        key={item.space}
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            label: item.label,
                            baseUrl: item.space,
                            defaultModel: item.endpoint,
                          }))
                        }
                        className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-left transition cursor-pointer ${
                          form.baseUrl === item.space
                            ? 'border-amber-500 bg-amber-500/15 text-amber-200'
                            : 'border-[var(--ux-border)] bg-[var(--ux-bg)]/60 text-[var(--ux-text-secondary)] hover:border-[var(--ux-border-strong)] hover:text-[var(--ux-text)]'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[11px] font-medium">{item.label}</div>
                          <div className="truncate font-mono text-[9px] text-[var(--ux-text-muted)]">
                            {item.category.toUpperCase()} · {item.endpoint}
                          </div>
                        </div>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[9px] font-semibold shrink-0 ${
                            item.hw === 'GPU'
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : 'bg-slate-500/20 text-slate-300'
                          }`}
                        >
                          {item.hw}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Model / endpoint selection */}
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-[var(--ux-text-secondary)]">
                    {form.providerId === 'gradio' ? 'Gradio API Endpoint' : 'Default Model ID'}
                  </label>
                  <button
                    type="button"
                    onClick={handleFetchModels}
                    disabled={fetchingModels}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium text-red-400 hover:bg-red-600/15 cursor-pointer disabled:opacity-50"
                  >
                    {fetchingModels ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3 w-3" />
                    )}
                    {form.providerId === 'gradio' ? 'Discover endpoints' : 'Fetch live models'}
                  </button>
                </div>
                <input
                  type="text"
                  list="ultrax-model-suggestions"
                  value={form.defaultModel}
                  onChange={(e) => setForm((p) => ({ ...p, defaultModel: e.target.value }))}
                  placeholder="Enter or pick a model ID"
                  className="w-full rounded-xl border border-[var(--ux-border-strong)] bg-[var(--ux-bg)] px-3.5 py-2 text-sm font-mono text-[var(--ux-text)] focus:border-red-600 focus:outline-none"
                />
                <datalist id="ultrax-model-suggestions">
                  {Array.from(
                    new Set([
                      ...activePreset.models.map((m) => m.id),
                      ...fetchedModels,
                    ]),
                  ).map((id) => (
                    <option key={id} value={id} />
                  ))}
                </datalist>

                {(activePreset.models.length > 0 || fetchedModels.length > 0) && (
                  <div className="mt-2 flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                    {Array.from(
                      new Set([
                        ...activePreset.models.map((m) => m.id),
                        ...fetchedModels.slice(0, 12),
                      ]),
                    ).map((id) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, defaultModel: id }))}
                        className={`rounded-lg border px-2 py-1 font-mono text-[10px] transition cursor-pointer ${
                          form.defaultModel === id
                            ? 'border-red-600 bg-red-600/20 text-red-300'
                            : 'border-[var(--ux-border)] bg-[var(--ux-bg)]/60 text-[var(--ux-text-muted)] hover:text-[var(--ux-text)]'
                        }`}
                      >
                        {id}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Base URL / Space ID */}
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--ux-text-secondary)]">
                  {form.providerId === 'gradio'
                    ? 'Hugging Face Space ID or URL'
                    : 'API Base URL'}
                </label>
                <input
                  type="text"
                  value={form.baseUrl}
                  onChange={(e) => setForm((p) => ({ ...p, baseUrl: e.target.value }))}
                  placeholder={
                    form.providerId === 'gradio'
                      ? 'owner/space-name or https://owner-space-name.hf.space'
                      : 'https://api.example.com/v1'
                  }
                  className="w-full rounded-xl border border-[var(--ux-border-strong)] bg-[var(--ux-bg)] px-3.5 py-2 text-xs font-mono text-[var(--ux-text)] focus:border-red-600 focus:outline-none"
                />
                {form.providerId === 'inferway' && (
                  <p className="mt-1.5 text-[11px] leading-snug text-[var(--ux-text-muted)]">
                    On <span className="font-mono">ultrax.web.app</span>, if Inferway blocks direct
                    browser CORS, paste your free Cloudflare Worker URL ending in{' '}
                    <span className="font-mono">/v1</span> here (see{' '}
                    <span className="font-mono">cloudflare-worker/inferway-proxy.js</span>) and keep
                    Local Proxy OFF.
                  </p>
                )}
              </div>

              {/* Uncensored key toggle */}
              <label className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.uncensored}
                  onChange={(e) => setForm((p) => ({ ...p, uncensored: e.target.checked }))}
                  className="mt-0.5 accent-amber-500"
                />
                <div className="text-xs">
                  <div className="font-medium text-[var(--ux-text)]">
                    Mark API key as Uncensored
                  </div>
                  <div className="text-[11px] text-[var(--ux-text-muted)]">
                    Never sends prompts using this key through Gemini Decision 2 (auto-search or
                    reranking).
                  </div>
                </div>
              </label>

              {/* Local proxy toggle */}
              <label className="flex items-start gap-2.5 rounded-xl border border-[var(--ux-border)] bg-[var(--ux-bg)]/50 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.useProxy}
                  onChange={(e) => setForm((p) => ({ ...p, useProxy: e.target.checked }))}
                  className="mt-0.5 accent-red-600"
                />
                <div className="text-xs">
                  <div className="font-medium text-[var(--ux-text)]">
                    Route through local dev proxy (`/api/proxy`)
                  </div>
                  <div className="text-[11px] text-[var(--ux-text-muted)]">
                    Enable only while running Ultrax locally via <span className="font-mono">npm run dev</span>. Does not work on static hosting like <span className="font-mono">ultrax.web.app</span>.
                  </div>
                  {form.useProxy &&
                    typeof window !== 'undefined' &&
                    !['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname) && (
                      <div className="mt-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2 py-1 text-[11px] text-amber-300">
                        You are on {window.location.hostname} — Local Proxy will return HTML here. Turn this OFF and use a Cloudflare Worker URL in API Base URL instead.
                      </div>
                    )}
                </div>
              </label>

              {testMessages.form && (
                <div
                  className={`rounded-xl px-3 py-2 text-xs ${
                    testMessages.form.ok
                      ? 'bg-emerald-500/10 text-emerald-400'
                      : 'bg-rose-500/10 text-rose-400'
                  }`}
                >
                  {testMessages.form.text}
                </div>
              )}

              {formError && (
                <div className="rounded-xl bg-rose-500/10 px-3 py-2 text-xs text-rose-400">
                  {formError}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[var(--ux-border)] px-5 py-3.5 bg-[var(--ux-bg)]/30">
          {view === 'form' ? (
            <>
              <button
                type="button"
                onClick={() => {
                  if (keyProfiles.length > 0) setView('list')
                  else onClose()
                }}
                className="rounded-xl px-4 py-2 text-xs font-medium text-[var(--ux-text-secondary)] hover:bg-[var(--ux-surface-hover)] cursor-pointer"
              >
                {keyProfiles.length > 0 ? 'Back to keys' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 rounded-xl ultrax-gradient-bg px-5 py-2 text-xs font-semibold text-white shadow-md shadow-red-600/20 hover:brightness-110 cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" />
                {form.id ? 'Save Changes' : 'Save API Key'}
              </button>
            </>
          ) : (
            <>
              <span className="text-[11px] text-[var(--ux-text-muted)]">
                Tip: Add 2+ free keys so Ultrax can auto-rotate if one hits HTTP 429.
              </span>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl bg-[var(--ux-surface-hover)] px-4 py-2 text-xs font-semibold text-[var(--ux-text)] hover:bg-red-600 hover:text-white transition cursor-pointer"
              >
                Done
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
