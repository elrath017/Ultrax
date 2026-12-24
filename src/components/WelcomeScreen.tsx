import {
  ArrowLeftRight,
  Code2,
  ExternalLink,
  KeyRound,
  Lightbulb,
  MessageSquareDashed,
  Plus,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react'
import { FREE_PROVIDER_ORDER, getProviderPreset } from '../config/providers'
import type { ProviderId } from '../types/chat'
import { ProviderBadge } from './ProviderBadge'
import { UltraxLogo } from './UltraxLogo'

interface WelcomeScreenProps {
  hasKeys: boolean
  isTemporaryMode?: boolean
  onQuickPrompt: (prompt: string) => void
  onOpenKeyVault: (preselectProvider?: ProviderId) => void
}

const STARTER_PROMPTS = [
  {
    icon: Code2,
    title: 'Debug or build code',
    prompt: 'Write a clean TypeScript debounce hook with cancellation support and explain how to test it.',
  },
  {
    icon: Lightbulb,
    title: 'Learn a concept deeply',
    prompt: 'Explain how transformer attention works using an intuitive analogy first, then the key math.',
  },
  {
    icon: Zap,
    title: 'Plan a project fast',
    prompt: 'Help me architect a weekend SaaS MVP with zero monthly hosting cost and a clear launch checklist.',
  },
  {
    icon: Sparkles,
    title: 'Draft & polish writing',
    prompt: 'Rewrite this idea into a crisp product pitch: an AI chat hub where free API keys share one seamless memory.',
  },
]

export function WelcomeScreen({
  hasKeys,
  isTemporaryMode = false,
  onQuickPrompt,
  onOpenKeyVault,
}: WelcomeScreenProps) {
  const featuredFreeProviders = FREE_PROVIDER_ORDER.slice(0, 6).map((id) => getProviderPreset(id))

  return (
    <div className="mx-auto my-auto flex w-full max-w-3xl flex-col items-center px-4 py-3 sm:py-4">
      <div className="mb-2">
        <UltraxLogo size="lg" showText={false} />
      </div>

      <h1 className="text-center text-2xl sm:text-4xl font-bold tracking-tight text-[var(--ux-text)]">
        {isTemporaryMode ? (
          <>
            <span className="ultrax-gradient-text">Temporary</span> Chat
          </>
        ) : (
          <>
            Welcome to <span className="ultrax-gradient-text">Ultrax</span>
          </>
        )}
      </h1>
      <p className="mt-1.5 max-w-xl text-center text-xs sm:text-sm leading-relaxed text-[var(--ux-text-secondary)]">
        {isTemporaryMode
          ? "This chat stays strictly in memory — it won't appear in your sidebar, local storage, or cloud sync, and is discarded when you leave or refresh."
          : 'One sleek chat interface for all your free API keys. Switch between Gemini, Groq, OpenRouter, Cerebras, Mistral, and more mid-conversation — the next AI instantly gets the full history.'}
      </p>

      {isTemporaryMode && (
        <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-dashed border-red-500/50 bg-red-600/12 px-3.5 py-1 text-[11px] font-medium text-red-300">
          <MessageSquareDashed className="h-3.5 w-3.5 text-red-400 shrink-0" />
          Not saved locally or synced to cloud
        </div>
      )}

      {/* Feature pills */}
      <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ux-border)] bg-[var(--ux-surface)] px-3 py-1 text-[var(--ux-text-secondary)]">
          <ArrowLeftRight className="h-3.5 w-3.5 text-red-400" />
          Seamless context handoff
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ux-border)] bg-[var(--ux-surface)] px-3 py-1 text-[var(--ux-text-secondary)]">
          <Zap className="h-3.5 w-3.5 text-amber-400" />
          Auto-switch on 429 rate limits
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ux-border)] bg-[var(--ux-surface)] px-3 py-1 text-[var(--ux-text-secondary)]">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
          100% local key storage
        </span>
      </div>

      {!hasKeys ? (
        <div className="mt-3.5 w-full rounded-3xl border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] p-3.5 sm:p-4 shadow-xl shadow-black/15">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 mb-3">
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-[var(--ux-text)] flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-red-400" />
                Connect a free API key to begin
              </h2>
              <p className="mt-0.5 text-[11px] sm:text-xs text-[var(--ux-text-muted)]">
                Add one or several free keys — swap them anytime inside the same chat.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenKeyVault()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl ultrax-gradient-bg px-3.5 py-1.5 sm:py-2 text-xs font-semibold text-white shadow-md shadow-red-600/20 transition hover:brightness-110 cursor-pointer shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Custom / Any Key
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
            {featuredFreeProviders.map((provider) => (
              <div
                key={provider.id}
                className="group flex flex-col justify-between rounded-2xl border border-[var(--ux-border)] bg-[var(--ux-bg)]/60 p-3 transition hover:border-red-600/40"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <ProviderBadge providerId={provider.id} size="sm" />
                      <span className="truncate text-xs font-semibold text-[var(--ux-text)]">
                        {provider.name}
                      </span>
                    </div>
                    <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-emerald-400 shrink-0">
                      Free
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-snug text-[var(--ux-text-muted)] line-clamp-2">
                    {provider.freeNote}
                  </p>
                </div>

                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <a
                    href={provider.getKeyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-red-400 hover:text-red-300"
                  >
                    Get key
                    <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => onOpenKeyVault(provider.id)}
                    className="rounded-lg bg-[var(--ux-surface-hover)] px-2.5 py-1 text-[11px] font-medium text-[var(--ux-text)] transition hover:bg-red-600 hover:text-white cursor-pointer"
                  >
                    Connect
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="mt-5 grid w-full grid-cols-1 sm:grid-cols-2 gap-2.5">
          {STARTER_PROMPTS.map((item) => {
            const Icon = item.icon
            return (
              <button
                key={item.title}
                type="button"
                onClick={() => onQuickPrompt(item.prompt)}
                className="group rounded-2xl border border-[var(--ux-border)] bg-[var(--ux-surface)] p-3.5 text-left transition hover:border-red-600/40 hover:bg-[var(--ux-surface-hover)]/70 cursor-pointer"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ux-text)]">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-red-600/15 text-red-400 transition group-hover:scale-105">
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  {item.title}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[var(--ux-text-muted)] line-clamp-2">
                  {item.prompt}
                </p>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
