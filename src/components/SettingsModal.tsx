import { Download, Settings, Trash2, Upload, X } from 'lucide-react'
import { useRef, useState, type ChangeEvent } from 'react'
import type { AppSettings, ExportBundle } from '../types/chat'

interface SettingsModalProps {
  isOpen: boolean
  settings: AppSettings
  onClose: () => void
  onChange: (next: AppSettings) => void
  onExportAll: (includeKeys: boolean) => void
  onImportAll: (bundle: ExportBundle) => void
  onClearAllData: () => void
}

export function SettingsModal({
  isOpen,
  settings,
  onClose,
  onChange,
  onExportAll,
  onImportAll,
  onClearAllData,
}: SettingsModalProps) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [importStatus, setImportStatus] = useState('')
  const [includeKeysOnExport, setIncludeKeysOnExport] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)

  if (!isOpen) return null

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const text = await file.text()
      const parsed = JSON.parse(text) as ExportBundle
      if (!parsed || !Array.isArray(parsed.conversations)) {
        setImportStatus('Invalid Ultrax backup file.')
        return
      }
      onImportAll(parsed)
      setImportStatus(`Imported ${parsed.conversations.length} conversation(s).`)
    } catch {
      setImportStatus('Failed to read backup JSON.')
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-6 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] shadow-2xl ultrax-animate-in">
        <div className="flex items-center justify-between border-b border-[var(--ux-border)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400">
              <Settings className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[var(--ux-text)]">Settings</h2>
              <p className="text-xs text-[var(--ux-text-muted)]">
                Tune handoff behavior, generation defaults, and backups
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-[var(--ux-text-muted)] hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)] cursor-pointer"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Generation */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ux-text-muted)]">
              Generation & Handoff
            </h3>

            <div className="rounded-2xl border border-[var(--ux-border)] bg-[var(--ux-bg)]/45 p-4 space-y-4">
              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--ux-text)]">Temperature</span>
                  <span className="font-mono text-indigo-400">{settings.temperature.toFixed(1)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.1}
                  value={settings.temperature}
                  onChange={(e) => onChange({ ...settings, temperature: Number(e.target.value) })}
                  className="w-full accent-indigo-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-[var(--ux-text-secondary)]">
                    Max turns (Full mode)
                  </label>
                  <input
                    type="number"
                    min={6}
                    max={200}
                    value={settings.maxContextMessages}
                    onChange={(e) =>
                      onChange({
                        ...settings,
                        maxContextMessages: Math.max(6, Math.min(200, Number(e.target.value) || 40)),
                      })
                    }
                    className="w-full rounded-lg border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] px-2.5 py-1.5 text-xs text-[var(--ux-text)] focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[var(--ux-text-secondary)]">
                    Recent window turns
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={60}
                    value={settings.recentWindowSize}
                    onChange={(e) =>
                      onChange({
                        ...settings,
                        recentWindowSize: Math.max(2, Math.min(60, Number(e.target.value) || 12)),
                      })
                    }
                    className="w-full rounded-lg border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] px-2.5 py-1.5 text-xs text-[var(--ux-text)] focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
                  <div>
                    <div className="font-medium text-[var(--ux-text)]">Stream responses</div>
                    <div className="text-[11px] text-[var(--ux-text-muted)]">
                      Display tokens live as they arrive
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.streaming}
                    onChange={(e) => onChange({ ...settings, streaming: e.target.checked })}
                    className="h-4 w-4 accent-indigo-500"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
                  <div>
                    <div className="font-medium text-[var(--ux-text)]">
                      Auto-fallback on HTTP 429 rate limit
                    </div>
                    <div className="text-[11px] text-[var(--ux-text-muted)]">
                      Automatically retry with your next enabled key keeping full context
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.autoFallbackOnRateLimit}
                    onChange={(e) =>
                      onChange({ ...settings, autoFallbackOnRateLimit: e.target.checked })
                    }
                    className="h-4 w-4 accent-indigo-500"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
                  <div>
                    <div className="font-medium text-[var(--ux-text)]">
                      Show switch divider banners in chat
                    </div>
                    <div className="text-[11px] text-[var(--ux-text-muted)]">
                      Marks exact points where you changed API keys or models
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.showContextDividers}
                    onChange={(e) =>
                      onChange({ ...settings, showContextDividers: e.target.checked })
                    }
                    className="h-4 w-4 accent-indigo-500"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
                  <div>
                    <div className="font-medium text-[var(--ux-text)]">
                      Tag prior turns with model name
                    </div>
                    <div className="text-[11px] text-[var(--ux-text-muted)]">
                      Prepends which AI wrote each earlier reply inside handoff context
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.includeAttributionInHandoff}
                    onChange={(e) =>
                      onChange({ ...settings, includeAttributionInHandoff: e.target.checked })
                    }
                    className="h-4 w-4 accent-indigo-500"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Global system prompt */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--ux-text-muted)]">
              Global System Prompt
            </label>
            <textarea
              rows={3}
              value={settings.globalSystemPrompt}
              onChange={(e) => onChange({ ...settings, globalSystemPrompt: e.target.value })}
              placeholder="Applied to all chats and every provider (e.g. 'Be concise and explain code clearly.')"
              className="w-full rounded-xl border border-[var(--ux-border-strong)] bg-[var(--ux-bg)] p-3 text-xs text-[var(--ux-text)] placeholder:text-[var(--ux-text-muted)] focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {/* Data management */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ux-text-muted)]">
              Backup & Data
            </h3>
            <div className="rounded-2xl border border-[var(--ux-border)] bg-[var(--ux-bg)]/45 p-4 space-y-3">
              <label className="flex items-center gap-2 text-xs text-[var(--ux-text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeKeysOnExport}
                  onChange={(e) => setIncludeKeysOnExport(e.target.checked)}
                  className="accent-indigo-500"
                />
                Include API keys when exporting JSON backup (unencrypted)
              </label>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onExportAll(includeKeysOnExport)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] px-3.5 py-2 text-xs font-medium text-[var(--ux-text)] hover:bg-[var(--ux-surface-hover)] cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Backup
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleImportFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] px-3.5 py-2 text-xs font-medium text-[var(--ux-text)] hover:bg-[var(--ux-surface-hover)] cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Import Backup
                </button>
                {confirmClear ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClearAllData()
                      setConfirmClear(false)
                      onClose()
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-600 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Confirm wipe all
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear all data
                  </button>
                )}
              </div>

              {importStatus && (
                <p className="text-xs text-indigo-400">{importStatus}</p>
              )}
            </div>
          </div>
        </div>

        <div className="flex justify-end border-t border-[var(--ux-border)] px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl ultrax-gradient-bg px-5 py-2 text-xs font-semibold text-white hover:brightness-110 cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
