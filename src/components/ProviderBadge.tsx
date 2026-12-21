import { getProviderPreset } from '../config/providers'
import type { ProviderId } from '../types/chat'

interface ProviderBadgeProps {
  providerId: ProviderId
  size?: 'xs' | 'sm' | 'md'
  showName?: boolean
}

export function ProviderBadge({ providerId, size = 'sm', showName = false }: ProviderBadgeProps) {
  const preset = getProviderPreset(providerId)
  const dims =
    size === 'xs'
      ? 'h-4 w-4 text-[9px] rounded-[5px]'
      : size === 'md'
        ? 'h-7 w-7 text-xs rounded-lg'
        : 'h-5 w-5 text-[10px] rounded-md'

  const glyph = preset.shortName.slice(0, preset.shortName === 'HF' ? 2 : 1).toUpperCase()

  return (
    <span className="inline-flex items-center gap-1.5 shrink-0">
      <span
        className={`${dims} inline-flex items-center justify-center font-bold text-white shadow-sm shrink-0`}
        style={{ backgroundColor: preset.color }}
        title={preset.name}
      >
        {glyph}
      </span>
      {showName && (
        <span className="text-xs font-medium text-[var(--ux-text-secondary)]">
          {preset.shortName}
        </span>
      )}
    </span>
  )
}
