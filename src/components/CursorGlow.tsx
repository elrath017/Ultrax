import { useEffect, useRef } from 'react'

interface CursorGlowProps {
  enabled: boolean
}

/**
 * Lightweight, GPU-composited ambient cursor spotlight that automatically adapts
 * to the active theme via `--ux-accent-rgb`. Uses direct DOM transforms inside
 * requestAnimationFrame (zero React re-renders per mouse move) and disables
 * itself automatically on touch devices and reduced-motion setups.
 */
export function CursorGlow({ enabled }: CursorGlowProps) {
  const glowRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = glowRef.current
    if (!enabled || !el || typeof window === 'undefined') {
      if (el) el.style.opacity = '0'
      return
    }

    const finePointer = window.matchMedia('(pointer: fine)').matches
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!finePointer || reducedMotion) {
      el.style.opacity = '0'
      return
    }

    let targetX = window.innerWidth / 2
    let targetY = window.innerHeight / 2
    let currentX = targetX
    let currentY = targetY
    let visible = false
    let rafId = 0

    const stopLoop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId)
        rafId = 0
      }
    }

    const tick = () => {
      const dx = targetX - currentX
      const dy = targetY - currentY
      currentX += dx * 0.14
      currentY += dy * 0.14
      el.style.transform = `translate3d(${currentX - 240}px, ${currentY - 240}px, 0)`

      if (visible && (Math.abs(dx) > 0.25 || Math.abs(dy) > 0.25)) {
        rafId = window.requestAnimationFrame(tick)
      } else {
        currentX = targetX
        currentY = targetY
        el.style.transform = `translate3d(${currentX - 240}px, ${currentY - 240}px, 0)`
        rafId = 0
      }
    }

    const ensureLoop = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(tick)
      }
    }

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return
      targetX = e.clientX
      targetY = e.clientY
      if (!visible) {
        visible = true
        currentX = targetX
        currentY = targetY
        el.style.transform = `translate3d(${currentX - 240}px, ${currentY - 240}px, 0)`
        el.style.opacity = '1'
      } else {
        ensureLoop()
      }
    }

    const onLeave = () => {
      visible = false
      el.style.opacity = '0'
      stopLoop()
    }

    window.addEventListener('pointermove', onPointerMove, { passive: true })
    document.addEventListener('pointerleave', onLeave)
    window.addEventListener('blur', onLeave)

    return () => {
      stopLoop()
      window.removeEventListener('pointermove', onPointerMove)
      document.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('blur', onLeave)
    }
  }, [enabled])

  return (
    <div
      ref={glowRef}
      aria-hidden="true"
      className="ultrax-cursor-glow pointer-events-none fixed left-0 top-0 z-[5] h-[480px] w-[480px] rounded-full opacity-0 transition-opacity duration-300 will-change-transform"
    />
  )
}
