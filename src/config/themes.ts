export type ThemeId =
  | 'crimson'
  | 'midnight'
  | 'emerald'
  | 'ocean'
  | 'amber'
  | 'amethyst'
  | 'obsidian'
  | 'cyberpunk'
  | 'teal'
  | 'sunset'
  | 'sakura'
  | 'norddark'
  | 'light'
  | 'nord'

export interface ThemePreset {
  id: ThemeId
  name: string
  description: string
  mode: 'dark' | 'light'
  /** Swatch preview colors for the Theme Picker UI */
  previewBg: string
  previewGlow: string
  previewAccent: string
  previewAccent2: string
  /** Browser status-bar / PWA meta theme-color */
  themeColor: string
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'crimson',
    name: 'Crimson Obsidian',
    description: 'Deep black with a soft red ambient glow',
    mode: 'dark',
    previewBg: '#090708',
    previewGlow: 'rgba(185, 28, 28, 0.55)',
    previewAccent: '#ef4444',
    previewAccent2: '#991b1b',
    themeColor: '#090708',
  },
  {
    id: 'midnight',
    name: 'Midnight Indigo',
    description: 'Classic Ultrax dark slate & indigo',
    mode: 'dark',
    previewBg: '#0b0c12',
    previewGlow: 'rgba(99, 102, 241, 0.5)',
    previewAccent: '#818cf8',
    previewAccent2: '#22d3ee',
    themeColor: '#0b0c12',
  },
  {
    id: 'emerald',
    name: 'Matrix Emerald',
    description: 'Obsidian dark with neon emerald accents',
    mode: 'dark',
    previewBg: '#060b09',
    previewGlow: 'rgba(16, 185, 129, 0.45)',
    previewAccent: '#34d399',
    previewAccent2: '#059669',
    themeColor: '#060b09',
  },
  {
    id: 'ocean',
    name: 'Abyssal Blue',
    description: 'Midnight navy with electric sapphire glow',
    mode: 'dark',
    previewBg: '#060911',
    previewGlow: 'rgba(59, 130, 246, 0.48)',
    previewAccent: '#60a5fa',
    previewAccent2: '#0ea5e9',
    themeColor: '#060911',
  },
  {
    id: 'amber',
    name: 'Molten Gold',
    description: 'Warm charcoal with amber-gold highlights',
    mode: 'dark',
    previewBg: '#0b0906',
    previewGlow: 'rgba(217, 119, 6, 0.48)',
    previewAccent: '#fbbf24',
    previewAccent2: '#b45309',
    themeColor: '#0b0906',
  },
  {
    id: 'amethyst',
    name: 'Royal Amethyst',
    description: 'Velvet plum-black with violet glow',
    mode: 'dark',
    previewBg: '#0a070e',
    previewGlow: 'rgba(147, 51, 234, 0.5)',
    previewAccent: '#c084fc',
    previewAccent2: '#7e22ce',
    themeColor: '#0a070e',
  },
  {
    id: 'obsidian',
    name: 'Pure AMOLED',
    description: 'True pitch black with crisp silver accents',
    mode: 'dark',
    previewBg: '#000000',
    previewGlow: 'rgba(148, 163, 184, 0.28)',
    previewAccent: '#e2e8f0',
    previewAccent2: '#64748b',
    themeColor: '#000000',
  },
  {
    id: 'cyberpunk',
    name: 'Cyber Rose',
    description: 'Neon magenta-pink glow on ink black',
    mode: 'dark',
    previewBg: '#0a060b',
    previewGlow: 'rgba(219, 39, 119, 0.5)',
    previewAccent: '#f472b6',
    previewAccent2: '#be185d',
    themeColor: '#0a060b',
  },
  {
    id: 'teal',
    name: 'Deep Teal',
    description: 'Abyssal cyan-teal calm night glow',
    mode: 'dark',
    previewBg: '#050b0c',
    previewGlow: 'rgba(13, 148, 136, 0.5)',
    previewAccent: '#2dd4bf',
    previewAccent2: '#0f766e',
    themeColor: '#050b0c',
  },
  {
    id: 'sunset',
    name: 'Copper Ember',
    description: 'Espresso black with warm burnt orange',
    mode: 'dark',
    previewBg: '#0c0705',
    previewGlow: 'rgba(234, 88, 12, 0.48)',
    previewAccent: '#fb923c',
    previewAccent2: '#c2410c',
    themeColor: '#0c0705',
  },
  {
    id: 'sakura',
    name: 'Midnight Sakura',
    description: 'Soft blossom pink on velvet dark plum',
    mode: 'dark',
    previewBg: '#0b070a',
    previewGlow: 'rgba(244, 114, 182, 0.34)',
    previewAccent: '#f9a8d4',
    previewAccent2: '#db2777',
    themeColor: '#0b070a',
  },
  {
    id: 'norddark',
    name: 'Nord Slate',
    description: 'Cool arctic dark slate with frost blue',
    mode: 'dark',
    previewBg: '#0c1017',
    previewGlow: 'rgba(56, 189, 248, 0.28)',
    previewAccent: '#7dd3fc',
    previewAccent2: '#0284c7',
    themeColor: '#0c1017',
  },
  {
    id: 'light',
    name: 'Pearl Crimson',
    description: 'Clean warm light with crisp red accents',
    mode: 'light',
    previewBg: '#faf8f8',
    previewGlow: 'rgba(220, 38, 38, 0.16)',
    previewAccent: '#dc2626',
    previewAccent2: '#991b1b',
    themeColor: '#faf8f8',
  },
  {
    id: 'nord',
    name: 'Arctic Frost',
    description: 'Minimal cool white with ocean-blue accents',
    mode: 'light',
    previewBg: '#f5f8fc',
    previewGlow: 'rgba(37, 99, 235, 0.16)',
    previewAccent: '#2563eb',
    previewAccent2: '#0284c7',
    themeColor: '#f5f8fc',
  },
]

export const DEFAULT_DARK_THEME_ID: ThemeId = 'crimson'
export const DEFAULT_LIGHT_THEME_ID: ThemeId = 'light'

export function getThemePreset(themeId?: ThemeId | string | null, fallbackMode: 'dark' | 'light' = 'dark'): ThemePreset {
  if (themeId) {
    const found = THEME_PRESETS.find((t) => t.id === themeId)
    if (found) return found
  }
  const fallbackId = fallbackMode === 'light' ? DEFAULT_LIGHT_THEME_ID : DEFAULT_DARK_THEME_ID
  return THEME_PRESETS.find((t) => t.id === fallbackId) ?? THEME_PRESETS[0]
}
