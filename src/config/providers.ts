import type { ApiKeyProfile, ProviderId, ProviderPreset } from '../types/chat'

export const PROVIDER_PRESETS: Record<ProviderId, ProviderPreset> = {
  gemini: {
    id: 'gemini',
    name: 'Google Gemini',
    shortName: 'Gemini',
    format: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    keyPlaceholder: 'AIzaSy...',
    getKeyUrl: 'https://aistudio.google.com/apikey',
    hasFreeTier: true,
    freeNote: 'Free tier on Helium, Flash & Hydrogen via AI Studio',
    color: '#4285F4',
    gradient: 'from-blue-500 to-cyan-400',
    supportsVision: true,
    defaultModel: 'gemini-helium',
    models: [
      { id: 'gemini-helium', label: 'Gemini Helium', free: true, reasoning: true, vision: true, contextWindow: '1M' },
      { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash', free: true, reasoning: true, vision: true, contextWindow: '1M' },
      { id: 'gemini-3.6-flash', label: 'Gemini 3.6 Flash', free: true, vision: true, contextWindow: '1M' },
      { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite', free: true, vision: true, contextWindow: '1M' },
      { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash-Lite', free: true, vision: true, contextWindow: '1M' },
      { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', free: true, reasoning: true, vision: true, contextWindow: '1M' },
      { id: 'gemma-4-26b-a4b-it', label: 'Gemma 4 26B', free: true, reasoning: true },
      { id: 'gemma-4-31b-it', label: 'Gemma 4 31B', free: true, reasoning: true },
      { id: 'gemini-4-neon', label: 'Gemini 4 Neon (Paid)', reasoning: true, vision: true, contextWindow: '1M' },
      { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon (Paid)', reasoning: true, vision: true, contextWindow: '1M' },
    ],
  },
  groq: {
    id: 'groq',
    name: 'Groq',
    shortName: 'Groq',
    format: 'openai',
    baseUrl: 'https://api.groq.com/openai/v1',
    keyPlaceholder: 'gsk_...',
    getKeyUrl: 'https://console.groq.com/keys',
    hasFreeTier: true,
    freeNote: 'Ultra-fast free tier (GPT-OSS, Qwen 3.8)',
    color: '#F55036',
    gradient: 'from-orange-500 to-amber-500',
    supportsVision: true,
    defaultModel: 'openai/gpt-oss-120b',
    models: [
      { id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B', free: true, reasoning: true, contextWindow: '128K' },
      { id: 'openai/gpt-oss-20b', label: 'GPT-OSS 20B (Fast)', free: true, reasoning: true, contextWindow: '128K' },
      { id: 'qwen/qwen3.8-27b', label: 'Qwen 3.8 27B', free: true, reasoning: true, vision: true, contextWindow: '128K' },
    ],
  },
  openrouter: {
    id: 'openrouter',
    name: 'OpenRouter',
    shortName: 'OpenRouter',
    format: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    keyPlaceholder: 'sk-or-v1-...',
    getKeyUrl: 'https://openrouter.ai/keys',
    hasFreeTier: true,
    freeNote: 'Auto-routes & dozens of live :free models',
    color: '#8B5CF6',
    gradient: 'from-violet-500 to-fuchsia-500',
    supportsVision: true,
    defaultModel: 'openrouter/free',
    models: [
      { id: 'openrouter/free', label: 'Auto Free Router', free: true, contextWindow: 'Varies' },
      { id: 'deepseek/deepseek-chat-v3-0324:free', label: 'DeepSeek V3 (Free)', free: true, contextWindow: '164K' },
      { id: 'deepseek/deepseek-r1:free', label: 'DeepSeek R1 (Free)', free: true, reasoning: true, contextWindow: '164K' },
      { id: 'meta-llama/llama-3.3-70b-instruct:free', label: 'Llama 3.3 70B (Free)', free: true, contextWindow: '131K' },
      { id: 'qwen/qwen-2.5-72b-instruct:free', label: 'Qwen 2.5 72B (Free)', free: true, contextWindow: '32K' },
      { id: 'mistralai/mistral-small-3.1-24b-instruct:free', label: 'Mistral Small 3.1 (Free)', free: true, contextWindow: '128K' },
    ],
  },
  cerebras: {
    id: 'cerebras',
    name: 'Cerebras',
    shortName: 'Cerebras',
    format: 'openai',
    baseUrl: 'https://api.cerebras.ai/v1',
    keyPlaceholder: 'csk-...',
    getKeyUrl: 'https://cloud.cerebras.ai',
    hasFreeTier: true,
    freeNote: 'Ultra-fast free tier (GPT-OSS, Qwen 3.8, Inkling)',
    color: '#10B981',
    gradient: 'from-emerald-500 to-teal-400',
    defaultModel: 'gpt-oss-120b',
    models: [
      { id: 'gpt-oss-120b', label: 'GPT-OSS 120B', free: true, reasoning: true, contextWindow: '65K/131K' },
      { id: 'qwen-3.8-27b', label: 'Qwen 3.8 27B', free: true, reasoning: true, contextWindow: '64K/128K' },
      { id: 'inkling-2-small', label: 'Inkling 2 Small (Preview)', free: true, contextWindow: '64K/262K' },
    ],
  },
  mistral: {
    id: 'mistral',
    name: 'Mistral AI',
    shortName: 'Mistral',
    format: 'openai',
    baseUrl: 'https://api.mistral.ai/v1',
    keyPlaceholder: '...',
    getKeyUrl: 'https://console.mistral.ai/api-keys/',
    hasFreeTier: true,
    freeNote: 'Free experiment tier on Mistral La Plateforme',
    color: '#FF7000',
    gradient: 'from-orange-500 to-red-500',
    defaultModel: 'mistral-small-latest',
    models: [
      { id: 'mistral-small-latest', label: 'Mistral Small', free: true, contextWindow: '128K' },
      { id: 'codestral-latest', label: 'Codestral', free: true, contextWindow: '256K' },
      { id: 'open-mistral-nemo', label: 'Mistral Nemo', free: true, contextWindow: '128K' },
      { id: 'mistral-large-latest', label: 'Mistral Large', contextWindow: '128K' },
    ],
  },
  github: {
    id: 'github',
    name: 'GitHub Models',
    shortName: 'GitHub',
    format: 'openai',
    baseUrl: 'https://models.inference.ai.azure.com',
    keyPlaceholder: 'ghp_... or github_pat_...',
    getKeyUrl: 'https://github.com/settings/tokens',
    hasFreeTier: true,
    freeNote: 'Free GPT-4o, Llama, Phi & DeepSeek with GitHub PAT',
    color: '#64748B',
    gradient: 'from-slate-500 to-zinc-500',
    supportsVision: true,
    defaultModel: 'gpt-4o-mini',
    models: [
      { id: 'gpt-4o-mini', label: 'GPT-4o mini', free: true, vision: true, contextWindow: '128K' },
      { id: 'gpt-4o', label: 'GPT-4o', free: true, vision: true, contextWindow: '128K' },
      { id: 'DeepSeek-R1', label: 'DeepSeek R1', free: true, reasoning: true, contextWindow: '128K' },
      { id: 'Meta-Llama-3.3-70B-Instruct', label: 'Llama 3.3 70B', free: true, contextWindow: '128K' },
      { id: 'Phi-4', label: 'Phi-4', free: true, contextWindow: '16K' },
    ],
  },
  huggingface: {
    id: 'huggingface',
    name: 'Hugging Face',
    shortName: 'HF',
    format: 'openai',
    baseUrl: 'https://router.huggingface.co/v1',
    keyPlaceholder: 'hf_...',
    getKeyUrl: 'https://huggingface.co/settings/tokens',
    hasFreeTier: true,
    freeNote: 'Free monthly inference credits across open models',
    color: '#FACC15',
    gradient: 'from-yellow-500 to-amber-500',
    defaultModel: 'meta-llama/Llama-3.3-70B-Instruct',
    models: [
      { id: 'meta-llama/Llama-3.3-70B-Instruct', label: 'Llama 3.3 70B', free: true },
      { id: 'Qwen/Qwen2.5-72B-Instruct', label: 'Qwen 2.5 72B', free: true },
      { id: 'deepseek-ai/DeepSeek-R1', label: 'DeepSeek R1', free: true, reasoning: true },
    ],
  },
  cohere: {
    id: 'cohere',
    name: 'Cohere',
    shortName: 'Cohere',
    format: 'openai',
    baseUrl: 'https://api.cohere.ai/compatibility/v1',
    keyPlaceholder: '...',
    getKeyUrl: 'https://dashboard.cohere.com/api-keys',
    hasFreeTier: true,
    freeNote: 'Free trial API key for Command models',
    color: '#39594D',
    gradient: 'from-teal-600 to-emerald-500',
    defaultModel: 'command-a-03-2025',
    models: [
      { id: 'command-a-03-2025', label: 'Command A', free: true, contextWindow: '256K' },
      { id: 'command-r-plus-08-2024', label: 'Command R+', free: true, contextWindow: '128K' },
      { id: 'command-r-08-2024', label: 'Command R', free: true, contextWindow: '128K' },
    ],
  },
  together: {
    id: 'together',
    name: 'Together AI',
    shortName: 'Together',
    format: 'openai',
    baseUrl: 'https://api.together.xyz/v1',
    keyPlaceholder: '...',
    getKeyUrl: 'https://api.together.ai/settings/api-keys',
    hasFreeTier: true,
    freeNote: 'Includes free open models & starter credits',
    color: '#0EA5E9',
    gradient: 'from-sky-500 to-blue-500',
    defaultModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo-Free',
    models: [
      { id: 'meta-llama/Llama-3.3-70B-Instruct-Turbo-Free', label: 'Llama 3.3 70B Turbo Free', free: true },
      { id: 'deepseek-ai/DeepSeek-R1-Distill-Llama-70B-free', label: 'DeepSeek R1 Distill Free', free: true, reasoning: true },
    ],
  },
  inferway: {
    id: 'inferway',
    name: 'Inferway AI',
    shortName: 'Inferway',
    format: 'openai',
    baseUrl: 'https://api.inferway.ai/v1',
    keyPlaceholder: 'inferway_live_...',
    getKeyUrl: 'https://inferway.ai/docs',
    hasFreeTier: true,
    freeNote: '5 free images/day on image-2.1-uncensored · daily free chat quota',
    color: '#A855F7',
    gradient: 'from-purple-500 to-fuchsia-500',
    defaultModel: 'inferway/image-2.1-uncensored',
    models: [
      { id: 'inferway/image-2.1-uncensored', label: 'Image 2.1 Uncensored (5/day)', free: true, image: true },
      { id: 'qwen/qwen4-35b-a3b-uncensored', label: 'Qwen 4 35B Uncensored', free: true },
      { id: 'inferway/mimo-v2.6-flash', label: 'MiMo V2.6 Flash', free: true },
    ],
  },
  deepseek: {
    id: 'deepseek',
    name: 'DeepSeek',
    shortName: 'DeepSeek',
    format: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    keyPlaceholder: 'sk-...',
    getKeyUrl: 'https://platform.deepseek.com/api_keys',
    hasFreeTier: false,
    freeNote: 'Very low-cost API (free on OpenRouter/Groq)',
    color: '#4F46E5',
    gradient: 'from-indigo-500 to-blue-600',
    defaultModel: 'deepseek-chat',
    models: [
      { id: 'deepseek-chat', label: 'DeepSeek V3 (Chat)', contextWindow: '64K' },
      { id: 'deepseek-reasoner', label: 'DeepSeek R1 (Reasoner)', reasoning: true, contextWindow: '64K' },
    ],
  },
  openai: {
    id: 'openai',
    name: 'OpenAI',
    shortName: 'OpenAI',
    format: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    keyPlaceholder: 'sk-...',
    getKeyUrl: 'https://platform.openai.com/api-keys',
    hasFreeTier: false,
    color: '#10A37F',
    gradient: 'from-emerald-500 to-green-600',
    supportsVision: true,
    defaultModel: 'gpt-4o-mini',
    models: [
      { id: 'gpt-4o-mini', label: 'GPT-4o mini', vision: true, contextWindow: '128K' },
      { id: 'gpt-4o', label: 'GPT-4o', vision: true, contextWindow: '128K' },
      { id: 'o3-mini', label: 'o3-mini', reasoning: true, contextWindow: '200K' },
    ],
  },
  anthropic: {
    id: 'anthropic',
    name: 'Anthropic Claude',
    shortName: 'Claude',
    format: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    keyPlaceholder: 'sk-ant-...',
    getKeyUrl: 'https://console.anthropic.com/settings/keys',
    hasFreeTier: false,
    freeNote: 'Uses direct browser header or local /api/proxy',
    color: '#D97757',
    gradient: 'from-amber-600 to-orange-500',
    requiresProxy: false,
    supportsVision: true,
    defaultModel: 'claude-3-5-sonnet-latest',
    models: [
      { id: 'claude-3-5-sonnet-latest', label: 'Claude 3.5 Sonnet', vision: true, contextWindow: '200K' },
      { id: 'claude-3-5-haiku-latest', label: 'Claude 3.5 Haiku', vision: true, contextWindow: '200K' },
      { id: 'claude-3-7-sonnet-latest', label: 'Claude 3.7 Sonnet', reasoning: true, vision: true, contextWindow: '200K' },
    ],
  },
  ollama: {
    id: 'ollama',
    name: 'Ollama (Local)',
    shortName: 'Ollama',
    format: 'openai',
    baseUrl: 'http://localhost:11434/v1',
    keyPlaceholder: 'Not required (leave blank)',
    getKeyUrl: 'https://ollama.com/download',
    hasFreeTier: true,
    freeNote: '100% free & private on your own computer',
    color: '#94A3B8',
    gradient: 'from-slate-400 to-slate-600',
    supportsNoKey: true,
    defaultModel: 'llama3.2',
    models: [
      { id: 'llama3.2', label: 'Llama 3.2', free: true },
      { id: 'deepseek-r1:8b', label: 'DeepSeek R1 8B', free: true, reasoning: true },
      { id: 'qwen2.5-coder:7b', label: 'Qwen 2.5 Coder 7B', free: true },
    ],
  },
  gradio: {
    id: 'gradio',
    name: 'HF Gradio Space (3rd-Party)',
    shortName: 'HF Space',
    format: 'gradio',
    baseUrl: 'JonathanColetti/Qwen3.8-27B-Uncensored-Demo',
    keyPlaceholder: 'Optional HF token (hf_...) for extra ZeroGPU quota',
    getKeyUrl: 'https://huggingface.co/settings/tokens',
    hasFreeTier: true,
    freeNote: 'Public community Spaces · Third-party hosted (use caution)',
    color: '#D97706',
    gradient: 'from-amber-500 to-orange-500',
    supportsNoKey: true,
    defaultModel: '/respond',
    models: [
      { id: '/respond', label: 'Endpoint: /respond', free: true },
      { id: '/chat', label: 'Endpoint: /chat', free: true },
      { id: '/stream_chat', label: 'Endpoint: /stream_chat', free: true },
      { id: '/generate', label: 'Endpoint: /generate', free: true },
      { id: '/chat_function', label: 'Endpoint: /chat_function', free: true },
      { id: '/infer', label: 'Endpoint: /infer', free: true },
      { id: '/ui_chat', label: 'Endpoint: /ui_chat', free: true },
    ],
  },
  custom: {
    id: 'custom',
    name: 'Custom OpenAI-Compatible',
    shortName: 'Custom',
    format: 'openai',
    baseUrl: '',
    keyPlaceholder: 'Your API key (optional for local)',
    getKeyUrl: 'https://platform.openai.com/docs/api-reference',
    hasFreeTier: true,
    freeNote: 'Works with SambaNova, Fireworks, NVIDIA NIM, LM Studio, vLLM, etc.',
    color: '#6366F1',
    gradient: 'from-indigo-500 to-violet-500',
    supportsNoKey: true,
    supportsVision: true,
    defaultModel: '',
    models: [],
  },
}

export const PROVIDER_ORDER: ProviderId[] = [
  'gemini',
  'groq',
  'openrouter',
  'cerebras',
  'mistral',
  'github',
  'huggingface',
  'cohere',
  'together',
  'inferway',
  'ollama',
  'gradio',
  'deepseek',
  'openai',
  'anthropic',
  'custom',
]

export const FREE_PROVIDER_ORDER: ProviderId[] = PROVIDER_ORDER.filter(
  (id) => PROVIDER_PRESETS[id].hasFreeTier && id !== 'custom',
)

export function getProviderPreset(providerId: ProviderId): ProviderPreset {
  return PROVIDER_PRESETS[providerId] ?? PROVIDER_PRESETS.custom
}

/**
 * Maps retired/deprecated default model IDs to their verified active replacements
 * so previously saved browser profiles migrate seamlessly.
 */
export const DEPRECATED_MODEL_REPLACEMENTS: Partial<Record<ProviderId, Record<string, string>>> = {
  gemini: {
    'gemini-2.0-flash': 'gemini-3.8-flash',
    'gemini-2.0-flash-001': 'gemini-3.8-flash',
    'gemini-2.5-pro': 'gemini-3.8-flash',
    'gemini-2.5-flash': 'gemini-3.5-flash-lite',
    'gemini-2.5-flash-lite': 'gemini-3.5-flash-lite',
    'gemini-3.5-flash': 'gemini-3.6-flash',
  },
  groq: {
    'llama-3.3-70b-versatile': 'openai/gpt-oss-120b',
    'llama-3.1-8b-instant': 'openai/gpt-oss-20b',
    'qwen-qwq-32b': 'qwen/qwen3.8-27b',
    'qwen/qwen3-32b': 'qwen/qwen3.8-27b',
    'gemma2-9b-it': 'openai/gpt-oss-20b',
  },
  cerebras: {
    'llama-3.3-70b': 'gpt-oss-120b',
    'llama3.1-8b': 'qwen-3.8-27b',
    'qwen-3-32b': 'qwen-3.8-27b',
  },
}

export function resolveActiveModelId(providerId: ProviderId, modelId: string): string {
  const map = DEPRECATED_MODEL_REPLACEMENTS[providerId]
  if (!map) return modelId
  return map[modelId] ?? modelId
}

/**
 * Returns whether a model ID (preset or live-synced) is usable on the provider's free tier.
 */
export function isModelFree(providerId: ProviderId, modelId: string): boolean {
  const cleanId = modelId.trim().toLowerCase()
  if (!cleanId) return false
  const preset = getProviderPreset(providerId)
  const exactMeta = preset.models.find((m) => m.id.toLowerCase() === cleanId)
  if (exactMeta) return Boolean(exactMeta.free)

  if (providerId === 'gemini') {
    // Exact verified Google AI Studio free-tier text-out allowlist (excludes 0/0/0 paid models
    // like gemini-omni-1.2-flash, gemini-2.0-flash, gemini-2.0-flash-lite, neon, carbon, pro, etc.)
    const baseId = cleanId.replace(/^models\//, '')
    if (/^gemma-4-(26b-a4b|31b)-it$/i.test(baseId)) return true
    if (
      /^(gemini-4-hydrogen|gemini-helium|gemini-3\.8-flash|gemini-3\.6-flash|gemini-3\.5-flash-lite|gemini-3\.1-flash-lite|gemini-3-flash|gemini-2\.5-flash-lite)(-(preview|latest|\d{3}))?$/i.test(
        baseId,
      )
    ) {
      return true
    }
    return false
  }

  if (providerId === 'openrouter') {
    return cleanId === 'openrouter/free' || cleanId.endsWith(':free')
  }

  if (providerId === 'ollama' || providerId === 'gradio') return true
  return false
}

/**
 * Builds a unique model ID list for an API key with FREE models always grouped at the top
 * (curated preset free models first, then synced free models, then paid/other models).
 */
export function getSortedProviderModelIds(profile: ApiKeyProfile): string[] {
  const preset = getProviderPreset(profile.providerId)
  const presetOrder = new Map<string, number>()
  preset.models.forEach((m, idx) => presetOrder.set(m.id, idx))

  const unique = Array.from(
    new Set([
      ...preset.models.map((m) => m.id),
      profile.defaultModel,
      ...profile.customModels,
    ]),
  ).filter(Boolean)

  return unique.sort((a, b) => {
    const aFree = isModelFree(profile.providerId, a) ? 0 : 1
    const bFree = isModelFree(profile.providerId, b) ? 0 : 1
    if (aFree !== bFree) return aFree - bFree

    const aPresetIdx = presetOrder.get(a)
    const bPresetIdx = presetOrder.get(b)
    if (aPresetIdx !== undefined && bPresetIdx !== undefined) return aPresetIdx - bPresetIdx
    if (aPresetIdx !== undefined) return -1
    if (bPresetIdx !== undefined) return 1
    return a.localeCompare(b)
  })
}

