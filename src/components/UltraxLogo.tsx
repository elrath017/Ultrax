import { useId } from 'react'

interface UltraxLogoProps {
  size?: 'sm' | 'md' | 'lg'
  showText?: boolean
}

export function UltraxLogo({ size = 'md', showText = true }: UltraxLogoProps) {
  const uid = useId().replace(/:/g, '')
  const dims = size === 'sm' ? 'h-6 w-6' : size === 'lg' ? 'h-13 w-13' : 'h-8 w-8'
  const textSize = size === 'sm' ? 'text-sm' : size === 'lg' ? 'text-3xl' : 'text-[17px]'

  const gradId = `ux_ring_${uid}`

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className={`${dims} flex items-center justify-center rounded-[26%] shadow-md shrink-0`}
        style={{
          backgroundColor: 'var(--ux-logo-bg)',
          boxShadow: '0 0 0 1px var(--ux-logo-ring), 0 6px 18px rgba(var(--ux-accent-rgb), 0.22)',
        }}
      >
        <svg viewBox="0 0 36 36" fill="none" className="h-full w-full" aria-hidden="true">
          <defs>
            <linearGradient id={gradId} x1="6" y1="6" x2="30" y2="30" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="var(--ux-accent-from)" />
              <stop offset="50%" stopColor="var(--ux-accent-via)" />
              <stop offset="100%" stopColor="var(--ux-accent-to)" />
            </linearGradient>
          </defs>

          {/* Clean gradient split-ring */}
          <path
            d="M8.5 18C8.5 12.75 12.75 8.5 18 8.5C21.35 8.5 24.3 10.23 26 12.85"
            stroke={`url(#${gradId})`}
            strokeWidth="2.9"
            strokeLinecap="round"
          />
          <path
            d="M27.5 18C27.5 23.25 23.25 27.5 18 27.5C14.65 27.5 11.7 25.77 10 23.15"
            stroke={`url(#${gradId})`}
            strokeWidth="2.9"
            strokeLinecap="round"
          />

          {/* Crisp centered white X with generous breathing room */}
          <path
            d="M14.7 14.7L21.3 21.3M21.3 14.7L14.7 21.3"
            stroke="#FFFFFF"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
        </svg>
      </div>
      {showText && (
        <span className={`${textSize} font-semibold tracking-[-0.03em] text-[var(--ux-text)]`}>
          Ultra<span className="ultrax-gradient-text">x</span>
        </span>
      )}
    </div>
  )
}
