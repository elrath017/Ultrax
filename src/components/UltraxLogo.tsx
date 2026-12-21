interface UltraxLogoProps {
  size?: 'sm' | 'md' | 'lg'
  showText?: boolean
}

export function UltraxLogo({ size = 'md', showText = true }: UltraxLogoProps) {
  const dims = size === 'sm' ? 'h-6 w-6' : size === 'lg' ? 'h-12 w-12' : 'h-8 w-8'
  const textSize = size === 'sm' ? 'text-sm' : size === 'lg' ? 'text-3xl' : 'text-[17px]'

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className={`${dims} relative flex items-center justify-center rounded-xl ultrax-gradient-bg shadow-lg shadow-indigo-500/20 shrink-0`}
      >
        <svg
          viewBox="0 0 32 32"
          fill="none"
          className="h-[62%] w-[62%] text-white"
          aria-hidden="true"
        >
          <path
            d="M8 7.5V17.5C8 21.9183 11.5817 25.5 16 25.5C20.4183 25.5 24 21.9183 24 17.5V7.5"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <circle cx="16" cy="11.5" r="2.6" fill="currentColor" />
        </svg>
      </div>
      {showText && (
        <span className={`${textSize} font-bold tracking-tight text-[var(--ux-text)]`}>
          Ultra<span className="ultrax-gradient-text">x</span>
        </span>
      )}
    </div>
  )
}
