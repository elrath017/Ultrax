import type {
  ApiKeyProfile,
  AppSettings,
  Conversation,
  WebSearchMode,
  WebSearchTimeRange,
} from '../types/chat'
import { isOpenAIImageModel } from './aiClient'
import type { WebSearchResult } from './webSearch'

const DECISIONS_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/decisions'
const DECISION_MODEL = 'gemini-decision-2'
export const UNCENSORED_PATTERN = /\b(uncensored|abliterated|obliterated|heretic|dolphin|miqu|nsfw)\b/i

/**
 * Returns true if the selected API key profile, provider, or model is marked or detected
 * as uncensored (so prompts never touch Google's Decisions API).
 */
export function isUncensoredProfileOrModel(
  profile: ApiKeyProfile | null,
  model = '',
): boolean {
  if (!profile) return false
  if (profile.uncensored) return true
  if (profile.providerId === 'gradio' || profile.providerId === 'inferway') return true
  if (UNCENSORED_PATTERN.test(profile.label)) return true
  if (UNCENSORED_PATTERN.test(model)) return true
  return false
}

/**
 * Master safety gate for Gemini Decision 2.
 * Never runs when globally disabled, when the chat is marked Uncensored,
 * when the API key/provider/model is Uncensored, or for image generation.
 */
export function canUseDecisionModel(
  settings: AppSettings,
  conversation: Conversation | null,
  activeKey: ApiKeyProfile | null,
  model: string,
  hasGeminiKey: boolean,
): boolean {
  if (!settings.decisionModelEnabled) return false
  if (!hasGeminiKey || !activeKey) return false
  if (conversation?.uncensored) return false
  if (isUncensoredProfileOrModel(activeKey, model)) return false
  if (isOpenAIImageModel(activeKey.providerId, model)) return false
  return true
}

interface DecisionAnswer {
  type?: string
  noul?: number
  choice?: string
  option?: string
  probabilities?: Record<string, number>
  scores?: Record<string, number>
  score?: number
  confidence?: number
}

interface DecisionApiResponse {
  answers?: Record<string, DecisionAnswer>
}

function getTopChoice(answer?: DecisionAnswer): string | null {
  if (!answer) return null
  if (typeof answer.choice === 'string' && answer.choice) return answer.choice
  if (typeof answer.option === 'string' && answer.option) return answer.option
  const probs = answer.probabilities ?? answer.scores
  if (probs && typeof probs === 'object') {
    let bestKey: string | null = null
    let bestVal = -1
    for (const [k, v] of Object.entries(probs)) {
      if (typeof v === 'number' && v > bestVal) {
        bestVal = v
        bestKey = k
      }
    }
    return bestKey
  }
  return null
}

async function callDecisionsApi(
  geminiProfile: ApiKeyProfile,
  input: string,
  questions: Record<string, unknown>,
  preferLocalProxy: boolean,
  parentSignal?: AbortSignal,
): Promise<DecisionApiResponse | null> {
  const apiKey = geminiProfile.apiKey.trim()
  if (geminiProfile.providerId !== 'gemini' || !apiKey || !input.trim()) return null

  const useProxy = Boolean(geminiProfile.useProxy || preferLocalProxy)
  const controller = new AbortController()
  const onParentAbort = () => controller.abort()
  parentSignal?.addEventListener('abort', onParentAbort, { once: true })
  const timeout = window.setTimeout(() => controller.abort(), 4500)

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    }
    const body = JSON.stringify({
      model: DECISION_MODEL,
      input: input.slice(0, 12000),
      questions,
    })

    const res = useProxy
      ? await fetch('/api/proxy', {
          method: 'POST',
          headers: { ...headers, 'x-ultrax-target': DECISIONS_ENDPOINT },
          body,
          signal: controller.signal,
        })
      : await fetch(DECISIONS_ENDPOINT, {
          method: 'POST',
          headers,
          body,
          signal: controller.signal,
        })

    if (!res.ok) {
      const errText = await res.text().catch(() => '')
      console.warn(`[Ultrax Decision 2] HTTP ${res.status}:`, errText.slice(0, 300))
      return null
    }
    const ct = res.headers.get('content-type') || ''
    if (!ct.includes('application/json')) return null
    return (await res.json()) as DecisionApiResponse
  } catch (err) {
    // Strictly fail-open: never block or censor the user's chat
    console.warn('[Ultrax Decision 2] request error:', err)
    return null
  } finally {
    window.clearTimeout(timeout)
    parentSignal?.removeEventListener('abort', onParentAbort)
  }
}

export interface AutoSearchDecision {
  needsSearch: boolean
  mode: WebSearchMode
  timeRange: WebSearchTimeRange
  probability: number
}

/**
 * Evaluates in one ~150 ms pass whether a prompt needs live web search,
 * plus the ideal search mode (`quick` / `news` / `deep`) and freshness window.
 * Always fails open (returns null on error/block).
 */
export async function evaluateAutoSearchDecision(
  geminiProfile: ApiKeyProfile,
  userPrompt: string,
  preferLocalProxy = false,
  signal?: AbortSignal,
): Promise<AutoSearchDecision | null> {
  const result = await callDecisionsApi(
    geminiProfile,
    userPrompt,
    {
      needs_search: {
        type: 'noul',
        instructions:
          'Does answering this user prompt accurately require live, current, or recent internet search?',
        criteria: {
          true_description:
            'Needs live or recent web data: news, stock prices, weather, sports scores, current events, recent releases, or verifying up-to-date facts.',
          false_description:
            'Does not need web search: pure coding help, creative writing, timeless math, translations, or general concepts.',
        },
      },
      search_mode: {
        type: 'choice',
        instructions: 'If live search were used, which search mode fits best?',
        criteria: {
          quick: 'General up-to-date facts, docs, or single topic lookup.',
          news: 'Breaking news, today/this week market performance, sports, or current events.',
          deep: 'Broad research, comparisons, or multi-source analysis.',
        },
      },
      freshness: {
        type: 'choice',
        instructions: 'How recent do the web results need to be?',
        criteria: {
          day: 'Must be from today or the past 24 hours.',
          week: 'From the past week.',
          month: 'From the past month.',
          any: 'Recency is not strictly critical.',
        },
      },
    },
    preferLocalProxy,
    signal,
  )

  const answers = result?.answers
  if (!answers?.needs_search) return null
  const prob = typeof answers.needs_search.noul === 'number' ? answers.needs_search.noul : 0
  const rawMode = getTopChoice(answers.search_mode)
  const rawFresh = getTopChoice(answers.freshness)

  const mode: WebSearchMode =
    rawMode === 'news' || rawMode === 'deep' || rawMode === 'quick' ? rawMode : 'quick'
  const timeRange: WebSearchTimeRange =
    rawFresh === 'day' || rawFresh === 'week' || rawFresh === 'month' || rawFresh === 'any'
      ? rawFresh
      : 'auto'

  return {
    needsSearch: prob >= 0.55,
    mode,
    timeRange,
    probability: prob,
  }
}

/**
 * Sends a tiny diagnostic probe directly to `gemini-decision-2` so the user can
 * verify their key, schema, and latency in one click inside Settings.
 */
export async function testDecision2Api(
  apiKey: string,
  preferLocalProxy = false,
): Promise<{ ok: boolean; text: string }> {
  const cleanKey = apiKey.trim()
  if (!cleanKey) {
    return { ok: false, text: 'No Gemini API key available to test.' }
  }
  const started = performance.now()
  const body = JSON.stringify({
    model: DECISION_MODEL,
    input: 'What happened in the Nifty 50 stock market today?',
    questions: {
      needs_search: {
        type: 'noul',
        instructions: 'Does this question need live internet search?',
        criteria: {
          true_description: 'Requires current or recent web information.',
          false_description: 'Timeless general knowledge or creative writing.',
        },
      },
      search_mode: {
        type: 'choice',
        instructions: 'Which search mode fits best?',
        criteria: {
          quick: 'General lookup.',
          news: 'Breaking news or today markets.',
          deep: 'Deep research.',
        },
      },
    },
  })

  try {
    const res = preferLocalProxy
      ? await fetch('/api/proxy', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': cleanKey,
            'x-ultrax-target': DECISIONS_ENDPOINT,
          },
          body,
        })
      : await fetch(DECISIONS_ENDPOINT, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': cleanKey,
          },
          body,
        })

    const ms = Math.round(performance.now() - started)
    if (!res.ok) {
      const errText = await res.text().catch(() => '')
      return {
        ok: false,
        text: `HTTP ${res.status}: ${errText.slice(0, 220) || 'Decision 2 request rejected'}`,
      }
    }
    const json = (await res.json()) as DecisionApiResponse
    const prob = json.answers?.needs_search?.noul
    const mode = getTopChoice(json.answers?.search_mode)
    return {
      ok: true,
      text: `Decision 2 works! (${ms} ms · needs_search=${typeof prob === 'number' ? `${Math.round(prob * 100)}%` : '?'} · mode=${mode ?? '?'})`,
    }
  } catch (err) {
    return {
      ok: false,
      text: err instanceof Error ? err.message : 'Decision 2 test failed.',
    }
  }
}

/**
 * Scores all returned search snippets in a single parallel Decision 2 request,
 * dropping irrelevant/SEO junk while keeping at least the top 2 results.
 * Always fails open (returns the original `searchResult` untouched on error).
 */
export async function rerankSearchResultsWithDecision(
  geminiProfile: ApiKeyProfile,
  userPrompt: string,
  searchResult: WebSearchResult,
  preferLocalProxy = false,
  signal?: AbortSignal,
): Promise<WebSearchResult> {
  if (searchResult.items.length <= 2) return searchResult

  const questions: Record<string, unknown> = {}
  const docLines: string[] = [`USER QUERY: ${userPrompt.trim()}`, '']

  searchResult.items.forEach((item, idx) => {
    docLines.push(
      `[Result ${idx}] Title: ${item.title} | Date: ${item.publishedDate || 'unknown'} | URL: ${item.url}\nSnippet: ${(item.snippet || '').slice(0, 350)}`,
    )
    questions[`rel_${idx}`] = {
      type: 'noul',
      instructions: `Is Result ${idx} directly relevant, trustworthy, and useful for answering the USER QUERY (not stale spam, login wall, or unrelated SEO)?`,
    }
  })

  const response = await callDecisionsApi(
    geminiProfile,
    docLines.join('\n\n'),
    questions,
    preferLocalProxy,
    signal,
  )
  const answers = response?.answers
  if (!answers) return searchResult

  const scored = searchResult.items.map((item, idx) => {
    const ans = answers[`rel_${idx}`]
    const prob = typeof ans?.noul === 'number' ? ans.noul : 0.5
    return { item, prob }
  })

  scored.sort((a, b) => b.prob - a.prob)
  const filtered = scored.filter((entry) => entry.prob >= 0.35).map((entry) => entry.item)
  const finalItems = filtered.length >= 2 ? filtered : scored.slice(0, 2).map((entry) => entry.item)

  return {
    ...searchResult,
    items: finalItems,
    sources: finalItems.map((r) => ({
      title: r.title,
      url: r.url,
      publishedDate: r.publishedDate,
    })),
  }
}
