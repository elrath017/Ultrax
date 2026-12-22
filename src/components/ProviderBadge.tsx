import type { ReactNode } from 'react'
import { getProviderPreset } from '../config/providers'
import type { ProviderId } from '../types/chat'

interface ProviderBadgeProps {
  providerId: ProviderId
  size?: 'xs' | 'sm' | 'md' | 'lg'
  showName?: boolean
  fullName?: boolean
}

function getProviderGlyph(providerId: ProviderId): ReactNode {
  switch (providerId) {
    case 'gemini':
      // Iconic 4-point Gemini sparkle star
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className="h-[68%] w-[68%]" aria-hidden="true">
          <path d="M12 1.8c.55 5.45 4.75 9.65 10.2 10.2-5.45.55-9.65 4.75-10.2 10.2-.55-5.45-4.75-9.65-10.2-10.2 5.45-.55 9.65-4.75 10.2-10.2Z" />
        </svg>
      )

    case 'groq':
      // Clean geometric Groq rounded G mark
      return (
        <svg viewBox="0 0 24 24" fill="none" className="h-[64%] w-[64%]" aria-hidden="true">
          <path
            d="M12.2 4.5a7.5 7.5 0 1 0 7.3 9.2h-6.8"
            stroke="currentColor"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="17.8" cy="7.5" r="1.8" fill="currentColor" />
        </svg>
      )

    case 'openrouter':
      // OpenRouter branching route mark
      return (
        <svg viewBox="0 0 24 24" fill="none" className="h-[66%] w-[66%]" aria-hidden="true">
          <path
            d="M4 12h5.2c1.4 0 2.6-.7 3.4-1.9l1.3-2C14.7 6.9 15.9 6.2 17.3 6.2H20M9.2 12c1.4 0 2.6.7 3.4 1.9l1.3 2c.8 1.2 2 1.9 3.4 1.9H20"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="m17.5 3.6 2.7 2.6-2.7 2.6M17.5 15.2l2.7 2.6-2.7 2.6"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )

    case 'cerebras':
      // Stylized wafer-grid burst mark for Cerebras
      return (
        <svg viewBox="0 0 24 24" fill="none" className="h-[66%] w-[66%]" aria-hidden="true">
          <rect x="4" y="4" width="6.5" height="6.5" rx="1.6" fill="currentColor" />
          <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6" fill="currentColor" fillOpacity="0.65" />
          <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6" fill="currentColor" fillOpacity="0.65" />
          <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6" fill="currentColor" />
          <circle cx="12" cy="12" r="2.2" fill="currentColor" />
        </svg>
      )

    case 'mistral':
      // Iconic stepped/pixelated Mistral "M" mark
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className="h-[66%] w-[66%]" aria-hidden="true">
          <rect x="3" y="4.5" width="3.5" height="3.5" />
          <rect x="17.5" y="4.5" width="3.5" height="3.5" />
          <rect x="3" y="8" width="7" height="3.5" />
          <rect x="14" y="8" width="7" height="3.5" />
          <rect x="3" y="11.5" width="18" height="3.5" />
          <rect x="3" y="15" width="3.5" height="4.5" />
          <rect x="10.25" y="15" width="3.5" height="4.5" />
          <rect x="17.5" y="15" width="3.5" height="4.5" />
        </svg>
      )

    case 'github':
      // Classic GitHub Octocat silhouette
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className="h-[70%] w-[70%]" aria-hidden="true">
          <path d="M12 2.2A9.8 9.8 0 0 0 8.9 21.3c.49.09.67-.21.67-.47v-1.66c-2.73.59-3.3-1.31-3.3-1.31-.45-1.14-1.09-1.44-1.09-1.44-.89-.61.07-.6.07-.6.98.07 1.5 1.01 1.5 1.01.88 1.5 2.3 1.07 2.86.82.09-.64.34-1.07.62-1.32-2.18-.25-4.47-1.09-4.47-4.85 0-1.07.38-1.95 1.01-2.63-.1-.25-.44-1.25.1-2.6 0 0 .82-.26 2.7 1a9.35 9.35 0 0 1 4.92 0c1.87-1.26 2.7-1 2.7-1 .53 1.35.2 2.35.1 2.6.63.68 1 1.56 1 2.63 0 3.77-2.3 4.6-4.49 4.84.35.31.67.91.67 1.83v2.72c0 .26.18.57.68.47A9.8 9.8 0 0 0 12 2.2Z" />
        </svg>
      )

    case 'huggingface':
      // Friendly Hugging Face emblem
      return (
        <svg viewBox="0 0 24 24" fill="none" className="h-[70%] w-[70%]" aria-hidden="true">
          <circle cx="12" cy="12" r="8.2" stroke="currentColor" strokeWidth="2.1" />
          <circle cx="9.2" cy="10.2" r="1.25" fill="currentColor" />
          <circle cx="14.8" cy="10.2" r="1.25" fill="currentColor" />
          <path
            d="M8.5 13.8a4.2 4.2 0 0 0 7 0"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      )

    case 'cohere':
      // Iconic Cohere pill capsules mark
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className="h-[66%] w-[66%]" aria-hidden="true">
          <rect x="3.5" y="5" width="12.5" height="6" rx="3" />
          <circle cx="18.2" cy="8" r="2.6" fillOpacity="0.72" />
          <rect x="3.5" y="13.2" width="7.2" height="5.8" rx="2.9" fillOpacity="0.82" />
          <rect x="12.5" y="13.2" width="8" height="5.8" rx="2.9" />
        </svg>
      )

    case 'together':
      // Together AI connected spheres mark
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className="h-[66%] w-[66%]" aria-hidden="true">
          <circle cx="9" cy="12" r="4.6" />
          <circle cx="15.8" cy="8.2" r="3.4" fillOpacity="0.75" />
          <circle cx="15.8" cy="15.8" r="3.4" fillOpacity="0.55" />
        </svg>
      )

    case 'inferway':
      // Clean geometric upward prism / pathway mark for Inferway AI
      return (
        <svg viewBox="0 0 24 24" fill="none" className="h-[66%] w-[66%]" aria-hidden="true">
          <path
            d="M12 4v16M7 9l5-5 5 5M5.5 14.5h13"
            stroke="currentColor"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="19.2" r="1.4" fill="currentColor" />
        </svg>
      )

    case 'deepseek':
      // Stylized whale/wave emblem for DeepSeek
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className="h-[68%] w-[68%]" aria-hidden="true">
          <path d="M19.8 7.6c-.85-.55-2.05-.3-2.65.45-.75.95-1.5 1.4-2.35 1.4-1.35 0-2.15-1.6-4.25-2.75-2.4-1.3-5.6-.7-6.95 1.65-1.35 2.35-.45 5.85 1.9 7.8 2.25 1.85 5.95 2.35 8.8.95 2.15-1.05 3.65-3.1 4.15-5.35.75.1 1.55-.15 2.1-.85.55-.7.45-2.75-.75-3.3ZM9.6 12.2a1.15 1.15 0 1 1 0-2.3 1.15 1.15 0 0 1 0 2.3Z" />
        </svg>
      )

    case 'openai':
      // Classic OpenAI hexagonal swirl knot mark
      return (
        <svg viewBox="0 0 24 24" fill="none" className="h-[70%] w-[70%]" aria-hidden="true">
          <path
            d="M12 3.2c1.9 0 3.5 1.2 4.1 2.9 1.8.2 3.3 1.4 3.8 3.2.5 1.8-.1 3.6-1.4 4.8.4 1.8-.2 3.7-1.7 4.8-1.5 1.1-3.5 1.2-5 .3-1.4 1.1-3.4 1.2-5 .2-1.5-1-2.3-2.9-2-4.6-1.5-1.1-2.2-3-1.7-4.8.5-1.8 2-3.1 3.8-3.3.7-1.6 2.3-2.7 4.1-2.7Z"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <polygon
            points="12,8.4 15.1,10.2 15.1,13.8 12,15.6 8.9,13.8 8.9,10.2"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
        </svg>
      )

    case 'anthropic':
      // Iconic Claude radial sunburst / asterisk mark
      return (
        <svg viewBox="0 0 24 24" fill="none" className="h-[68%] w-[68%]" aria-hidden="true">
          <path
            d="M12 3.2v17.6M4.4 7.6l15.2 8.8M19.6 7.6 4.4 16.4M7.6 4.4l8.8 15.2M16.4 4.4 7.6 19.6M3.2 12h17.6"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
        </svg>
      )

    case 'ollama':
      // Clean Ollama minimalist llama head silhouette
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className="h-[70%] w-[70%]" aria-hidden="true">
          <path d="M8.6 3.2c-.8 0-1.4.8-1.3 2.1l.4 3.5c-1.1 1-1.7 2.4-1.7 4.1 0 3.7 2.6 6.6 6 6.6s6-2.9 6-6.6c0-1.7-.6-3.1-1.7-4.1l.4-3.5c.1-1.3-.5-2.1-1.3-2.1-.7 0-1.3.7-1.6 1.8l-.6 2.1c-.4-.1-.8-.1-1.2-.1s-.8 0-1.2.1l-.6-2.1c-.3-1.1-.9-1.8-1.6-1.8Zm1.6 9.3a1 1 0 1 1 0 2 1 1 0 0 1 0-2Zm3.6 0a1 1 0 1 1 0 2 1 1 0 0 1 0-2Z" />
        </svg>
      )

    case 'gradio':
      // Minimal orange hexagonal/node emblem for Gradio Spaces
      return (
        <svg viewBox="0 0 24 24" fill="none" className="h-[68%] w-[68%]" aria-hidden="true">
          <path
            d="M4.5 9.2 12 4.8l7.5 4.4v5.6L12 19.2l-7.5-4.4V9.2Z"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <path
            d="M4.5 9.2 12 13.5l7.5-4.3M12 13.5v5.7"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
        </svg>
      )

    case 'custom':
    default:
      // Sleek plug / sparkles icon for custom OpenAI-compatible endpoints
      return (
        <svg viewBox="0 0 24 24" fill="none" className="h-[64%] w-[64%]" aria-hidden="true">
          <path
            d="M9 3v5M15 3v5M6.5 8h11v3a5.5 5.5 0 0 1-11 0V8ZM12 16.5V21"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )
  }
}

function getBadgeBackground(providerId: ProviderId): string {
  switch (providerId) {
    case 'gemini':
      return 'linear-gradient(135deg, #4285F4 0%, #8B5CF6 55%, #06B6D4 100%)'
    case 'github':
      return 'linear-gradient(135deg, #334155 0%, #0F172A 100%)'
    case 'huggingface':
      return 'linear-gradient(135deg, #F59E0B 0%, #EA580C 100%)'
    case 'gradio':
      return 'linear-gradient(135deg, #F59E0B 0%, #D97706 100%)'
    case 'inferway':
      return 'linear-gradient(135deg, #9333EA 0%, #EC4899 100%)'
    default:
      return getProviderPreset(providerId).color
  }
}

export function ProviderBadge({
  providerId,
  size = 'sm',
  showName = false,
  fullName = false,
}: ProviderBadgeProps) {
  const preset = getProviderPreset(providerId)
  const dims =
    size === 'xs'
      ? 'h-4.5 w-4.5 rounded-[5px]'
      : size === 'md'
        ? 'h-7 w-7 rounded-lg'
        : size === 'lg'
          ? 'h-9 w-9 rounded-xl'
          : 'h-5.5 w-5.5 rounded-md'

  return (
    <span className="inline-flex items-center gap-1.5 shrink-0">
      <span
        className={`${dims} inline-flex items-center justify-center text-white shadow-sm shrink-0`}
        style={{ background: getBadgeBackground(providerId) }}
        title={preset.name}
      >
        {getProviderGlyph(providerId)}
      </span>
      {showName && (
        <span className="text-xs font-medium text-[var(--ux-text-secondary)]">
          {fullName ? preset.name : preset.shortName}
        </span>
      )}
    </span>
  )
}
