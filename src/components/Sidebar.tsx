import {
  Cloud,
  Download,
  KeyRound,
  MessageSquarePlus,
  Moon,
  PanelLeftClose,
  Pencil,
  Pin,
  Search,
  Settings,
  Sun,
  Trash2,
  X,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import type { Conversation } from '../types/chat'
import { UltraxLogo } from './UltraxLogo'

interface SidebarProps {
  conversations: Conversation[]
  activeChatId: string | null
  isOpen: boolean
  theme: 'dark' | 'light'
  enabledKeyCount: number
  cloudUserEmail?: string | null
  onCloseMobile: () => void
  onNewChat: () => void
  onSelectChat: (id: string) => void
  onRenameChat: (id: string, title: string) => void
  onTogglePin: (id: string) => void
  onExportChat: (id: string) => void
  onDeleteChat: (id: string) => void
  onOpenKeyVault: () => void
  onOpenCloudSync: () => void
  onOpenSettings: () => void
  onToggleTheme: () => void
}

interface ChatGroup {
  label: string
  items: Conversation[]
}

function groupConversations(items: Conversation[]): ChatGroup[] {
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
    if (conv.pinned) {
      pinned.push(conv)
    } else if (conv.updatedAt >= startOfToday) {
      today.push(conv)
    } else if (conv.updatedAt >= startOfYesterday) {
      yesterday.push(conv)
    } else if (conv.updatedAt >= startOfWeek) {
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
  enabledKeyCount,
  cloudUserEmail,
  onCloseMobile,
  onNewChat,
  onSelectChat,
  onRenameChat,
  onTogglePin,
  onExportChat,
  onDeleteChat,
  onOpenKeyVault,
  onOpenCloudSync,
  onOpenSettings,
  onToggleTheme,
}: SidebarProps) {
  const [search, setSearch] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingTitle, setEditingTitle] = useState('')

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return conversations
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q)),
    )
  }, [conversations, search])

  const groups = useMemo(() => groupConversations(filtered), [filtered])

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

        {/* New chat button */}
        <div className="px-3 pb-2.5">
          <button
            type="button"
            onClick={() => {
              onNewChat()
              onCloseMobile()
            }}
            className="flex w-full items-center justify-between rounded-xl border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] px-3.5 py-2.5 text-sm font-medium text-[var(--ux-text)] shadow-sm transition hover:border-indigo-500/40 hover:bg-[var(--ux-surface-hover)] cursor-pointer"
          >
            <span className="inline-flex items-center gap-2.5">
              <MessageSquarePlus className="h-4 w-4 text-indigo-400" />
              New chat
            </span>
            <kbd className="rounded bg-[var(--ux-bg)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--ux-text-muted)] border border-[var(--ux-border)]">
              Ctrl+K
            </kbd>
          </button>
        </div>

        {/* Search */}
        <div className="px-3 pb-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ux-text-muted)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search chats…"
              className="w-full rounded-lg border border-[var(--ux-border)] bg-[var(--ux-bg)]/70 py-2 lg:py-1.5 pl-8 pr-7 text-base sm:text-xs text-[var(--ux-text)] placeholder:text-[var(--ux-text-muted)] focus:border-indigo-500/60 focus:outline-none"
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
        </div>

        {/* History list */}
        <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-4">
          {groups.length === 0 ? (
            <div className="px-3 py-8 text-center text-xs text-[var(--ux-text-muted)]">
              {search ? 'No matching conversations.' : 'Your conversations will appear here.'}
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
                    const modelCount = new Set(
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
                            className="w-full rounded-lg border border-indigo-500 bg-[var(--ux-bg)] px-2.5 py-2 text-xs text-[var(--ux-text)] focus:outline-none"
                          />
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                onSelectChat(conv.id)
                                onCloseMobile()
                              }}
                              className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-2 text-left text-[13px] cursor-pointer"
                            >
                              {conv.pinned && (
                                <Pin className="h-3 w-3 shrink-0 text-indigo-400" />
                              )}
                              <span className="truncate flex-1">{conv.title}</span>
                              {modelCount > 1 && (
                                <span
                                  className="shrink-0 rounded bg-indigo-500/15 px-1 py-0.5 font-mono text-[9px] font-semibold text-indigo-400 group-hover:hidden"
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
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  onTogglePin(conv.id)
                                }}
                                className={`rounded-md p-1.5 lg:p-1 transition cursor-pointer ${
                                  conv.pinned
                                    ? 'text-indigo-400'
                                    : 'text-[var(--ux-text-muted)] hover:bg-[var(--ux-bg)] hover:text-indigo-400'
                                }`}
                                title={conv.pinned ? 'Unpin' : 'Pin'}
                              >
                                <Pin className={`h-3.5 w-3.5 lg:h-3 lg:w-3 ${conv.pinned ? 'fill-current' : ''}`} />
                              </button>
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
          <button
            type="button"
            onClick={onOpenCloudSync}
            className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium text-[var(--ux-text)] transition hover:bg-[var(--ux-surface-hover)] cursor-pointer"
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <Cloud className={`h-4 w-4 shrink-0 ${cloudUserEmail ? 'text-emerald-400' : 'text-indigo-400'}`} />
              <span className="truncate">{cloudUserEmail || 'Cloud Sync & Vault'}</span>
            </span>
            {cloudUserEmail ? (
              <span className="h-2 w-2 rounded-full bg-emerald-400 shrink-0" title="Synced" />
            ) : (
              <span className="rounded-full bg-indigo-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-indigo-400 shrink-0">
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
              <KeyRound className="h-4 w-4 text-indigo-400" />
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

          <div className="flex items-center gap-1.5">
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
              onClick={onToggleTheme}
              className="flex items-center justify-center rounded-xl p-2 text-[var(--ux-text-secondary)] transition hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)] cursor-pointer"
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
        </div>
      </aside>
    </>
  )
}
