import type {
  ApiKeyProfile,
  AppSettings,
  Attachment,
  ChatMessage,
  Conversation,
  PreparedContextPayload,
} from '../types/chat'
import { getProviderPreset } from '../config/providers'
import { estimateTokens } from './id'

/**
 * Generates a concise, deterministic digest of older conversation messages
 * so free-tier models with tighter rate limits / context windows still know
 * every major goal, decision, constraint, and artifact discussed earlier.
 */
export function buildLocalDigest(messages: ChatMessage[], maxChars = 2200): string {
  const usable = messages.filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content.trim() && !m.error)
  if (usable.length === 0) return ''

  const lines: string[] = []
  let usedChars = 0

  for (const msg of usable) {
    const roleLabel = msg.role === 'user' ? 'User' : msg.model ? `Assistant (${msg.model})` : 'Assistant'
    const normalized = msg.content
      .replace(/```[\s\S]*?```/g, '[code block]')
      .replace(/\s+/g, ' ')
      .trim()

    const snippet = normalized.length > 210 ? `${normalized.slice(0, 210).trimEnd()}…` : normalized
    const line = `- ${roleLabel}: ${snippet}`

    if (usedChars + line.length > maxChars) {
      lines.push(`- ... (${usable.length - lines.length} more earlier turn(s) condensed)`)
      break
    }

    lines.push(line)
    usedChars += line.length + 1
  }

  return lines.join('\n')
}

function formatTextAttachments(attachments?: Attachment[]): string {
  if (!attachments || attachments.length === 0) return ''
  const textFiles = attachments.filter((a) => a.kind === 'text')
  if (textFiles.length === 0) return ''

  return (
    '\n\n' +
    textFiles
      .map((file) => {
        const safeContent = file.data.length > 18000 ? `${file.data.slice(0, 18000)}\n...(truncated)` : file.data
        return `<attached_file name="${file.name}">\n${safeContent}\n</attached_file>`
      })
      .join('\n\n')
  )
}

/**
 * Prepares a normalized, provider-agnostic context payload for the target API key.
 * When switching keys/models mid-chat, it ensures the new AI seamlessly understands
 * the entire conversation history without leaking provider-specific errors or formatting.
 */
export function prepareContextPayload(
  conversation: Conversation,
  targetProfile: ApiKeyProfile,
  targetModel: string,
  settings: AppSettings,
): PreparedContextPayload {
  const cleanMessages = conversation.messages.filter(
    (m) => (m.role === 'user' || m.role === 'assistant') && !m.error && !m.isStreaming && (m.content.trim().length > 0 || (m.attachments && m.attachments.length > 0)),
  )

  const totalCount = cleanMessages.length
  const mode = settings.handoffMode

  let selectedMessages: ChatMessage[] = cleanMessages
  let droppedMessages: ChatMessage[] = []
  let summaryUsed: string | null = null

  if (mode === 'full') {
    const cap = Math.max(4, settings.maxContextMessages)
    if (cleanMessages.length > cap) {
      droppedMessages = cleanMessages.slice(0, cleanMessages.length - cap)
      selectedMessages = cleanMessages.slice(cleanMessages.length - cap)
      summaryUsed = conversation.rollingSummary?.trim() || buildLocalDigest(droppedMessages)
    }
  } else if (mode === 'hybrid') {
    const windowSize = Math.max(2, settings.recentWindowSize)
    if (cleanMessages.length > windowSize) {
      droppedMessages = cleanMessages.slice(0, cleanMessages.length - windowSize)
      selectedMessages = cleanMessages.slice(cleanMessages.length - windowSize)
      summaryUsed = conversation.rollingSummary?.trim() || buildLocalDigest(droppedMessages, 2600)
    }
  } else {
    // recent mode
    const windowSize = Math.max(2, settings.recentWindowSize)
    if (cleanMessages.length > windowSize) {
      droppedMessages = cleanMessages.slice(0, cleanMessages.length - windowSize)
      selectedMessages = cleanMessages.slice(cleanMessages.length - windowSize)
    }
  }

  // Detect whether prior assistant messages came from a different key/provider/model
  const priorAssistants = cleanMessages.filter((m) => m.role === 'assistant')
  const distinctPriorModels = Array.from(
    new Set(
      priorAssistants
        .map((m) => {
          if (!m.model && !m.providerId) return null
          const preset = m.providerId ? getProviderPreset(m.providerId) : null
          return [preset?.shortName ?? m.providerId, m.model].filter(Boolean).join(' ')
        })
        .filter((v): v is string => Boolean(v)),
    ),
  )

  const targetPreset = getProviderPreset(targetProfile.providerId)
  const targetLabel = `${targetPreset.shortName} (${targetModel})`
  const hasSwitchedModels =
    priorAssistants.length > 0 &&
    priorAssistants.some(
      (m) =>
        m.keyProfileId !== targetProfile.id ||
        m.providerId !== targetProfile.providerId ||
        m.model !== targetModel,
    )

  const systemParts: string[] = []

  const userGlobalPrompt = settings.globalSystemPrompt.trim()
  const chatSystemPrompt = conversation.systemPrompt.trim()
  if (userGlobalPrompt) systemParts.push(userGlobalPrompt)
  if (chatSystemPrompt) systemParts.push(chatSystemPrompt)

  if (hasSwitchedModels) {
    const prevList =
      distinctPriorModels.length > 0 ? distinctPriorModels.join(', ') : 'another AI model'
    systemParts.push(
      [
        `[Ultrax Context Handoff]`,
        `You are continuing an existing conversation in Ultrax as ${targetLabel}.`,
        `Earlier assistant turns were generated by: ${prevList}.`,
        `Maintain full continuity with the established facts, user preferences, code, naming, and decisions in the conversation history. Do not restart the conversation or mention the model switch unless the user asks.`,
      ].join('\n'),
    )
  }

  if (summaryUsed) {
    systemParts.push(
      [
        `[Summary of Earlier Conversation (${droppedMessages.length} older messages)]`,
        summaryUsed,
      ].join('\n'),
    )
  }

  const systemInstruction = systemParts.join('\n\n')

  const normalized: Array<{
    role: 'user' | 'assistant'
    content: string
    attachments?: Attachment[]
  }> = selectedMessages.map((m) => {
    let content = m.content + formatTextAttachments(m.attachments)

    if (
      settings.includeAttributionInHandoff &&
      m.role === 'assistant' &&
      (m.providerId || m.model)
    ) {
      const preset = m.providerId ? getProviderPreset(m.providerId) : null
      const tag = [preset?.shortName ?? m.providerId, m.model].filter(Boolean).join(' · ')
      content = `[Previous response by ${tag}]\n${content}`
    }

    const imageAttachments = m.attachments?.filter((a) => a.kind === 'image')
    return {
      role: m.role === 'user' ? 'user' : 'assistant',
      content,
      ...(imageAttachments && imageAttachments.length > 0 ? { attachments: imageAttachments } : {}),
    }
  })

  // Ensure the history starts cleanly on a user turn for strict providers (Gemini/Anthropic)
  if (normalized.length > 0 && normalized[0].role === 'assistant') {
    normalized.unshift({
      role: 'user',
      content: '[Context from previous assistant response follows:]',
    })
  }

  // Compute approximate token usage
  const totalText =
    systemInstruction +
    '\n' +
    normalized.map((m) => m.content).join('\n')
  const estimatedTokens = estimateTokens(totalText)

  return {
    systemInstruction,
    messages: normalized,
    summaryUsed,
    includedCount: selectedMessages.length,
    totalCount,
    droppedCount: droppedMessages.length,
    estimatedTokens,
    mode,
  }
}

/**
 * Helper to collapse consecutive same-role messages so providers that enforce
 * strict user/assistant alternation (Gemini, Anthropic) never reject handoffs.
 */
export function mergeConsecutiveTurns<T extends { role: 'user' | 'assistant'; content: string; attachments?: Attachment[] }>(
  messages: T[],
): T[] {
  const merged: T[] = []
  for (const msg of messages) {
    const prev = merged[merged.length - 1]
    if (prev && prev.role === msg.role) {
      prev.content = [prev.content, msg.content].filter(Boolean).join('\n\n')
      if (msg.attachments && msg.attachments.length > 0) {
        prev.attachments = [...(prev.attachments ?? []), ...msg.attachments]
      }
    } else {
      merged.push({
        ...msg,
        attachments: msg.attachments ? [...msg.attachments] : undefined,
      })
    }
  }
  return merged
}
