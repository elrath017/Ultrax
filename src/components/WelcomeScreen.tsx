import {
  ArrowUpRight,
  Code2,
  ExternalLink,
  KeyRound,
  Lightbulb,
  MessageSquareDashed,
  Plus,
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
    title: 'Write or debug code',
    prompt: 'Write a clean TypeScript debounce hook with cancellation support and explain how to test it.',
  },
  {
    icon: Lightbulb,
    title: 'Explain a concept',
    prompt: 'Explain how transformer attention works using an intuitive analogy first, then the key math.',
  },
  {
    icon: Zap,
    title: 'Plan fast',
    prompt: 'Help me architect a weekend SaaS MVP with zero monthly hosting cost and a clear launch checklist.',
  },
  {
    icon: Sparkles,
    title: 'Draft & polish',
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
    <div className="mx-auto my-auto flex w-full max-w-2xl flex-col items-center px-4 sm:px-6 py-4 sm:py-8 ultrax-animate-in">
      <div className="mb-3.5 opacity-95">
        <UltraxLogo size="lg" showText={false} />
      </div>

      <h1 className="text-center text-[1.75rem] sm:text-[2.15rem] font-semibold tracking-[-0.03em] leading-[1.12] text-[var(--ux-text)]">
        {isTemporaryMode ? (
          <>
            <span className="ultrax-gradient-text">Temporary</span> chat
          </>
        ) : (
          <>
            How can I help<span className="text-[var(--ux-text-muted)]">?</span>
          </>
        )}
      </h1>
      <p className="mt-2 max-w-md text-center text-[13px] leading-relaxed text-[var(--ux-text-muted)]">
        {isTemporaryMode
          ? 'In memory only — never saved locally or synced to cloud.'
          : 'Switch across your free API keys mid-chat without losing context.'}
      </p>

      {isTemporaryMode && (
        <div className="mt-3.5 inline-flex items-center gap-1.5 rounded-full border border-dashed border-red-500/45 bg-red-600/10 px-3 py-1 text-[11px] font-medium text-red-300">
          <MessageSquareDashed className="h-3.5 w-3.5 text-red-400 shrink-0" />
          Discarded when you exit or refresh
        </div>
      )}

      {!hasKeys ? (
        <div className="mt-6 w-full rounded-2xl border border-[var(--ux-border-strong)] bg-[var(--ux-surface)]/80 p-4 sm:p-5 backdrop-blur-sm">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 mb-3.5">
            <div>
              <h2 className="text-sm font-medium tracking-[-0.015em] text-[var(--ux-text)] flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-red-400" />
                Connect a free API key
              </h2>
              <p className="mt-0.5 text-xs text-[var(--ux-text-muted)]">
                Keys are stored locally and encrypted when synced.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenKeyVault()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl ultrax-gradient-bg px-3.5 py-2 text-xs font-medium text-white transition hover:brightness-110 active:scale-[0.98] cursor-pointer shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Add key
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
            {featuredFreeProviders.map((provider) => (
              <div
                key={provider.id}
                className="group flex flex-col justify-between rounded-xl border border-[var(--ux-border)] bg-[var(--ux-bg)]/55 p-3 transition hover:border-[var(--ux-border-strong)] hover:bg-[var(--ux-surface-hover)]/40"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <ProviderBadge providerId={provider.id} size="sm" />
                      <span className="truncate text-xs font-medium text-[var(--ux-text)]">
                        {provider.name}
                      </span>
                    </div>
                    <span className="text-[9.5px] font-medium uppercase tracking-wider text-emerald-400/90 shrink-0">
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
                    className="inline-flex items-center gap-1 text-[11px] text-[var(--ux-text-muted)] hover:text-red-400 transition"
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
        <div className="mt-7 grid w-full grid-cols-1 sm:grid-cols-2 gap-2">
          {STARTER_PROMPTS.map((item) => {
            const Icon = item.icon
            return (
              <button
                key={item.title}
                type="button"
                onClick={() => onQuickPrompt(item.prompt)}
                className="group relative flex flex-col rounded-2xl border border-[var(--ux-border)] bg-[var(--ux-surface)]/45 px-3.5 py-3 text-left transition-all duration-150 hover:border-[var(--ux-border-strong)] hover:bg-[var(--ux-surface)]/90 active:scale-[0.99] cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-[12.5px] font-medium text-[var(--ux-text)]">
                    <Icon className="h-3.5 w-3.5 text-[var(--ux-text-muted)] transition group-hover:text-red-400" />
                    {item.title}
                  </span>
                  <ArrowUpRight className="h-3.5 w-3.5 text-[var(--ux-text-muted)] opacity-0 -translate-x-0.5 translate-y-0.5 transition-all duration-150 group-hover:opacity-100 group-hover:translate-x-0 group-hover:translate-y-0" />
                </div>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-[var(--ux-text-muted)] line-clamp-2">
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
