import {
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Loader2,
  Lock,
  Palette,
  Settings,
  ShieldOff,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { getThemePreset, THEME_PRESETS } from '../config/themes'
import { testDecision2Api } from '../lib/decisionClient'
import { performExaSearch, performTavilySearch } from '../lib/webSearch'
import type {
  AppSettings,
  ExportBundle,
  WebSearchConfig,
  WebSearchMode,
  WebSearchProvider,
  WebSearchTimeRange,
} from '../types/chat'

interface SettingsModalProps {
  isOpen: boolean
  settings: AppSettings
  searchConfig: WebSearchConfig
  helperGeminiKey: string
  fallbackGeminiKey?: string
  cursorGlowEnabled: boolean
  chatVaultEnabled: boolean
  hasChatVaultPin: boolean
  vaultedChatCount: number
  onClose: () => void
  onChange: (next: AppSettings) => void
  onChangeSearchConfig: (next: WebSearchConfig) => void
  onChangeHelperGeminiKey: (next: string) => void
  onToggleCursorGlow: (enabled: boolean) => void
  onSaveChatVaultPin: (pin: string) => Promise<void>
  onToggleChatVaultEnabled: (enabled: boolean) => void
  onClearChatVault: () => Promise<void>
  onExportAll: (includeKeys: boolean) => void
  onImportAll: (bundle: ExportBundle) => void
  onClearAllData: () => void
}

export function SettingsModal({
  isOpen,
  settings,
  searchConfig,
  helperGeminiKey,
  fallbackGeminiKey,
  cursorGlowEnabled,
  chatVaultEnabled,
  hasChatVaultPin,
  vaultedChatCount,
  onClose,
  onChange,
  onChangeSearchConfig,
  onChangeHelperGeminiKey,
  onToggleCursorGlow,
  onSaveChatVaultPin,
  onToggleChatVaultEnabled,
  onClearChatVault,
  onExportAll,
  onImportAll,
  onClearAllData,
}: SettingsModalProps) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [importStatus, setImportStatus] = useState('')
  const [includeKeysOnExport, setIncludeKeysOnExport] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const [vaultPin, setVaultPin] = useState('')
  const [vaultPinConfirm, setVaultPinConfirm] = useState('')
  const [vaultMsg, setVaultMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [confirmClearVault, setConfirmClearVault] = useState(false)
  const [clearingVault, setClearingVault] = useState(false)
  const [showTavilyKey, setShowTavilyKey] = useState(false)
  const [showExaKey, setShowExaKey] = useState(false)
  const [showHelperGeminiKey, setShowHelperGeminiKey] = useState(false)
  const [testingHelperKey, setTestingHelperKey] = useState(false)
  const [helperKeyTestMsg, setHelperKeyTestMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [testingDecision, setTestingDecision] = useState(false)
  const [decisionTestMsg, setDecisionTestMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [testingSearch, setTestingSearch] = useState<'tavily' | 'exa' | null>(null)
  const [searchTestMsg, setSearchTestMsg] = useState<{
    provider: 'tavily' | 'exa'
    ok: boolean
    text: string
  } | null>(null)

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const text = await file.text()
      const parsed = JSON.parse(text) as ExportBundle
      if (!parsed || !Array.isArray(parsed.conversations)) {
        setImportStatus('Invalid Ultrax backup file.')
        return
      }
      onImportAll(parsed)
      setImportStatus(`Imported ${parsed.conversations.length} conversation(s).`)
    } catch {
      setImportStatus('Failed to read backup JSON.')
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-6 backdrop-blur-sm">
      <div className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] shadow-2xl ultrax-animate-in">
        <div className="flex items-center justify-between border-b border-[var(--ux-border)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-600/15 text-red-400">
              <Settings className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[var(--ux-text)]">Settings</h2>
              <p className="text-xs text-[var(--ux-text-muted)]">
                Tune handoff behavior, generation defaults, and backups
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-[var(--ux-text-muted)] hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)] cursor-pointer"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Appearance & Themes */}
          <div className="space-y-3">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--ux-text-muted)]">
              <Palette className="h-3.5 w-3.5 text-red-400" />
              Appearance &amp; Themes
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {THEME_PRESETS.map((preset) => {
                const activeTheme = getThemePreset(settings.themeId, settings.theme)
                const isSelected = activeTheme.id === preset.id
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      onChange({
                        ...settings,
                        theme: preset.mode,
                        themeId: preset.id,
                      })
                    }
                    className={`group flex flex-col overflow-hidden rounded-2xl border text-left transition cursor-pointer ${
                      isSelected
                        ? 'border-red-500 ring-1 ring-red-500/40 bg-red-600/10'
                        : 'border-[var(--ux-border)] bg-[var(--ux-bg)]/45 hover:border-[var(--ux-border-strong)]'
                    }`}
                  >
                    <div
                      className="relative h-12 w-full border-b border-white/10"
                      style={{
                        backgroundColor: preset.previewBg,
                        backgroundImage: `radial-gradient(ellipse 90% 90% at 50% 45%, ${preset.previewGlow} 0%, transparent 75%)`,
                      }}
                    >
                      <span
                        className="absolute bottom-2 left-2.5 h-2 w-8 rounded-full"
                        style={{
                          background: `linear-gradient(90deg, ${preset.previewAccent}, ${preset.previewAccent2})`,
                        }}
                      />
                      <span
                        className="absolute top-2 right-2 rounded px-1 py-0.5 text-[8px] font-semibold uppercase"
                        style={{
                          backgroundColor:
                            preset.mode === 'dark' ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.08)',
                          color: preset.mode === 'dark' ? '#e2e8f0' : '#334155',
                        }}
                      >
                        {preset.mode}
                      </span>
                      {isSelected && (
                        <span
                          className="absolute bottom-1.5 right-2 flex h-4 w-4 items-center justify-center rounded-full text-white shadow-xs"
                          style={{ backgroundColor: preset.previewAccent }}
                        >
                          <Check className="h-2.5 w-2.5 stroke-[3]" />
                        </span>
                      )}
                    </div>
                    <div className="px-2.5 py-2">
                      <div className="truncate text-[11px] font-semibold text-[var(--ux-text)]">
                        {preset.name}
                      </div>
                      <div className="truncate text-[9.5px] text-[var(--ux-text-muted)]">
                        {preset.description}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>

            <label className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--ux-border)] bg-[var(--ux-bg)]/45 px-4 py-3 text-xs cursor-pointer">
              <div>
                <div className="font-medium text-[var(--ux-text)]">
                  Cursor glow effect{' '}
                  <span className="font-normal text-[var(--ux-text-muted)]">(desktop)</span>
                </div>
                <div className="text-[11px] text-[var(--ux-text-muted)]">
                  Soft theme-colored spotlight that smoothly follows your pointer
                </div>
              </div>
              <input
                type="checkbox"
                checked={cursorGlowEnabled}
                onChange={(e) => onToggleCursorGlow(e.target.checked)}
                className="h-4 w-4 accent-red-600 shrink-0"
              />
            </label>
          </div>

          {/* Generation */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ux-text-muted)]">
              Generation & Handoff
            </h3>

            <div className="rounded-2xl border border-[var(--ux-border)] bg-[var(--ux-bg)]/45 p-4 space-y-4">
              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--ux-text)]">Temperature</span>
                  <span className="font-mono text-red-400">{settings.temperature.toFixed(1)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.1}
                  value={settings.temperature}
                  onChange={(e) => onChange({ ...settings, temperature: Number(e.target.value) })}
                  className="w-full accent-red-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-[var(--ux-text-secondary)]">
                    Max turns (Full mode)
                  </label>
                  <input
                    type="number"
                    min={6}
                    max={200}
                    value={settings.maxContextMessages}
                    onChange={(e) =>
                      onChange({
                        ...settings,
                        maxContextMessages: Math.max(6, Math.min(200, Number(e.target.value) || 40)),
                      })
                    }
                    className="w-full rounded-lg border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] px-2.5 py-1.5 text-xs text-[var(--ux-text)] focus:border-red-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[var(--ux-text-secondary)]">
                    Recent window turns
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={60}
                    value={settings.recentWindowSize}
                    onChange={(e) =>
                      onChange({
                        ...settings,
                        recentWindowSize: Math.max(2, Math.min(60, Number(e.target.value) || 12)),
                      })
                    }
                    className="w-full rounded-lg border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] px-2.5 py-1.5 text-xs text-[var(--ux-text)] focus:border-red-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
                  <div>
                    <div className="font-medium text-[var(--ux-text)]">Stream responses</div>
                    <div className="text-[11px] text-[var(--ux-text-muted)]">
                      Display tokens live as they arrive
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.streaming}
                    onChange={(e) => onChange({ ...settings, streaming: e.target.checked })}
                    className="h-4 w-4 accent-red-600"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
                  <div>
                    <div className="font-medium text-[var(--ux-text)]">
                      Auto-fallback on HTTP 429 rate limit
                    </div>
                    <div className="text-[11px] text-[var(--ux-text-muted)]">
                      Automatically retry with your next enabled key keeping full context
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.autoFallbackOnRateLimit}
                    onChange={(e) =>
                      onChange({ ...settings, autoFallbackOnRateLimit: e.target.checked })
                    }
                    className="h-4 w-4 accent-red-600"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
                  <div>
                    <div className="font-medium text-[var(--ux-text)]">
                      Show switch divider banners in chat
                    </div>
                    <div className="text-[11px] text-[var(--ux-text-muted)]">
                      Marks exact points where you changed API keys or models
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.showContextDividers}
                    onChange={(e) =>
                      onChange({ ...settings, showContextDividers: e.target.checked })
                    }
                    className="h-4 w-4 accent-red-600"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
                  <div>
                    <div className="font-medium text-[var(--ux-text)]">
                      Tag prior turns with model name
                    </div>
                    <div className="text-[11px] text-[var(--ux-text-muted)]">
                      Prepends which AI wrote each earlier reply inside handoff context
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.includeAttributionInHandoff}
                    onChange={(e) =>
                      onChange({ ...settings, includeAttributionInHandoff: e.target.checked })
                    }
                    className="h-4 w-4 accent-red-600"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Gemini Decision 2 (Smart Helpers + Global Ultimate ON/OFF) */}
          <div className="space-y-3">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--ux-text-muted)]">
              <ShieldOff className="h-3.5 w-3.5 text-red-400" />
              Gemini Decision 2 (Smart Helpers)
            </h3>

            <div className="rounded-2xl border border-[var(--ux-border)] bg-[var(--ux-bg)]/45 p-4 space-y-3">
              <label className="flex items-start justify-between gap-3 text-xs cursor-pointer">
                <div>
                  <div className="font-semibold text-[var(--ux-text)]">
                    Enable Decision 2 globally (Master Switch)
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--ux-text-muted)] leading-snug">
                    Turn OFF to completely stop all Decision 2 calls everywhere. Even when ON, it
                    never runs on HF Gradio Spaces, Inferway, image models, or any key/chat marked{' '}
                    <strong>Uncensored</strong>.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.decisionModelEnabled}
                  onChange={(e) =>
                    onChange({ ...settings, decisionModelEnabled: e.target.checked })
                  }
                  className="mt-0.5 h-4 w-4 accent-red-600 shrink-0"
                />
              </label>

              <div
                className={`space-y-2.5 border-t border-[var(--ux-border)] pt-3 ${
                  settings.decisionModelEnabled ? '' : 'opacity-45 pointer-events-none'
                }`}
              >
                <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
                  <div>
                    <div className="font-medium text-[var(--ux-text)]">
                      Auto web search &amp; freshness
                    </div>
                    <div className="text-[11px] text-[var(--ux-text-muted)]">
                      Automatically detects when live Tavily/Exa search is needed (~150 ms)
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.decisionAutoSearch}
                    onChange={(e) =>
                      onChange({ ...settings, decisionAutoSearch: e.target.checked })
                    }
                    className="h-4 w-4 accent-red-600 shrink-0"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
                  <div>
                    <div className="font-medium text-[var(--ux-text)]">
                      Rerank &amp; filter search results
                    </div>
                    <div className="text-[11px] text-[var(--ux-text-muted)]">
                      Drops irrelevant/stale snippets before sending context to the AI
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.decisionRerankSearch}
                    onChange={(e) =>
                      onChange({ ...settings, decisionRerankSearch: e.target.checked })
                    }
                    className="h-4 w-4 accent-red-600 shrink-0"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
                  <div>
                    <div className="font-medium text-[var(--ux-text)]">
                      Smart model routing (per question)
                    </div>
                    <div className="text-[11px] text-[var(--ux-text-muted)]">
                      Picks a fast/balanced/complex free model on your active key — never touches
                      HF Spaces, Inferway, or uncensored chats/keys
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.decisionAutoRouteModel ?? true}
                    onChange={(e) =>
                      onChange({ ...settings, decisionAutoRouteModel: e.target.checked })
                    }
                    className="h-4 w-4 accent-red-600 shrink-0"
                  />
                </label>
              </div>
              {/* Dedicated Gemini API key for naming & Decision 2 */}
              <div className="border-t border-[var(--ux-border)] pt-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs">
                  <label className="font-medium text-[var(--ux-text)]">
                    Dedicated Gemini Key{' '}
                    <span className="font-normal text-[var(--ux-text-muted)]">
                      (naming &amp; Decision 2)
                    </span>
                  </label>
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-red-400 hover:underline shrink-0"
                  >
                    Get free key
                    <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                </div>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1 min-w-0">
                    <input
                      type={showHelperGeminiKey ? 'text' : 'password'}
                      value={helperGeminiKey}
                      onChange={(e) => {
                        onChangeHelperGeminiKey(e.target.value)
                        setHelperKeyTestMsg(null)
                      }}
                      placeholder="AIzaSy… (optional)"
                      autoComplete="off"
                      className="w-full rounded-xl border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] px-3 py-2 pr-9 text-base sm:text-xs font-mono text-[var(--ux-text)] placeholder:text-[var(--ux-text-muted)] focus:border-red-600 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowHelperGeminiKey((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--ux-text-muted)] hover:text-[var(--ux-text)] cursor-pointer"
                    >
                      {showHelperGeminiKey ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={!helperGeminiKey.trim() || testingHelperKey}
                    onClick={async () => {
                      setTestingHelperKey(true)
                      setHelperKeyTestMsg(null)
                      try {
                        const targetUrl = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(helperGeminiKey.trim())}`
                        const res = settings.preferLocalProxy
                          ? await fetch('/api/proxy', {
                              method: 'GET',
                              headers: { 'x-ultrax-target': targetUrl },
                            })
                          : await fetch(targetUrl)
                        if (res.ok) {
                          setHelperKeyTestMsg({
                            ok: true,
                            text: 'Valid Gemini key! Will be used for chat naming & Decision 2.',
                          })
                        } else {
                          const txt = await res.text().catch(() => '')
                          setHelperKeyTestMsg({
                            ok: false,
                            text: `HTTP ${res.status}: ${txt.slice(0, 120) || 'Invalid key'}`,
                          })
                        }
                      } catch (err) {
                        setHelperKeyTestMsg({
                          ok: false,
                          text: err instanceof Error ? err.message : 'Test failed.',
                        })
                      } finally {
                        setTestingHelperKey(false)
                      }
                    }}
                    className="rounded-xl border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] px-3 py-2 text-xs font-medium text-[var(--ux-text)] hover:bg-[var(--ux-surface-hover)] disabled:opacity-45 cursor-pointer shrink-0"
                  >
                    {testingHelperKey ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      'Test'
                    )}
                  </button>
                </div>
                {helperKeyTestMsg && (
                  <div
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] ${
                      helperKeyTestMsg.ok
                        ? 'bg-emerald-500/10 text-emerald-400'
                        : 'bg-rose-500/10 text-rose-400'
                    }`}
                  >
                    {helperKeyTestMsg.text}
                  </div>
                )}
                <p className="text-[10.5px] leading-snug text-[var(--ux-text-muted)]">
                  Encrypted inside your Cloud Vault (never plain settings). If empty, Ultrax falls
                  back to a Gemini key from your API Key list.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <p className="text-[10.5px] leading-snug text-[var(--ux-text-muted)] flex-1 min-w-0">
                  Uses <span className="font-mono">gemini-decision-2</span> (10K req/day free) for
                  auto-search/reranking and Gemma 4 (→ Flash-Lite) for chat titles.
                </p>
                <button
                  type="button"
                  disabled={testingDecision || (!helperGeminiKey.trim() && !fallbackGeminiKey?.trim())}
                  onClick={async () => {
                    setTestingDecision(true)
                    setDecisionTestMsg(null)
                    const keyToUse = helperGeminiKey.trim() || fallbackGeminiKey?.trim() || ''
                    const res = await testDecision2Api(keyToUse, settings.preferLocalProxy)
                    setDecisionTestMsg(res)
                    setTestingDecision(false)
                  }}
                  className="rounded-lg border border-red-600/35 bg-red-600/10 px-2.5 py-1 text-[11px] font-medium text-red-300 hover:bg-red-600/20 disabled:opacity-45 cursor-pointer shrink-0"
                >
                  {testingDecision ? 'Testing…' : 'Test Decision 2'}
                </button>
              </div>
              {decisionTestMsg && (
                <div
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] break-words ${
                    decisionTestMsg.ok
                      ? 'bg-emerald-500/10 text-emerald-400'
                      : 'bg-rose-500/10 text-rose-400'
                  }`}
                >
                  {decisionTestMsg.text}
                </div>
              )}
            </div>
          </div>

          {/* Web Search (Tavily & Exa) */}
          <div className="space-y-3">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--ux-text-muted)]">
              <Globe className="h-3.5 w-3.5 text-sky-400" />
              Web Search (Tavily &amp; Exa)
            </h3>

            <div className="rounded-2xl border border-[var(--ux-border)] bg-[var(--ux-bg)]/45 p-4 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-[var(--ux-text-secondary)]">
                    Search provider
                  </label>
                  <select
                    value={searchConfig.provider}
                    onChange={(e) =>
                      onChangeSearchConfig({
                        ...searchConfig,
                        provider: e.target.value as WebSearchProvider,
                      })
                    }
                    className="w-full rounded-lg border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] px-2.5 py-2 text-xs text-[var(--ux-text)] focus:border-red-600 focus:outline-none"
                  >
                    <option value="auto">Auto (Tavily → Exa → Native)</option>
                    <option value="tavily">Tavily first</option>
                    <option value="exa">Exa first</option>
                    <option value="native">Native only (Gemini Paid / Groq GPT-OSS)</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs text-[var(--ux-text-secondary)]">
                    Results per query
                  </label>
                  <select
                    value={searchConfig.maxResults}
                    onChange={(e) =>
                      onChangeSearchConfig({
                        ...searchConfig,
                        maxResults: Number(e.target.value) || 5,
                      })
                    }
                    className="w-full rounded-lg border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] px-2.5 py-2 text-xs text-[var(--ux-text)] focus:border-red-600 focus:outline-none"
                  >
                    <option value={3}>3 results (lowest tokens)</option>
                    <option value={5}>5 results (balanced)</option>
                    <option value={8}>8 results (thorough)</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs text-[var(--ux-text-secondary)]">
                    Search mode
                  </label>
                  <select
                    value={searchConfig.mode ?? 'quick'}
                    onChange={(e) =>
                      onChangeSearchConfig({
                        ...searchConfig,
                        mode: e.target.value as WebSearchMode,
                      })
                    }
                    className="w-full rounded-lg border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] px-2.5 py-2 text-xs text-[var(--ux-text)] focus:border-red-600 focus:outline-none"
                  >
                    <option value="quick">Quick (1 credit · auto-detects news)</option>
                    <option value="news">News (fresh journalism priority)</option>
                    <option value="deep">Deep (advanced · longer excerpts)</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs text-[var(--ux-text-secondary)]">
                    Article freshness
                  </label>
                  <select
                    value={searchConfig.timeRange ?? 'auto'}
                    onChange={(e) =>
                      onChangeSearchConfig({
                        ...searchConfig,
                        timeRange: e.target.value as WebSearchTimeRange,
                      })
                    }
                    className="w-full rounded-lg border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] px-2.5 py-2 text-xs text-[var(--ux-text)] focus:border-red-600 focus:outline-none"
                  >
                    <option value="auto">Auto (today / week for news)</option>
                    <option value="day">Past 24 hours</option>
                    <option value="week">Past week</option>
                    <option value="month">Past month</option>
                    <option value="year">Past year</option>
                    <option value="any">Any time</option>
                  </select>
                </div>
              </div>

              {/* Tavily key */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-xs">
                  <span className="font-medium text-[var(--ux-text)]">
                    Tavily API Key{' '}
                    <span className="font-normal text-[var(--ux-text-muted)]">
                      (1,000 free/mo)
                    </span>
                  </span>
                  <a
                    href="https://app.tavily.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-red-400 hover:text-red-300 whitespace-nowrap shrink-0"
                  >
                    Get free key
                    <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                </div>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      type={showTavilyKey ? 'text' : 'password'}
                      value={searchConfig.tavilyApiKey}
                      onChange={(e) =>
                        onChangeSearchConfig({ ...searchConfig, tavilyApiKey: e.target.value })
                      }
                      placeholder="tvly-..."
                      autoComplete="off"
                      className="w-full rounded-xl border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] px-3 py-2 pr-9 text-xs font-mono text-[var(--ux-text)] focus:border-red-600 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowTavilyKey((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--ux-text-muted)] hover:text-[var(--ux-text)] cursor-pointer"
                    >
                      {showTavilyKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={testingSearch === 'tavily' || !searchConfig.tavilyApiKey.trim()}
                    onClick={async () => {
                      setTestingSearch('tavily')
                      setSearchTestMsg(null)
                      try {
                        const res = await performTavilySearch('test query', searchConfig.tavilyApiKey, 1)
                        setSearchTestMsg({
                          provider: 'tavily',
                          ok: true,
                          text: `Tavily connected (${res.sources.length} result returned).`,
                        })
                      } catch (err) {
                        setSearchTestMsg({
                          provider: 'tavily',
                          ok: false,
                          text: err instanceof Error ? err.message : 'Tavily test failed.',
                        })
                      } finally {
                        setTestingSearch(null)
                      }
                    }}
                    className="rounded-xl border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] px-3 py-2 text-xs font-medium text-[var(--ux-text-secondary)] hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)] cursor-pointer disabled:opacity-40 shrink-0"
                  >
                    {testingSearch === 'tavily' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      'Test'
                    )}
                  </button>
                </div>
              </div>

              {/* Exa key */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-xs">
                  <span className="font-medium text-[var(--ux-text)]">
                    Exa API Key{' '}
                    <span className="font-normal text-[var(--ux-text-muted)]">
                      ($10 free/mo)
                    </span>
                  </span>
                  <a
                    href="https://dashboard.exa.ai"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-red-400 hover:text-red-300 whitespace-nowrap shrink-0"
                  >
                    Get free key
                    <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                </div>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      type={showExaKey ? 'text' : 'password'}
                      value={searchConfig.exaApiKey}
                      onChange={(e) =>
                        onChangeSearchConfig({ ...searchConfig, exaApiKey: e.target.value })
                      }
                      placeholder="Exa API key..."
                      autoComplete="off"
                      className="w-full rounded-xl border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] px-3 py-2 pr-9 text-xs font-mono text-[var(--ux-text)] focus:border-red-600 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowExaKey((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--ux-text-muted)] hover:text-[var(--ux-text)] cursor-pointer"
                    >
                      {showExaKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={testingSearch === 'exa' || !searchConfig.exaApiKey.trim()}
                    onClick={async () => {
                      setTestingSearch('exa')
                      setSearchTestMsg(null)
                      try {
                        const res = await performExaSearch(
                          'latest technology news',
                          searchConfig.exaApiKey,
                          1,
                          settings.preferLocalProxy,
                          undefined,
                          {
                            mode: searchConfig.mode,
                            timeRange: searchConfig.timeRange,
                            proxyUrl: searchConfig.exaProxyUrl,
                          },
                        )
                        setSearchTestMsg({
                          provider: 'exa',
                          ok: true,
                          text: `Exa connected (${res.sources.length} result returned).`,
                        })
                      } catch (err) {
                        setSearchTestMsg({
                          provider: 'exa',
                          ok: false,
                          text: err instanceof Error ? err.message : 'Exa test failed.',
                        })
                      } finally {
                        setTestingSearch(null)
                      }
                    }}
                    className="rounded-xl border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] px-3 py-2 text-xs font-medium text-[var(--ux-text-secondary)] hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)] cursor-pointer disabled:opacity-40 shrink-0"
                  >
                    {testingSearch === 'exa' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      'Test'
                    )}
                  </button>
                </div>

                <div className="pt-1">
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px]">
                    <span className="text-[var(--ux-text-secondary)]">
                      Exa Proxy URL <span className="text-[var(--ux-text-muted)]">(CORS worker)</span>
                    </span>
                    <a
                      href="https://dash.cloudflare.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-red-400 hover:text-red-300 whitespace-nowrap shrink-0"
                    >
                      Cloudflare Workers
                      <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  </div>
                  <input
                    type="url"
                    value={searchConfig.exaProxyUrl ?? ''}
                    onChange={(e) =>
                      onChangeSearchConfig({ ...searchConfig, exaProxyUrl: e.target.value })
                    }
                    placeholder="https://ultrax-exa-proxy.<your-name>.workers.dev"
                    className="w-full rounded-xl border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] px-3 py-2 text-xs font-mono text-[var(--ux-text)] placeholder:text-[var(--ux-text-muted)] focus:border-red-600 focus:outline-none"
                  />
                </div>
              </div>

              {searchTestMsg && (
                <div
                  className={`flex items-start gap-1.5 rounded-xl px-3 py-2 text-[11px] ${
                    searchTestMsg.ok
                      ? 'bg-emerald-500/10 text-emerald-400'
                      : 'bg-rose-500/10 text-rose-400'
                  }`}
                >
                  {searchTestMsg.ok && <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
                  <span>{searchTestMsg.text}</span>
                </div>
              )}

              <p className="text-[11px] leading-relaxed text-[var(--ux-text-muted)]">
                Keys stay local and are encrypted inside your Cloud Vault (when unlocked) — never
                stored in plaintext Firestore settings. Paste your free Cloudflare Worker URL above
                to use Exa on <code className="font-mono">ultrax.web.app</code>; Tavily works
                directly in the browser.
              </p>
            </div>
          </div>

          {/* Global system prompt */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--ux-text-muted)]">
              Global System Prompt
            </label>
            <textarea
              rows={3}
              value={settings.globalSystemPrompt}
              onChange={(e) => onChange({ ...settings, globalSystemPrompt: e.target.value })}
              placeholder="Applied to all chats and every provider (e.g. 'Be concise and explain code clearly.')"
              className="w-full rounded-xl border border-[var(--ux-border-strong)] bg-[var(--ux-bg)] p-3 text-xs text-[var(--ux-text)] placeholder:text-[var(--ux-text-muted)] focus:border-red-600 focus:outline-none"
            />
          </div>

          {/* Private PIN-Protected Chat Vault */}
          <div className="space-y-3">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--ux-text-muted)]">
              <Lock className="h-3.5 w-3.5 text-red-400" />
              Private Chat Vault
            </h3>
            <div className="rounded-2xl border border-[var(--ux-border)] bg-[var(--ux-bg)]/45 p-4 space-y-3">
              <label className="flex items-start justify-between gap-3 text-xs cursor-pointer">
                <div>
                  <div className="font-medium text-[var(--ux-text)]">
                    Enable PIN-protected Vault
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--ux-text-muted)] leading-snug">
                    Hidden inside <strong>Archived chats</strong> and only visible when enabled.
                    When Cloud Sync &amp; Vault is unlocked, vaulted chats and their images are{' '}
                    <strong>AES-256-GCM encrypted</strong> in your browser before being stored in
                    local storage or synced to Firestore.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={chatVaultEnabled}
                  onChange={(e) => {
                    const next = e.target.checked
                    if (next && !hasChatVaultPin) {
                      setVaultMsg({ ok: false, text: 'Set a 4–8 digit numeric PIN below first.' })
                    } else {
                      setVaultMsg(null)
                    }
                    onToggleChatVaultEnabled(next)
                  }}
                  className="mt-0.5 h-4 w-4 accent-red-600 shrink-0"
                />
              </label>

              {(chatVaultEnabled || !hasChatVaultPin) && (
                <div className="space-y-2 border-t border-[var(--ux-border)] pt-3">
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="password"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={8}
                      autoComplete="off"
                      value={vaultPin}
                      onChange={(e) => {
                        setVaultPin(e.target.value.replace(/\D/g, '').slice(0, 8))
                        setVaultMsg(null)
                      }}
                      placeholder={hasChatVaultPin ? 'New PIN (4–8 digits)' : 'Set PIN (4–8 digits)'}
                      className="w-full rounded-xl border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] px-3 py-2 text-base sm:text-xs font-mono text-[var(--ux-text)] focus:border-red-600 focus:outline-none"
                    />
                    <input
                      type="password"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={8}
                      autoComplete="off"
                      value={vaultPinConfirm}
                      onChange={(e) => {
                        setVaultPinConfirm(e.target.value.replace(/\D/g, '').slice(0, 8))
                        setVaultMsg(null)
                      }}
                      placeholder="Confirm PIN"
                      className="w-full rounded-xl border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] px-3 py-2 text-base sm:text-xs font-mono text-[var(--ux-text)] focus:border-red-600 focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={vaultPin.length < 4 || vaultPinConfirm.length < 4}
                    onClick={async () => {
                      if (vaultPin !== vaultPinConfirm) {
                        setVaultMsg({ ok: false, text: 'PINs do not match.' })
                        return
                      }
                      try {
                        await onSaveChatVaultPin(vaultPin)
                        setVaultPin('')
                        setVaultPinConfirm('')
                        setVaultMsg({ ok: true, text: 'Vault PIN saved & enabled.' })
                      } catch (err) {
                        setVaultMsg({
                          ok: false,
                          text: err instanceof Error ? err.message : 'Failed to save PIN.',
                        })
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-45 cursor-pointer"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    {hasChatVaultPin ? 'Update Vault PIN' : 'Save PIN & Enable Vault'}
                  </button>
                </div>
              )}

              {vaultMsg && (
                <p className={`text-[11px] ${vaultMsg.ok ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {vaultMsg.text}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ux-border)] pt-3">
                <span className="text-[11px] text-[var(--ux-text-muted)]">
                  Permanently erases all vaulted chats &amp; images from this device and cloud.
                </span>
                {confirmClearVault ? (
                  <button
                    type="button"
                    disabled={clearingVault}
                    onClick={async () => {
                      setClearingVault(true)
                      try {
                        await onClearChatVault()
                        setConfirmClearVault(false)
                        setVaultMsg({
                          ok: true,
                          text: 'Vault completely erased — no trace left locally or in cloud.',
                        })
                      } finally {
                        setClearingVault(false)
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {clearingVault ? 'Erasing…' : 'Confirm erase vault'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={vaultedChatCount === 0}
                    onClick={() => setConfirmClearVault(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-400 hover:bg-rose-500/20 disabled:opacity-40 cursor-pointer shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear Vault
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Data management */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ux-text-muted)]">
              Backup & Data
            </h3>
            <div className="rounded-2xl border border-[var(--ux-border)] bg-[var(--ux-bg)]/45 p-4 space-y-3">
              <label className="flex items-center gap-2 text-xs text-[var(--ux-text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeKeysOnExport}
                  onChange={(e) => setIncludeKeysOnExport(e.target.checked)}
                  className="accent-red-600"
                />
                Include API keys when exporting JSON backup (unencrypted)
              </label>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onExportAll(includeKeysOnExport)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] px-3.5 py-2 text-xs font-medium text-[var(--ux-text)] hover:bg-[var(--ux-surface-hover)] cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Backup
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleImportFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] px-3.5 py-2 text-xs font-medium text-[var(--ux-text)] hover:bg-[var(--ux-surface-hover)] cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Import Backup
                </button>
                {confirmClear ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClearAllData()
                      setConfirmClear(false)
                      onClose()
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-600 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Confirm wipe all
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear all data
                  </button>
                )}
              </div>

              {importStatus && (
                <p className="text-xs text-red-400">{importStatus}</p>
              )}
            </div>
          </div>
        </div>

        <div className="flex justify-end border-t border-[var(--ux-border)] px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl ultrax-gradient-bg px-5 py-2 text-xs font-semibold text-white hover:brightness-110 cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
