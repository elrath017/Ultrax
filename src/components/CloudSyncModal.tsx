import {
  CheckCircle2,
  Cloud,
  CloudOff,
  Loader2,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  Unlock,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import type { User } from 'firebase/auth'
import type { EncryptedVaultBlob } from '../lib/cryptoVault'
import { formatRelativeTime } from '../lib/id'

export type CloudSyncStatus = 'disconnected' | 'syncing' | 'synced' | 'error'

interface CloudSyncModalProps {
  isOpen: boolean
  isConfigured: boolean
  user: User | null
  syncStatus: CloudSyncStatus
  syncError: string | null
  remoteVaultMeta: EncryptedVaultBlob | null
  vaultUnlocked: boolean
  vaultSyncing: boolean
  localKeyCount: number
  localChatCount: number
  onClose: () => void
  awaitingMagicLinkEmail?: boolean
  onSignInGoogle: () => Promise<void>
  onSendMagicLink: (email: string) => Promise<void>
  onCompleteMagicLink: (email: string) => Promise<void>
  onSignOut: () => Promise<void>
  onPushAllChats: () => Promise<void>
  onReplaceLocalWithCloud: () => Promise<void>
  onEncryptAndUploadVault: (passphrase: string, rememberOnDevice: boolean) => Promise<void>
  onDecryptAndLoadVault: (passphrase: string, rememberOnDevice: boolean) => Promise<void>
  onLockVault: () => Promise<void>
  onRefreshVaultMeta: () => Promise<void>
}

export function CloudSyncModal({
  isOpen,
  isConfigured,
  user,
  syncStatus,
  syncError,
  remoteVaultMeta,
  vaultUnlocked,
  vaultSyncing,
  localKeyCount,
  localChatCount,
  onClose,
  awaitingMagicLinkEmail = false,
  onSignInGoogle,
  onSendMagicLink,
  onCompleteMagicLink,
  onSignOut,
  onPushAllChats,
  onReplaceLocalWithCloud,
  onEncryptAndUploadVault,
  onDecryptAndLoadVault,
  onLockVault,
  onRefreshVaultMeta,
}: CloudSyncModalProps) {
  const [passphrase, setPassphrase] = useState('')
  const [confirmPassphrase, setConfirmPassphrase] = useState('')
  const [rememberOnDevice, setRememberOnDevice] = useState(true)
  const [mode, setMode] = useState<'unlock' | 'save'>(() => (remoteVaultMeta ? 'unlock' : 'save'))
  const [magicEmail, setMagicEmail] = useState('')
  const [magicLinkSent, setMagicLinkSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  const runAction = async (fn: () => Promise<void>, successText?: string) => {
    setBusy(true)
    setStatusMsg(null)
    try {
      await fn()
      if (successText) setStatusMsg({ ok: true, text: successText })
    } catch (err) {
      setStatusMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Operation failed.',
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-6 backdrop-blur-sm">
      <div className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] shadow-2xl ultrax-animate-in">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--ux-border)] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-600/15 text-red-400">
              <Cloud className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[var(--ux-text)]">
                Cloud Sync & Encrypted Vault
              </h2>
              <p className="text-xs text-[var(--ux-text-muted)]">
                Sync chats across PC & mobile · AES-256-GCM encrypted keys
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
          {!isConfigured ? (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-2 text-xs text-amber-200">
              <div className="flex items-center gap-2 font-semibold text-amber-300">
                <CloudOff className="h-4 w-4" />
                Firebase config not connected yet
              </div>
              <p className="leading-relaxed text-amber-100/80">
                Add your Firebase Web App credentials to <code className="font-mono">.env.local</code>{' '}
                (see <code className="font-mono">.env.example</code>) and restart/rebuild Ultrax to
                enable Google Sign-In, real-time Firestore chat sync, and the encrypted API key vault.
              </p>
            </div>
          ) : !user ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-[var(--ux-border)] bg-[var(--ux-bg)]/50 p-5 text-center space-y-3">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl ultrax-gradient-bg text-white shadow-lg shadow-red-600/20">
                  <ShieldCheck className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[var(--ux-text)]">
                    Sign in to sync Ultrax everywhere
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--ux-text-muted)]">
                    Your conversations sync in real time via Firestore. Your API keys are encrypted
                    in your browser with your passphrase <strong>before</strong> uploading — Firebase
                    never sees your plaintext keys.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runAction(onSignInGoogle)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl ultrax-gradient-bg px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-red-600/20 transition hover:brightness-110 cursor-pointer disabled:opacity-60"
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Cloud className="h-4 w-4" />
                  )}
                  Continue with Google
                </button>
              </div>

              {/* Passwordless Email Magic Link (no password needed) */}
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  if (!magicEmail.trim()) {
                    setStatusMsg({ ok: false, text: 'Enter your email address.' })
                    return
                  }
                  if (awaitingMagicLinkEmail) {
                    runAction(async () => {
                      await onCompleteMagicLink(magicEmail)
                      setMagicEmail('')
                    })
                  } else {
                    runAction(async () => {
                      await onSendMagicLink(magicEmail)
                      setMagicLinkSent(true)
                    }, 'Magic link sent! Open it from your inbox (check Spam if needed).')
                  }
                }}
                className="rounded-2xl border border-[var(--ux-border)] bg-[var(--ux-bg)]/45 p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ux-text)]">
                    <Mail className="h-3.5 w-3.5 text-red-400" />
                    {awaitingMagicLinkEmail
                      ? 'Confirm email to finish sign-in'
                      : 'Passwordless Email Magic Link'}
                  </span>
                  <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-emerald-400 shrink-0">
                    No password
                  </span>
                </div>
                <input
                  type="email"
                  value={magicEmail}
                  onChange={(e) => {
                    setMagicEmail(e.target.value)
                    setMagicLinkSent(false)
                  }}
                  placeholder="Your Google account email"
                  autoComplete="email"
                  className="w-full rounded-xl border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] px-3 py-2 text-base sm:text-xs text-[var(--ux-text)] placeholder:text-[var(--ux-text-muted)] focus:border-red-600 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] px-3 py-2 text-xs font-semibold text-[var(--ux-text)] transition hover:border-red-600/50 hover:bg-[var(--ux-surface-hover)] cursor-pointer disabled:opacity-50"
                >
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Mail className="h-3.5 w-3.5 text-red-400" />
                  )}
                  {awaitingMagicLinkEmail
                    ? 'Complete Sign-In'
                    : magicLinkSent
                      ? 'Resend Magic Link'
                      : 'Send Magic Link'}
                </button>
                <p className="text-[10px] leading-snug text-[var(--ux-text-muted)]">
                  {awaitingMagicLinkEmail
                    ? 'You opened the link in a different browser — re-enter your email once to confirm and sign in.'
                    : 'Sends a one-time expiring login link to your inbox. Signs into the same Google account where Google Sign-In isn’t available.'}
                </p>
              </form>

              <p className="text-center text-[11px] text-[var(--ux-text-muted)]">
                Local-only mode still works even if you stay signed out.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Signed-in account card */}
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--ux-border)] bg-[var(--ux-bg)]/50 p-3.5">
                <div className="flex items-center gap-3 min-w-0">
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'Account'}
                      className="h-9 w-9 rounded-full border border-[var(--ux-border-strong)]"
                    />
                  ) : (
                    <div className="flex h-9 w-9 items-center justify-center rounded-full bg-red-600/20 text-xs font-bold text-red-400">
                      {(user.email || 'U')[0].toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-[var(--ux-text)]">
                      {user.displayName || 'Signed in'}
                    </div>
                    <div className="truncate text-[11px] text-[var(--ux-text-muted)]">
                      {user.email}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => runAction(onSignOut, 'Signed out (local data kept).')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ux-border)] bg-[var(--ux-surface)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--ux-text-secondary)] hover:bg-[var(--ux-surface-hover)] hover:text-rose-400 cursor-pointer shrink-0"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign out
                </button>
              </div>

              {/* Chat Sync Status */}
              <div className="rounded-2xl border border-[var(--ux-border)] bg-[var(--ux-bg)]/45 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ux-text)]">
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${
                          syncStatus === 'synced'
                            ? 'bg-emerald-400'
                            : syncStatus === 'syncing'
                              ? 'bg-red-400 animate-pulse'
                              : 'bg-rose-400'
                        }`}
                      />
                      {syncStatus === 'synced'
                        ? 'Chats & deletions synced live'
                        : syncStatus === 'syncing'
                          ? 'Syncing chats…'
                          : 'Sync issue'}
                    </div>
                    <div className="text-[11px] text-[var(--ux-text-muted)]">
                      {localChatCount} chat(s) on this device · Text &amp; code files sync automatically
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runAction(onPushAllChats, 'All local chats uploaded to cloud.')}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-red-600/15 px-3 py-1.5 text-[11px] font-semibold text-red-400 hover:bg-red-600 hover:text-white transition cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3 w-3 ${busy ? 'animate-spin' : ''}`} />
                    Sync now
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      runAction(
                        onReplaceLocalWithCloud,
                        'Local chat list replaced with exact cloud chats.',
                      )
                    }
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] px-3 py-1.5 text-[11px] font-medium text-[var(--ux-text-secondary)] hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)] transition cursor-pointer disabled:opacity-50"
                    title="Removes any stale local chats that were deleted on another device"
                  >
                    Match cloud list
                  </button>
                </div>
              </div>

              {syncError && (
                <div className="rounded-xl bg-rose-500/10 px-3 py-2 text-xs text-rose-400">
                  {syncError}
                </div>
              )}

              {/* Encrypted API Key Vault */}
              <div className="rounded-2xl border border-[var(--ux-border-strong)] bg-[var(--ux-bg)]/50 p-4 space-y-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ux-text)]">
                      <Lock className="h-3.5 w-3.5 text-red-400" />
                      Passphrase-Encrypted API Key Vault
                    </div>
                    <p className="mt-0.5 text-[11px] text-[var(--ux-text-muted)]">
                      {remoteVaultMeta
                        ? `Cloud vault has ${remoteVaultMeta.keyCount} key(s) · updated ${formatRelativeTime(remoteVaultMeta.updatedAt)}`
                        : 'No encrypted key vault uploaded yet.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runAction(onRefreshVaultMeta)}
                    className="rounded-lg p-1.5 text-[var(--ux-text-muted)] hover:bg-[var(--ux-surface-hover)] hover:text-[var(--ux-text)] cursor-pointer"
                    title="Refresh cloud vault status"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Auto-sync active banner when unlocked */}
                {vaultUnlocked && (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2">
                    <div className="flex items-center gap-2 text-[11px] font-medium text-emerald-300 min-w-0">
                      {vaultSyncing ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                      ) : (
                        <Unlock className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <span className="truncate">
                        {vaultSyncing
                          ? 'Auto-encrypting & syncing keys…'
                          : 'Unlocked · New/edited keys auto-sync encrypted'}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => runAction(onLockVault, 'Vault locked on this device.')}
                      className="rounded-lg bg-[var(--ux-surface)] px-2 py-1 text-[10px] font-semibold text-[var(--ux-text-secondary)] hover:text-rose-400 cursor-pointer shrink-0"
                    >
                      Lock
                    </button>
                  </div>
                )}

                {/* Remember on device toggle */}
                <label className="flex items-start gap-2 rounded-xl border border-[var(--ux-border)] bg-[var(--ux-surface)]/70 px-3 py-2 text-[11px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberOnDevice}
                    onChange={(e) => setRememberOnDevice(e.target.checked)}
                    className="mt-0.5 accent-red-600"
                  />
                  <div>
                    <div className="font-medium text-[var(--ux-text)]">
                      Keep vault unlocked on this device
                    </div>
                    <div className="text-[10px] text-[var(--ux-text-muted)]">
                      Caches a non-extractable Web Crypto key in IndexedDB (never saves your passphrase).
                    </div>
                  </div>
                </label>

                {/* Mode tabs */}
                <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[var(--ux-surface)] p-1 border border-[var(--ux-border)]">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('save')
                      setStatusMsg(null)
                    }}
                    className={`rounded-lg py-1.5 text-xs font-medium transition cursor-pointer ${
                      mode === 'save'
                        ? 'bg-red-600/20 text-red-300'
                        : 'text-[var(--ux-text-muted)] hover:text-[var(--ux-text)]'
                    }`}
                  >
                    {vaultUnlocked ? `Change Passphrase (${localKeyCount})` : `Encrypt & Upload (${localKeyCount})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('unlock')
                      setStatusMsg(null)
                    }}
                    className={`rounded-lg py-1.5 text-xs font-medium transition cursor-pointer ${
                      mode === 'unlock'
                        ? 'bg-red-600/20 text-red-300'
                        : 'text-[var(--ux-text-muted)] hover:text-[var(--ux-text)]'
                    }`}
                  >
                    Unlock from Cloud
                  </button>
                </div>

                {mode === 'save' ? (
                  <div className="space-y-2.5">
                    <input
                      type="password"
                      value={passphrase}
                      onChange={(e) => setPassphrase(e.target.value)}
                      placeholder="Create / enter vault passphrase (min 6 chars)"
                      autoComplete="new-password"
                      className="w-full rounded-xl border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] px-3 py-2 text-xs text-[var(--ux-text)] focus:border-red-600 focus:outline-none"
                    />
                    <input
                      type="password"
                      value={confirmPassphrase}
                      onChange={(e) => setConfirmPassphrase(e.target.value)}
                      placeholder="Confirm passphrase"
                      autoComplete="new-password"
                      className="w-full rounded-xl border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] px-3 py-2 text-xs text-[var(--ux-text)] focus:border-red-600 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={busy || localKeyCount === 0}
                      onClick={() => {
                        if (passphrase.trim().length < 6) {
                          setStatusMsg({ ok: false, text: 'Passphrase must be at least 6 characters.' })
                          return
                        }
                        if (passphrase !== confirmPassphrase) {
                          setStatusMsg({ ok: false, text: 'Passphrases do not match.' })
                          return
                        }
                        runAction(async () => {
                          await onEncryptAndUploadVault(passphrase, rememberOnDevice)
                          setPassphrase('')
                          setConfirmPassphrase('')
                        }, `Encrypted & synced ${localKeyCount} API key(s). Future edits auto-sync automatically!`)
                      }}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl ultrax-gradient-bg px-4 py-2 text-xs font-semibold text-white hover:brightness-110 cursor-pointer disabled:opacity-50"
                    >
                      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Lock className="h-3.5 w-3.5" />}
                      Encrypt & Enable Auto-Sync ({localKeyCount})
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <input
                      type="password"
                      value={passphrase}
                      onChange={(e) => setPassphrase(e.target.value)}
                      placeholder="Enter your vault passphrase to decrypt keys"
                      autoComplete="current-password"
                      className="w-full rounded-xl border border-[var(--ux-border-strong)] bg-[var(--ux-surface)] px-3 py-2 text-xs text-[var(--ux-text)] focus:border-red-600 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={busy || !remoteVaultMeta}
                      onClick={() =>
                        runAction(async () => {
                          await onDecryptAndLoadVault(passphrase, rememberOnDevice)
                          setPassphrase('')
                        }, 'Vault unlocked — keys loaded & auto-sync enabled!')
                      }
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer disabled:opacity-50"
                    >
                      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Unlock className="h-3.5 w-3.5" />}
                      Unlock & Enable Auto-Sync
                    </button>
                  </div>
                )}

                <p className="text-[10px] leading-relaxed text-[var(--ux-text-muted)]">
                  Zero-knowledge: encrypted locally via PBKDF2-SHA256 (210k iterations) + AES-256-GCM.
                  If you forget your passphrase, your cloud vault cannot be recovered.
                </p>
              </div>
            </div>
          )}

          {statusMsg && (
            <div
              className={`flex items-start gap-2 rounded-xl px-3 py-2 text-xs ${
                statusMsg.ok
                  ? 'bg-emerald-500/10 text-emerald-400'
                  : 'bg-rose-500/10 text-rose-400'
              }`}
            >
              {statusMsg.ok && <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
              <span>{statusMsg.text}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
