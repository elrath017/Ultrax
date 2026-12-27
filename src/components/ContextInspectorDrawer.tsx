import { ArrowLeftRight, ShieldOff, Sparkles, X } from 'lucide-react'
import { useEffect, useMemo } from 'react'
import { buildLocalDigest, prepareContextPayload } from '../lib/contextHandoff'
import { formatTokenCount } from '../lib/id'
import type { ApiKeyProfile, AppSettings, Conversation, HandoffMode } from '../types/chat'

interface ContextInspectorDrawerProps {
  isOpen: boolean
  conversation: Conversation | null
  activeKey: ApiKeyProfile | null
  activeModel: string
  settings: AppSettings
  onClose: () => void
  onUpdateHandoffMode: (mode: HandoffMode) => void
  onUpdateChatSystemPrompt: (prompt: string) => void
  onUpdateRollingSummary: (summary: string) => void
  onToggleChatUncensored?: (uncensored: boolean) => void
}

const MODE_INFO: Array<{ id: HandoffMode; title: string; desc: string }> = [
  {
    id: 'full',
    title: 'Full History',
    desc: 'Sends complete conversation turns (up to max cap). Best continuity.',
  },
  {
    id: 'hybrid',
    title: 'Hybrid Digest',
    desc: 'Condenses older turns into a brief + sends the latest window verbatim.',
  },
  {
    id: 'recent',
    title: 'Recent Window',
    desc: 'Sends only the most recent messages. Lowest token use for small free tiers.',
  },
]

export function ContextInspectorDrawer({
  isOpen,
  conversation,
  activeKey,
  activeModel,
  settings,
  onClose,
  onUpdateHandoffMode,
  onUpdateChatSystemPrompt,
  onUpdateRollingSummary,
  onToggleChatUncensored,
}: ContextInspectorDrawerProps) {
  const payload = useMemo(() => {
    if (!conversation || !activeKey) return null
    return prepareContextPayload(
      conversation,
      activeKey,
      activeModel || activeKey.defaultModel,
      settings,
    )
  }, [conversation, activeKey, activeModel, settings])

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  const handleGenerateDigest = () => {
    if (!conversation) return
    const digest = buildLocalDigest(conversation.messages, 3000)
    onUpdateRollingSummary(digest)
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-xs">
      <div className="fixed inset-0" onClick={onClose} />
      <aside className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-[var(--ux-border-strong)] bg-white dark:bg-[var(--ux-surface)] shadow-2xl ultrax-animate-in">
        <div className="flex items-center justify-between border-b border-[var(--ux-border)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-red-600/15 text-red-400">
              <ArrowLeftRight className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[var(--ux-text)]">
                Context Handoff Inspector
              </h2>
              <p className="text-[11px] text-[var(--ux-text-muted)]">
                Exact memory sent when switching API keys
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--ux-text-muted)] hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Metrics */}
          {payload && (
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-[var(--ux-border)] bg-[var(--ux-bg)]/60 p-3 text-center">
                <div className="text-lg font-bold text-[var(--ux-text)]">
                  {payload.includedCount}/{payload.totalCount}
                </div>
                <div className="text-[10px] text-[var(--ux-text-muted)]">Turns sent</div>
              </div>
              <div className="rounded-xl border border-[var(--ux-border)] bg-[var(--ux-bg)]/60 p-3 text-center">
                <div className="text-lg font-bold text-red-400">
                  ~{formatTokenCount(payload.estimatedTokens)}
                </div>
                <div className="text-[10px] text-[var(--ux-text-muted)]">Est. tokens</div>
              </div>
              <div className="rounded-xl border border-[var(--ux-border)] bg-[var(--ux-bg)]/60 p-3 text-center">
                <div className="text-lg font-bold text-emerald-400">
                  {payload.droppedCount > 0 ? (payload.summaryUsed ? 'Digest' : `${payload.droppedCount} cut`) : '100%'}
                </div>
                <div className="text-[10px] text-[var(--ux-text-muted)]">Coverage</div>
              </div>
            </div>
          )}

          {/* Handoff mode selector */}
          <div>
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[var(--ux-text-muted)]">
              Context Transfer Mode
            </label>
            <div className="space-y-2">
              {MODE_INFO.map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => onUpdateHandoffMode(mode.id)}
                  className={`w-full rounded-xl border p-3 text-left transition cursor-pointer ${
                    settings.handoffMode === mode.id
                      ? 'border-red-600 bg-red-600/10'
                      : 'border-[var(--ux-border)] bg-[var(--ux-bg)]/40 hover:border-[var(--ux-border-strong)]'
                  }`}
                >
                  <div className="text-xs font-semibold text-[var(--ux-text)]">{mode.title}</div>
                  <div className="mt-0.5 text-[11px] text-[var(--ux-text-muted)]">{mode.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Per-chat Uncensored / Privacy toggle */}
          {conversation && onToggleChatUncensored && (
            <label className="flex items-start justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/[0.06] p-3.5 cursor-pointer">
              <div className="flex items-start gap-2.5 min-w-0">
                <ShieldOff className="mt-0.5 h-4 w-4 text-amber-400 shrink-0" />
                <div>
                  <div className="text-xs font-semibold text-[var(--ux-text)]">
                    Uncensored chat
                  </div>
                  <div className="mt-0.5 text-[11px] leading-snug text-[var(--ux-text-muted)]">
                    Never sends prompts from this chat to Gemini Decision 2 (auto-search or
                    reranking).
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={Boolean(conversation.uncensored)}
                onChange={(e) => onToggleChatUncensored(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-amber-500 shrink-0"
              />
            </label>
          )}

          {/* Per-chat system prompt */}
          {conversation && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--ux-text-muted)]">
                Chat System Prompt
              </label>
              <textarea
                rows={3}
                value={conversation.systemPrompt}
                onChange={(e) => onUpdateChatSystemPrompt(e.target.value)}
                placeholder="Optional instructions carried to every AI you switch to in this chat…"
                className="w-full rounded-xl border border-[var(--ux-border-strong)] bg-[var(--ux-bg)] p-3 text-xs text-[var(--ux-text)] placeholder:text-[var(--ux-text-muted)] focus:border-red-600 focus:outline-none"
              />
            </div>
          )}

          {/* Rolling summary editor */}
          {conversation && (
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-xs font-semibold uppercase tracking-wider text-[var(--ux-text-muted)]">
                  Conversation Memory Brief
                </label>
                <button
                  type="button"
                  onClick={handleGenerateDigest}
                  className="inline-flex items-center gap-1 rounded-lg bg-red-600/15 px-2 py-1 text-[10px] font-semibold text-red-400 hover:bg-red-600/25 cursor-pointer"
                >
                  <Sparkles className="h-3 w-3" />
                  Auto-digest
                </button>
              </div>
              <textarea
                rows={4}
                value={conversation.rollingSummary ?? ''}
                onChange={(e) => onUpdateRollingSummary(e.target.value)}
                placeholder="Optional pinned context summary injected when chats grow long (used in Hybrid & capped Full modes)."
                className="w-full rounded-xl border border-[var(--ux-border-strong)] bg-[var(--ux-bg)] p-3 text-xs font-mono text-[var(--ux-text)] placeholder:text-[var(--ux-text-muted)] focus:border-red-600 focus:outline-none"
              />
            </div>
          )}

          {/* Exact system instruction preview */}
          {payload?.systemInstruction && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--ux-text-muted)]">
                Handoff System Instruction Preview
              </label>
              <pre className="max-h-48 overflow-auto rounded-xl border border-[var(--ux-border)] bg-[var(--ux-bg)] p-3 text-[11px] font-mono leading-relaxed text-[var(--ux-text-secondary)] whitespace-pre-wrap">
                {payload.systemInstruction}
              </pre>
            </div>
          )}

          {/* Transcript preview */}
          {payload && payload.messages.length > 0 && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--ux-text-muted)]">
                Normalized Turns ({payload.messages.length})
              </label>
              <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                {payload.messages.map((m, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-[var(--ux-border)] bg-[var(--ux-bg)]/60 p-2.5 text-[11px]"
                  >
                    <span
                      className={`font-semibold uppercase text-[9px] tracking-wider ${
                        m.role === 'user' ? 'text-red-400' : 'text-emerald-400'
                      }`}
                    >
                      {m.role}
                    </span>
                    <p className="mt-1 line-clamp-2 text-[var(--ux-text-secondary)]">
                      {m.content || '[attachment]'}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  )
}
