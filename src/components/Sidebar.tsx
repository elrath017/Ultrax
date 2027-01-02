import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Check,
  Cloud,
  Download,
  KeyRound,
  Lock,
  MessageSquareDashed,
  MessageSquarePlus,
  Moon,
  Palette,
  PanelLeftClose,
  Pencil,
  Pin,
  Search,
  Settings,
  Sun,
  Trash2,
  Unlock,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { THEME_PRESETS } from '../config/themes'
import { isEncryptedConversation } from '../lib/cryptoVault'
import type { Conversation, ThemeId } from '../types/chat'
import { UltraxLogo } from './UltraxLogo'

interface SidebarProps {
  conversations: Conversation[]
  activeChatId: string | null
  isOpen: boolean
  theme: 'dark' | 'light'
  themeId: ThemeId
  enabledKeyCount: number
  cloudUserEmail?: string | null
  isTemporaryMode?: boolean
  generatingChatIds?: Set<string>
  chatVaultEnabled?: boolean
  hasChatVaultPin?: boolean
  onVerifyVaultPin?: (pin: string) => Promise<boolean>
  onExitVault?: () => void
  onCloseMobile: () => void
  onNewChat: () => void
  onToggleTemporaryChat?: () => void
  onSelectChat: (id: string) => void
  onRenameChat: (id: string, title: string) => void
  onTogglePin: (id: string) => void
  onToggleArchive: (id: string) => void
  onToggleVault?: (id: string) => void
  onExportChat: (id: string) => void
  onDeleteChat: (id: string) => void
  onOpenKeyVault: () => void
  onOpenCloudSync: () => void
  onOpenSettings: () => void
  onSelectTheme: (themeId: ThemeId) => void
  onToggleTheme: () => void
}

interface ChatGroup {
  label: string
  items: Conversation[]
}

function getLastActivityTimestamp(conv: Conversation): number {
  let latestMsg = 0
  for (const m of conv.messages) {
    if (typeof m.timestamp === 'number' && Number.isFinite(m.timestamp) && m.timestamp > latestMsg) {
      latestMsg = m.timestamp
    }
  }
  return latestMsg || (Number.isFinite(conv.updatedAt) ? conv.updatedAt : 0)
}

function groupConversations(items: Conversation[], useMessageActivity = false): ChatGroup[] {
  const pinned: Conversation[] = []
  const today: Conversation[] = []
  const yesterday: Conversation[] = []
  const lastWeek: Conversation[] = []
  const older: Conversation[] = []

  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const startOfYesterday = startOfToday - 86400000
  const startOfWeek = startOfToday - 6 * 86400000

  for (const conv of items) {
    const ts = useMessageActivity ? getLastActivityTimestamp(conv) : conv.updatedAt
    if (conv.pinned) {
      pinned.push(conv)
    } else if (ts >= startOfToday) {
      today.push(conv)
    } else if (ts >= startOfYesterday) {
      yesterday.push(conv)
    } else if (ts >= startOfWeek) {
      lastWeek.push(conv)
    } else {
      older.push(conv)
    }
  }

  return [
    { label: 'Pinned', items: pinned },
    { label: 'Today', items: today },
    { label: 'Yesterday', items: yesterday },
    { label: 'Previous 7 Days', items: lastWeek },
    { label: 'Older', items: older },
  ].filter((g) => g.items.length > 0)
}

export function Sidebar({
  conversations,
  activeChatId,
  isOpen,
  theme,
  themeId,
  enabledKeyCount,
  cloudUserEmail,
  isTemporaryMode = false,
  generatingChatIds,
  chatVaultEnabled = false,
  hasChatVaultPin = false,
  onVerifyVaultPin,
  onExitVault,
  onCloseMobile,
  onNewChat,
  onToggleTemporaryChat,
  onSelectChat,
  onRenameChat,
  onTogglePin,
  onToggleArchive,
  onToggleVault,
  onExportChat,
  onDeleteChat,
  onOpenKeyVault,
  onOpenCloudSync,
  onOpenSettings,
  onSelectTheme,
  onToggleTheme,
}: SidebarProps) {
  const [search, setSearch] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [showVault, setShowVault] = useState(false)
  const [vaultUnlocked, setVaultUnlocked] = useState(false)
  const [vaultPinInput, setVaultPinInput] = useState('')
  const [vaultPinError, setVaultPinError] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingTitle, setEditingTitle] = useState('')
  const [themeMenuOpen, setThemeMenuOpen] = useState(false)
  const themeMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!themeMenuOpen) return
    const onOutside = (e: MouseEvent) => {
      if (themeMenuRef.current && !themeMenuRef.current.contains(e.target as Node)) {
        setThemeMenuOpen(false)
      }
    }
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setThemeMenuOpen(false)
    }
    document.addEventListener('mousedown', onOutside)
    document.addEventListener('keydown', onEsc)
    return () => {
      document.removeEventListener('mousedown', onOutside)
      document.removeEventListener('keydown', onEsc)
    }
  }, [themeMenuOpen])

  const vaultLockTimerRef = useRef<number | null>(null)

  const clearVaultTimer = () => {
    if (vaultLockTimerRef.current !== null) {
      window.clearTimeout(vaultLockTimerRef.current)
      vaultLockTimerRef.current = null
    }
  }

  const lockVault = () => {
    clearVaultTimer()
    setShowVault(false)
    setVaultUnlocked(false)
    setVaultPinInput('')
    setVaultPinError('')
    onExitVault?.()
  }

  const exitVaultView = () => {
    // Keep unlocked for the remainder of the 10-minute session,
    // but close any currently open vaulted chat so it never stays visible outside the Vault.
    setShowVault(false)
    setVaultPinInput('')
    setVaultPinError('')
    onExitVault?.()
  }

  // Auto-lock & hide Vault if user disables it from Settings
  useEffect(() => {
    if (!chatVaultEnabled) {
      lockVault()
    }
  }, [chatVaultEnabled])

  useEffect(() => {
    return () => clearVaultTimer()
  }, [])

  const handleUnlockVaultSubmit = async () => {
    if (!onVerifyVaultPin || !vaultPinInput.trim()) return
    const ok = await onVerifyVaultPin(vaultPinInput.trim())
    if (ok) {
      setVaultUnlocked(true)
      setVaultPinInput('')
      setVaultPinError('')
      // Auto-lock after 10 minutes (also locks immediately on page refresh since state is in-memory)
      clearVaultTimer()
      vaultLockTimerRef.current = window.setTimeout(() => {
        lockVault()
      }, 10 * 60 * 1000)
    } else {
      setVaultPinError('Incorrect PIN')
      setVaultPinInput('')
    }
  }

  const archivedCount = useMemo(
    () =>
      conversations.filter(
        (c) => !c.temporary && c.messages.length > 0 && c.archived && !c.vaulted,
      ).length,
    [conversations],
  )

  const filtered = useMemo(() => {
    const base = conversations.filter((c) => {
      if (c.temporary || c.messages.length === 0) return false
      if (showVault) return vaultUnlocked && Boolean(c.vaulted)
      if (showArchived) return Boolean(c.archived) && !c.vaulted
      return !c.archived && !c.vaulted
    })
    const q = search.trim().toLowerCase()
    const matched = !q
      ? base
      : base.filter(
          (c) =>
            c.title.toLowerCase().includes(q) ||
            c.messages.some((m) => m.content.toLowerCase().includes(q)),
        )
    if (!showVault) return matched
    return [...matched].sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1
      return getLastActivityTimestamp(b) - getLastActivityTimestamp(a)
    })
  }, [conversations, search, showArchived, showVault, vaultUnlocked])

  const groups = useMemo(() => groupConversations(filtered, showVault), [filtered, showVault])

  const commitRename = (id: string) => {
    const trimmed = editingTitle.trim()
    if (trimmed) {
      onRenameChat(id, trimmed)
    }
    setEditingId(null)
    setEditingTitle('')
  }

  return (
    <>
      {/* Mobile backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 backdrop-blur-xs lg:hidden"
          onClick={onCloseMobile}
        />
      )}

      <aside
        aria-hidden={!isOpen}
        className={`fixed inset-y-0 left-0 z-40 flex w-[min(86vw,290px)] shrink-0 flex-col border-r border-[var(--ux-border)] bg-[var(--ux-sidebar)] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] transition-transform duration-200 lg:static lg:z-auto lg:translate-x-0 lg:overflow-hidden lg:pt-0 lg:pb-0 lg:transition-[width,opacity] lg:duration-200 ${
          isOpen
            ? 'translate-x-0 lg:w-[272px] lg:opacity-100'
            : '-translate-x-full pointer-events-none lg:w-0 lg:border-r-0 lg:opacity-0'
        }`}
      >
        <div className="flex h-full w-full flex-col lg:w-[272px] lg:shrink-0">
          {/* Header */}
        <div className="flex items-center justify-between px-4 pt-4 pb-3">
          <UltraxLogo size="md" />
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-lg p-1.5 text-[var(--ux-text-muted)] transition hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)] cursor-pointer"
            title="Collapse sidebar"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        </div>

        {/* New chat & temporary chat buttons */}
        <div className="px-3 pb-2 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              onNewChat()
              onCloseMobile()
            }}
            className="flex flex-1 min-w-0 items-center justify-between rounded-xl border border-[var(--ux-border)] bg-[var(--ux-surface)]/75 px-3 py-2 text-[13px] font-medium text-[var(--ux-text)] transition hover:border-[var(--ux-border-strong)] hover:bg-[var(--ux-surface-hover)]/80 active:scale-[0.99] cursor-pointer"
          >
            <span className="inline-flex items-center gap-2 min-w-0 truncate">
              <MessageSquarePlus className="h-4 w-4 text-red-400 shrink-0" />
              <span className="truncate">New chat</span>
            </span>
            <kbd className="rounded px-1.5 py-0.5 font-mono text-[9.5px] text-[var(--ux-text-muted)]/80 border border-[var(--ux-border)]/80 shrink-0">
              Ctrl+K
            </kbd>
          </button>
          {onToggleTemporaryChat && (
            <button
              type="button"
              onClick={() => {
                onToggleTemporaryChat()
                onCloseMobile()
              }}
              className={`flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-xl border transition cursor-pointer ${
                isTemporaryMode
                  ? 'border-dashed border-red-500 bg-red-600/20 text-red-300'
                  : 'border-[var(--ux-border)] bg-[var(--ux-surface)]/75 text-[var(--ux-text-muted)] hover:border-[var(--ux-border-strong)] hover:bg-[var(--ux-surface-hover)]/80 hover:text-red-400'
              }`}
              title={
                isTemporaryMode
                  ? 'End temporary chat'
                  : 'Start temporary chat (not saved to history or cloud)'
              }
              aria-label={isTemporaryMode ? 'End temporary chat' : 'Start temporary chat'}
              aria-pressed={isTemporaryMode}
            >
              <MessageSquareDashed className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Search */}
        <div className="px-3 pb-2.5 space-y-2">
          {showVault ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  exitVaultView()
                  setShowArchived(true)
                }}
                className="flex flex-1 min-w-0 items-center gap-2 rounded-lg border border-[var(--ux-border)] bg-[var(--ux-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ux-text-secondary)] transition hover:border-red-600/40 hover:text-[var(--ux-text)] cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Back to archived</span>
              </button>
              {vaultUnlocked && (
                <button
                  type="button"
                  onClick={lockVault}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-500/35 bg-red-600/15 px-2.5 py-1.5 text-[11px] font-semibold text-red-400 hover:bg-red-600 hover:text-white transition cursor-pointer shrink-0"
                  title="Lock vault immediately"
                >
                  <Lock className="h-3 w-3" />
                  Lock
                </button>
              )}
            </div>
          ) : showArchived ? (
            <button
              type="button"
              onClick={() => {
                exitVaultView()
                setShowArchived(false)
              }}
              className="flex w-full items-center gap-2 rounded-lg border border-[var(--ux-border)] bg-[var(--ux-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ux-text-secondary)] transition hover:border-red-600/40 hover:text-[var(--ux-text)] cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to chats</span>
              <span className="ml-auto rounded-full bg-[var(--ux-bg)] px-1.5 py-0.5 text-[10px] text-[var(--ux-text-muted)]">
                Archived
              </span>
            </button>
          ) : null}
          {(!showVault || vaultUnlocked) && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ux-text-muted)]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  showVault
                    ? 'Search vault…'
                    : showArchived
                      ? 'Search archived…'
                      : 'Search chats…'
                }
                className="w-full rounded-lg border border-[var(--ux-border)] bg-[var(--ux-bg)]/70 py-2 lg:py-1.5 pl-8 pr-7 text-base sm:text-xs text-[var(--ux-text)] placeholder:text-[var(--ux-text-muted)] focus:border-red-600/60 focus:outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--ux-text-muted)] hover:text-[var(--ux-text)] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* History list or Vault PIN gate */}
        <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-4">
          {showVault && !vaultUnlocked ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void handleUnlockVaultSubmit()
              }}
              className="mx-1 mt-2 rounded-2xl border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] p-4 space-y-3 text-center"
            >
              <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-red-600/15 text-red-400">
                <Lock className="h-5 w-5" />
              </div>
              <div>
                <div className="text-xs font-semibold text-[var(--ux-text)]">
                  Enter Vault PIN
                </div>
                <p className="mt-0.5 text-[11px] text-[var(--ux-text-muted)]">
                  Unlock to view hidden chats
                </p>
              </div>
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={8}
                autoFocus
                autoComplete="off"
                value={vaultPinInput}
                onChange={(e) => {
                  setVaultPinInput(e.target.value.replace(/\D/g, '').slice(0, 8))
                  setVaultPinError('')
                }}
                placeholder="••••"
                className="w-full rounded-xl border border-[var(--ux-border-strong)] bg-[var(--ux-bg)] px-3 py-2 text-center font-mono text-base tracking-[0.4em] text-[var(--ux-text)] focus:border-red-600 focus:outline-none"
              />
              {vaultPinError && (
                <p className="text-[11px] font-medium text-rose-400">{vaultPinError}</p>
              )}
              <button
                type="submit"
                disabled={vaultPinInput.length < 4}
                className="w-full rounded-xl bg-red-600 py-2 text-xs font-semibold text-white transition hover:bg-red-700 disabled:opacity-45 cursor-pointer"
              >
                Unlock Vault
              </button>
            </form>
          ) : groups.length === 0 ? (
            <div className="px-3 py-8 text-center text-xs text-[var(--ux-text-muted)]">
              {search
                ? showVault
                  ? 'No matching vault chats.'
                  : showArchived
                    ? 'No matching archived chats.'
                    : 'No matching conversations.'
                : showVault
                  ? 'Your vault is empty.'
                  : showArchived
                    ? 'No archived chats.'
                    : 'Your conversations will appear here.'}
            </div>
          ) : (
            groups.map((group) => (
              <div key={group.label}>
                <div className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--ux-text-muted)]">
                  {group.label}
                </div>
                <div className="space-y-0.5">
                  {group.items.map((conv) => {
                    const isActive = conv.id === activeChatId
                    const isEditing = editingId === conv.id
                    const isLockedEncrypted = isEncryptedConversation(conv)
                    const modelCount = isLockedEncrypted
                      ? 0
                      : new Set(
                          conv.messages
                            .filter((m) => m.role === 'assistant' && m.providerId)
                            .map((m) => `${m.providerId}:${m.model ?? ''}`),
                        ).size

                    return (
                      <div
                        key={conv.id}
                        className={`group relative flex items-center rounded-xl transition ${
                          isActive
                            ? 'bg-[var(--ux-surface-hover)] text-[var(--ux-text)]'
                            : 'text-[var(--ux-text-secondary)] hover:bg-[var(--ux-surface-hover)]/70 hover:text-[var(--ux-text)]'
                        }`}
                      >
                        {isEditing ? (
                          <input
                            autoFocus
                            value={editingTitle}
                            onChange={(e) => setEditingTitle(e.target.value)}
                            onBlur={() => commitRename(conv.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitRename(conv.id)
                              if (e.key === 'Escape') {
                                setEditingId(null)
                                setEditingTitle('')
                              }
                            }}
                            className="w-full rounded-lg border border-red-600 bg-[var(--ux-bg)] px-2.5 py-2 text-xs text-[var(--ux-text)] focus:outline-none"
                          />
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                if (isLockedEncrypted) {
                                  onOpenCloudSync()
                                  onCloseMobile()
                                  return
                                }
                                onSelectChat(conv.id)
                                onCloseMobile()
                              }}
                              className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-2 text-left text-[13px] cursor-pointer"
                            >
                              {generatingChatIds?.has(conv.id) && (
                                <span
                                  className="h-2 w-2 shrink-0 rounded-full bg-red-400 animate-pulse"
                                  title="Generating response…"
                                />
                              )}
                              {isLockedEncrypted ? (
                                <Lock className="h-3 w-3 shrink-0 text-amber-400" />
                              ) : conv.pinned ? (
                                <Pin className="h-3 w-3 shrink-0 text-red-400" />
                              ) : null}
                              <span className="truncate flex-1">
                                {isLockedEncrypted ? 'Locked Vault Chat (unlock Cloud Vault)' : conv.title}
                              </span>
                              {modelCount > 1 && (
                                <span
                                  className="shrink-0 rounded bg-red-600/15 px-1 py-0.5 font-mono text-[9px] font-semibold text-red-400 group-hover:hidden"
                                  title={`${modelCount} models contributed to this chat`}
                                >
                                  {modelCount} AI
                                </span>
                              )}
                            </button>

                            {/* Actions: visible on active row on touch/mobile, hover on desktop */}
                            <div
                              className={`${
                                isActive ? 'flex' : 'hidden'
                              } items-center gap-0.5 pr-1.5 lg:hidden lg:group-hover:flex shrink-0`}
                            >
                              {!isLockedEncrypted && (
                                <>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      onTogglePin(conv.id)
                                    }}
                                    className={`rounded-md p-1.5 lg:p-1 transition cursor-pointer ${
                                      conv.pinned
                                        ? 'text-red-400'
                                        : 'text-[var(--ux-text-muted)] hover:bg-[var(--ux-bg)] hover:text-red-400'
                                    }`}
                                    title={conv.pinned ? 'Unpin' : 'Pin'}
                                  >
                                    <Pin className={`h-3.5 w-3.5 lg:h-3 lg:w-3 ${conv.pinned ? 'fill-current' : ''}`} />
                                  </button>
                                  {!showVault && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation()
                                        onToggleArchive(conv.id)
                                      }}
                                      className="rounded-md p-1.5 lg:p-1 text-[var(--ux-text-muted)] hover:bg-[var(--ux-bg)] hover:text-[var(--ux-text)] cursor-pointer"
                                      title={conv.archived ? 'Unarchive chat' : 'Archive chat'}
                                      aria-label={conv.archived ? 'Unarchive chat' : 'Archive chat'}
                                    >
                                      {conv.archived ? (
                                        <ArchiveRestore className="h-3.5 w-3.5 lg:h-3 lg:w-3" />
                                      ) : (
                                        <Archive className="h-3.5 w-3.5 lg:h-3 lg:w-3" />
                                      )}
                                    </button>
                                  )}
                                  {chatVaultEnabled && hasChatVaultPin && onToggleVault && (showArchived || showVault) && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation()
                                        onToggleVault(conv.id)
                                      }}
                                      className="rounded-md p-1.5 lg:p-1 text-[var(--ux-text-muted)] hover:bg-red-600/15 hover:text-red-400 cursor-pointer"
                                      title={conv.vaulted ? 'Remove from Vault (move to Archived)' : 'Move to Private Vault'}
                                      aria-label={conv.vaulted ? 'Remove from Vault' : 'Move to Private Vault'}
                                    >
                                      {conv.vaulted ? (
                                        <Unlock className="h-3.5 w-3.5 lg:h-3 lg:w-3" />
                                      ) : (
                                        <Lock className="h-3.5 w-3.5 lg:h-3 lg:w-3" />
                                      )}
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      setEditingId(conv.id)
                                      setEditingTitle(conv.title)
                                    }}
                                    className="rounded-md p-1.5 lg:p-1 text-[var(--ux-text-muted)] hover:bg-[var(--ux-bg)] hover:text-[var(--ux-text)] cursor-pointer"
                                    title="Rename"
                                  >
                                    <Pencil className="h-3.5 w-3.5 lg:h-3 lg:w-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      onExportChat(conv.id)
                                    }}
                                    className="hidden sm:inline-flex rounded-md p-1.5 lg:p-1 text-[var(--ux-text-muted)] hover:bg-[var(--ux-bg)] hover:text-[var(--ux-text)] cursor-pointer"
                                    title="Export Markdown"
                                  >
                                    <Download className="h-3.5 w-3.5 lg:h-3 lg:w-3" />
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  onDeleteChat(conv.id)
                                }}
                                className="rounded-md p-1.5 lg:p-1 text-[var(--ux-text-muted)] hover:bg-rose-500/15 hover:text-rose-400 cursor-pointer"
                                title="Delete"
                              >
                                <Trash2 className="h-3.5 w-3.5 lg:h-3 lg:w-3" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer controls */}
        <div className="border-t border-[var(--ux-border)] p-3 space-y-1.5">
          {!showArchived && !showVault && (archivedCount > 0 || (chatVaultEnabled && hasChatVaultPin)) && (
            <button
              type="button"
              onClick={() => setShowArchived(true)}
              className="flex w-full items-center justify-between rounded-xl px-3 py-1.5 text-xs font-medium text-[var(--ux-text-secondary)] transition hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)] cursor-pointer"
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <Archive className="h-4 w-4 shrink-0 text-[var(--ux-text-muted)]" />
                <span className="truncate">Archived chats</span>
              </span>
              {archivedCount > 0 && (
                <span className="rounded-full bg-[var(--ux-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ux-text-muted)] border border-[var(--ux-border)] shrink-0">
                  {archivedCount}
                </span>
              )}
            </button>
          )}
          {showArchived && !showVault && chatVaultEnabled && hasChatVaultPin && (
            <button
              type="button"
              onClick={() => {
                setShowVault(true)
                setVaultPinError('')
              }}
              className="flex w-full items-center justify-between rounded-xl px-3 py-1.5 text-xs font-medium text-[var(--ux-text)] transition hover:bg-red-600/12 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                {vaultUnlocked ? (
                  <Unlock className="h-4 w-4 shrink-0 text-emerald-400" />
                ) : (
                  <Lock className="h-4 w-4 shrink-0 text-red-400" />
                )}
                <span className="truncate">Private Vault</span>
              </span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase shrink-0 ${
                  vaultUnlocked
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : 'bg-red-600/15 text-red-400'
                }`}
              >
                {vaultUnlocked ? 'Open' : 'PIN'}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenCloudSync}
            className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium text-[var(--ux-text)] transition hover:bg-[var(--ux-surface-hover)] cursor-pointer"
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <Cloud className={`h-4 w-4 shrink-0 ${cloudUserEmail ? 'text-emerald-400' : 'text-red-400'}`} />
              <span className="truncate">{cloudUserEmail || 'Cloud Sync & Vault'}</span>
            </span>
            {cloudUserEmail ? (
              <span className="h-2 w-2 rounded-full bg-emerald-400 shrink-0" title="Synced" />
            ) : (
              <span className="rounded-full bg-red-600/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-red-400 shrink-0">
                Free
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenKeyVault}
            className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium text-[var(--ux-text)] transition hover:bg-[var(--ux-surface-hover)] cursor-pointer"
          >
            <span className="inline-flex items-center gap-2.5">
              <KeyRound className="h-4 w-4 text-red-400" />
              API Keys & Providers
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                enabledKeyCount > 0
                  ? 'bg-emerald-500/15 text-emerald-400'
                  : 'bg-amber-500/15 text-amber-400'
              }`}
            >
              {enabledKeyCount}
            </span>
          </button>

          <div className="relative flex items-center gap-1.5" ref={themeMenuRef}>
            <button
              type="button"
              onClick={onOpenSettings}
              className="flex flex-1 items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[var(--ux-text-secondary)] transition hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)] cursor-pointer"
            >
              <Settings className="h-4 w-4" />
              Settings
            </button>
            <button
              type="button"
              onClick={() => setThemeMenuOpen((v) => !v)}
              className={`flex items-center justify-center rounded-xl p-2 transition cursor-pointer ${
                themeMenuOpen
                  ? 'bg-red-600/18 text-red-400'
                  : 'text-[var(--ux-text-secondary)] hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)]'
              }`}
              title="Choose color theme"
              aria-label="Choose color theme"
              aria-expanded={themeMenuOpen}
            >
              <Palette className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              className="flex items-center justify-center rounded-xl p-2 text-[var(--ux-text-secondary)] transition hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)] cursor-pointer"
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {themeMenuOpen && (
              <div className="absolute bottom-[calc(100%+10px)] left-0 right-0 z-50 rounded-2xl border border-[var(--ux-border-strong)] bg-white dark:bg-[var(--ux-surface-elevated)] p-2.5 shadow-2xl shadow-black/50 ultrax-animate-in">
                <div className="mb-2 flex items-center justify-between px-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ux-text-muted)]">
                    Themes
                  </span>
                  <span className="text-[10px] text-[var(--ux-text-muted)]">
                    {THEME_PRESETS.length} styles
                  </span>
                </div>
                <div className="grid max-h-[50dvh] grid-cols-2 gap-1.5 overflow-y-auto pr-0.5">
                  {THEME_PRESETS.map((preset) => {
                    const active = preset.id === themeId
                    const shortName = preset.name
                      .replace(/^(Pure|Royal|Deep|Copper|Midnight)\s+/i, '')
                      .split(' ')[0]
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          onSelectTheme(preset.id)
                          setThemeMenuOpen(false)
                        }}
                        title={preset.name}
                        className={`flex items-center gap-1.5 rounded-xl border px-2 py-1.5 text-left transition cursor-pointer ${
                          active
                            ? 'border-red-500/65 bg-red-600/12 text-[var(--ux-text)]'
                            : 'border-[var(--ux-border)] bg-[var(--ux-bg)]/50 text-[var(--ux-text-secondary)] hover:border-[var(--ux-border-strong)] hover:text-[var(--ux-text)]'
                        }`}
                      >
                        <span
                          className="relative h-4.5 w-4.5 shrink-0 overflow-hidden rounded-full ring-1 ring-white/15"
                          style={{
                            background: `radial-gradient(circle at 35% 30%, ${preset.previewGlow}, ${preset.previewBg} 75%)`,
                          }}
                        >
                          <span
                            className="absolute bottom-0.5 right-0.5 h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: preset.previewAccent }}
                          />
                        </span>
                        <span className="min-w-0 flex-1 truncate text-[10.5px] font-medium">
                          {shortName}
                        </span>
                        {active && <Check className="h-3 w-3 shrink-0 text-red-400" />}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
        </div>
      </aside>
    </>
  )
}
