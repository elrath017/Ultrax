export type GradioSpaceCategory = 'chat' | 'image' | 'video' | 'tts'

export interface GradioSpacePreset {
  label: string
  space: string
  endpoint: string
  category: GradioSpaceCategory
  hw: 'GPU' | 'CPU'
  likes: number
}

export const GRADIO_SPACES: GradioSpacePreset[] = [
  // --- Chat Spaces (ZeroGPU, fast) ---
  { label: 'Qwen3.8-27B Uncensored', space: 'JonathanColetti/Qwen3.8-27B-Uncensored-Demo', endpoint: '/respond', category: 'chat', hw: 'GPU', likes: 285 },
  { label: 'Gemma 4 31B Abliterated v2', space: 'mxderncultxre/Gemma4-31b-uncensored-assistant', endpoint: '/chat', category: 'chat', hw: 'GPU', likes: 155 },
  { label: 'Gemma 4 31B Abliterated', space: 'markpaulm/gemma-4-31B-it-abliterated', endpoint: '/chat', category: 'chat', hw: 'GPU', likes: 40 },
  { label: 'Muse Glimmer 30B Abliterated', space: 'ukung/Muse-Glimmer-30B-DFlash-Abliterated', endpoint: '/chat', category: 'chat', hw: 'GPU', likes: 15 },
  { label: 'Kimi-K3 Abliterated', space: 'HapppyHooochie/Kimi-K3-Abliterated-Demo', endpoint: '/stream_chat', category: 'chat', hw: 'GPU', likes: 11 },
  { label: 'Qwen3.8-27B Obliterated', space: 'rofergon/qwen38-27b-obliterated', endpoint: '/chat', category: 'chat', hw: 'GPU', likes: 11 },
  { label: 'Qwen3.8-27B Uncensored Q8', space: 'MicroHERO/qwen3.8-27b-uncensored-chat', endpoint: '/respond', category: 'chat', hw: 'GPU', likes: 7 },
  { label: 'Gemma 4 E4B Abliterated', space: 'jokernifty/gemma-4-e4b-it-abliterated-chat', endpoint: '/chat', category: 'chat', hw: 'GPU', likes: 5 },
  { label: 'Huihui Qwen3.8-27B Abliterated', space: 'LewPie/huihui-qwen3-8-27b-abliterated-demo', endpoint: '/chat', category: 'chat', hw: 'GPU', likes: 5 },
  { label: 'Qwen4 35B-A3B Uncensored', space: 'Amano13/qwen4-35b-a3b-uncensored', endpoint: '/generate', category: 'chat', hw: 'GPU', likes: 3 },
  { label: 'Qwen3.8-27B Aggressive', space: 'HollyDm/qwen3.8-27b-uncensored-aggressive', endpoint: '/chat', category: 'chat', hw: 'GPU', likes: 3 },
  { label: 'Qwen3.6-35B-A3B Opus', space: 'Josssdiff/Huihui-Qwen3.6-35B-abliterated-chat', endpoint: '/chat', category: 'chat', hw: 'GPU', likes: 2 },
  { label: 'Qwen4-35B Obliterated', space: 'mido09/qwen4-35b-a3b-obliterated-demo', endpoint: '/generate', category: 'chat', hw: 'GPU', likes: 2 },
  { label: 'NeuralDaredevil 8B Abliterated', space: 'jwherrold/neuraldaredevil-8b-abliterated-chat', endpoint: '/generate', category: 'chat', hw: 'GPU', likes: 1 },
  { label: 'Qwen2.5 7B Abliterated', space: 'stokemctoke/Qwen2.5-7B-Instruct-abliterated-demo', endpoint: '/chat', category: 'chat', hw: 'GPU', likes: 1 },
  { label: 'Qwen3.8-27B (RU + API)', space: 'Anotheras029/qwen38-27b-uncensored', endpoint: '/ui_chat', category: 'chat', hw: 'GPU', likes: 1 },
  { label: 'DavidAU Qwen3.5 9B Thinking', space: 'ReturnSQL/DavidAU-Qwen3.5-9B-Claude-4.6-HighIQ-THINKING-HERETIC-UNCENSORED', endpoint: '/respond', category: 'chat', hw: 'GPU', likes: 1 },
  { label: 'Qwen3.8-27B Heretic', space: 'oposiasty/Qwen3.8-27B-Heretic-demo', endpoint: '/chat', category: 'chat', hw: 'GPU', likes: 1 },
  { label: 'Gemma 4 31B Heretic', space: 'cainster/gemma-4-31b-heretic-demo', endpoint: '/chat', category: 'chat', hw: 'GPU', likes: 1 },
  { label: 'DeepSeek V4 Pro Qwen3.5 9B', space: 'Chakrasa/DeepSeek-V4-Pro-Qwen3.5-9B-heretic-demo', endpoint: '/chat', category: 'chat', hw: 'GPU', likes: 1 },

  // --- Chat Spaces (CPU-Basic fallback) ---
  { label: 'Dolphin 3 Llama 3.1 8B', space: 'Vlad789/dolphin-3-llama-3-1-8b', endpoint: '/chat', category: 'chat', hw: 'CPU', likes: 32 },
  { label: 'DeepSeek R1 Distill Qwen 32B', space: 'Opro/huihui-ai-DeepSeek-R1-Distill-Qwen-32B-abliterated', endpoint: '/chat', category: 'chat', hw: 'CPU', likes: 25 },
  { label: 'Qwen Uncensored Chat', space: 'Shampi/qwen-uncensored-chat', endpoint: '/chat_function', category: 'chat', hw: 'CPU', likes: 11 },
  { label: 'DeepSeek V4.1 Flash Uncensored', space: 'hamidsahraye/DeepSeek-V4.1-Flash-UNCENSORED-FP8', endpoint: '/respond', category: 'chat', hw: 'CPU', likes: 7 },
  { label: 'Llama 3.1 8B Abliterated', space: 'SmokePigDad/mlabonne-Meta-Llama-3.1-8B-Instruct-abliterated', endpoint: '/chat', category: 'chat', hw: 'CPU', likes: 4 },
  { label: 'DavidAU Qwen3.5 9B (CPU)', space: 'Timon2414/DavidAU-Qwen3.5-9B-Claude-4.6-HighIQ-THINKING-HERETIC-UNCENSORED', endpoint: '/infer', category: 'chat', hw: 'CPU', likes: 2 },
  { label: 'Dolphin 2.5 Mixtral 8x7B', space: 'hassanalia/dolphin-2.5-mixtral-8x7b', endpoint: '/chat', category: 'chat', hw: 'CPU', likes: 2 },
  { label: 'Midnight Miqu 70B v1.5', space: 'lienjoylife/Midnight-Miqu-70B-v1.5', endpoint: '/chat', category: 'chat', hw: 'CPU', likes: 2 },

  // --- Image Generation Spaces (ZeroGPU, live-verified single-call endpoints) ---
  // Qwen Image 2.1 Uncensored & top trending page-verified ZeroGPU Spaces
  { label: 'Qwen Image 2.1 Uncensored (Poij)', space: 'Poij3012/Myspace', endpoint: '/generate', category: 'image', hw: 'GPU', likes: 172 },
  { label: 'Qwen Image 2.1 Uncensored LoRA', space: 'Daankular/qwen-image-2.1-uncensored-aio-loras', endpoint: '/generate', category: 'image', hw: 'GPU', likes: 448 },
  { label: 'Qwen Image 2.1 Uncensored v2', space: 'Anygork/qwen-image-2.1-uncensored-aio-loras-2', endpoint: '/generate', category: 'image', hw: 'GPU', likes: 77 },
  { label: 'Qwen Image 2.1 Uncensored (Alt)', space: 'apuapi2020/qwen-image-2.1-uncensored-aio-loras', endpoint: '/generate', category: 'image', hw: 'GPU', likes: 62 },
  { label: 'Qwen Image 2.1 Uncensored (Roh29)', space: 'Roh29/qwen-image-21-uncensored', endpoint: '/generate', category: 'image', hw: 'GPU', likes: 61 },
  { label: 'Qwen Image 2.1 Uncensored GGUF', space: 'enzoenzoe/qwen-image-2.1-uncensored-gguf2', endpoint: '/generate', category: 'image', hw: 'GPU', likes: 28 },
  { label: 'Qwen Image 2.1 Uncensored (Jax)', space: 'JaxK49/qwen-image-2.1-uncensored-aio-loras', endpoint: '/generate', category: 'image', hw: 'GPU', likes: 25 },
  { label: 'Qwen Image 2.1 Omni Uncensored', space: 'jamaltan32/qwen-image-21-uncensored-omni', endpoint: '/generate', category: 'image', hw: 'GPU', likes: 19 },
  { label: 'Qwen Image 2.1 Omni (Alt)', space: 'Jamesmiltonp/qwen-image-21-uncensored-omni', endpoint: '/generate', category: 'image', hw: 'GPU', likes: 10 },
  { label: 'Qwen Image 2.1 GGUF (Alt)', space: 'georgescott/qwen-image-2.1-uncensored-gguf', endpoint: '/generate', category: 'image', hw: 'GPU', likes: 8 },
  { label: 'Qwen Image 2.1 (Imgunc)', space: 'Oreneko7/Imgunc', endpoint: '/generate', category: 'image', hw: 'GPU', likes: 4 },
  { label: 'MiniMax H3 MysticXXX V5', space: 'baka999/MiniMax-H3-Image-MysticXXX-V5', endpoint: '/generate', category: 'image', hw: 'GPU', likes: 93 },
  { label: 'MiniMax H3 MysticXXX V5 Fast', space: 'baka999/MiniMax-H3-Image-MysticXXX-V5-Fast', endpoint: '/generate', category: 'image', hw: 'GPU', likes: 11 },
  { label: 'Noct-Q Uncensored Qwen-Image', space: 'reeky/noct-q-uncensored-demo', endpoint: '/generate', category: 'image', hw: 'GPU', likes: 22 },
  { label: 'Noct-Q Uncensored (Alt)', space: 'Jaydisdollar/noct-q-uncensored-qwen-image', endpoint: '/generate', category: 'image', hw: 'GPU', likes: 2 },
  { label: 'Lumen Image Studio Uncensored', space: 'Jps2399/lumen-image-studio-uncensored', endpoint: '/generate', category: 'image', hw: 'GPU', likes: 2 },
  { label: 'FLUX.1 Anime Uncensored', space: 'Anthonyasi/flux-anime-uncensored', endpoint: '/generate', category: 'image', hw: 'GPU', likes: 2 },
  { label: 'Illustrious ImageGem 14', space: 'lehehroi/illustrious_test', endpoint: '/infer', category: 'image', hw: 'GPU', likes: 3 },
  // Uncensored / Realism / Anime SDXL & Pony community fine-tunes
  { label: 'WAI-NSFW Illustrious v14', space: 'Nech-C/waiNSFWIllustrious_v140', endpoint: '/infer', category: 'image', hw: 'GPU', likes: 510 },
  { label: 'WAI-NSFW Illustrious v12', space: 'opparco/waiNSFWIllustrious_v120', endpoint: '/infer', category: 'image', hw: 'GPU', likes: 383 },
  { label: 'WAI-NSFW (Menyu)', space: 'Menyu/wainsfw', endpoint: '/infer', category: 'image', hw: 'GPU', likes: 313 },
  { label: 'WAI-NSFW Illustrious SDXL', space: 'IbarakiDouji/WAI-NSFW-illustrious-SDXL', endpoint: '/generate', category: 'image', hw: 'GPU', likes: 279 },
  { label: 'RealVisXL V5 (Realistic)', space: 'seawolf2357/REALVISXL-V5', endpoint: '/generate', category: 'image', hw: 'GPU', likes: 252 },
  { label: 'PonyRealism (Uncensored)', space: 'gokaygokay/PonyRealism', endpoint: '/generate_image', category: 'image', hw: 'GPU', likes: 246 },
  { label: 'EpicRealism XL (Photo)', space: 'nroggendorff/epicrealismxl', endpoint: '/generate', category: 'image', hw: 'GPU', likes: 244 },
  { label: 'Juggernaut XL (Photo)', space: 'artificialguybr/JUGGERNAUT-XL-FREE-DEMO', endpoint: '/run', category: 'image', hw: 'GPU', likes: 112 },
  { label: 'Illustrious Pencil XL', space: 'Menyu/illustrious_pencil-XL', endpoint: '/infer', category: 'image', hw: 'GPU', likes: 99 },
  { label: 'Juggernaut X v10', space: 'Walmart-the-bag/Juggernaut-X-v10', endpoint: '/predict', category: 'image', hw: 'GPU', likes: 93 },
  { label: 'NoobAI Animagine PonyNAI3', space: 'gokaygokay/NoobAI-Animagine-T-ponynai3', endpoint: '/generate_image', category: 'image', hw: 'GPU', likes: 85 },
  { label: 'NSFW Adult (ZeroGPU)', space: 'properfool/nsfwadult', endpoint: '/generate_image', category: 'image', hw: 'GPU', likes: 85 },
  { label: 'Adult NSFW Gen #1', space: 'alexander00001/Adult.NSFW.AI.Image.Generator.No.1', endpoint: '/on_generate', category: 'image', hw: 'GPU', likes: 72 },
  { label: 'Z-Image 6B Pixel Space', space: 'multimodalart/z-image-6b-pixel-space', endpoint: '/generate', category: 'image', hw: 'GPU', likes: 61 },
  { label: 'Z-Image Turbo Realism', space: 'linoyts/Z-Image-Turbo-Realism', endpoint: '/generate_image', category: 'image', hw: 'GPU', likes: 47 },
  { label: 'RealVisXL (ddosxd)', space: 'ddosxd/realvisxl', endpoint: '/run', category: 'image', hw: 'GPU', likes: 37 },
  // General & ultra-fast ZeroGPU image models
  { label: 'FLUX.1 [schnell] (Fast)', space: 'black-forest-labs/FLUX.1-schnell', endpoint: '/infer', category: 'image', hw: 'GPU', likes: 5187 },
  { label: 'Z-Image Turbo', space: 'Tongyi-MAI/Z-Image-Turbo', endpoint: '/generate', category: 'image', hw: 'GPU', likes: 1950 },
  { label: 'FLUX.2 [dev]', space: 'black-forest-labs/FLUX.2-dev', endpoint: '/infer', category: 'image', hw: 'GPU', likes: 1219 },
  { label: 'Qwen Image', space: 'Qwen/Qwen-Image', endpoint: '/infer', category: 'image', hw: 'GPU', likes: 934 },
  { label: 'FLUX.1 [dev]', space: 'black-forest-labs/FLUX.1-dev', endpoint: '/infer', category: 'image', hw: 'GPU', likes: 9595 },
  { label: 'FLUX.1 Merged', space: 'multimodalart/FLUX.1-merged', endpoint: '/infer', category: 'image', hw: 'GPU', likes: 542 },
  { label: 'SanaSprint (Fast)', space: 'Efficient-Large-Model/SanaSprint', endpoint: '/infer', category: 'image', hw: 'GPU', likes: 421 },
  { label: 'SDXL Lightning (4-step)', space: 'ByteDance/SDXL-Lightning', endpoint: '/generate_image', category: 'image', hw: 'GPU', likes: 312 },
  { label: 'Kwai Kolors', space: 'Kwai-Kolors/Kolors', endpoint: '/infer', category: 'image', hw: 'GPU', likes: 83 },
  { label: 'SDXL ZeroGPU', space: 'qiuzheli/sdxl-zerogpu', endpoint: '/generate', category: 'image', hw: 'GPU', likes: 0 },

  // --- Video Generation Spaces (ZeroGPU) ---
  { label: 'Wan2.1 Text-to-Video', space: 'Wan-AI/Wan2.1', endpoint: '/t2v_generation', category: 'video', hw: 'GPU', likes: 600 },
  { label: 'Wan2.1 Fast', space: 'multimodalart/wan2-1-fast', endpoint: '/generate_video', category: 'video', hw: 'GPU', likes: 420 },
  { label: 'LTX Video Fast', space: 'Lightricks/LTX-Video-Fast', endpoint: '/text_to_video', category: 'video', hw: 'GPU', likes: 380 },
  { label: 'CogVideoX-5B', space: 'zai-org/CogVideoX-5B-Space', endpoint: '/generate', category: 'video', hw: 'GPU', likes: 310 },

  // --- Text-to-Speech (TTS) Spaces (ZeroGPU) ---
  { label: 'Morpheus Uncensored TTS', space: 'MrDragonFox/morpheus-uncensored-tts', endpoint: '/generate_speech', category: 'tts', hw: 'GPU', likes: 54 },
  { label: 'Kokoro TTS', space: 'hexgrad/Kokoro-TTS', endpoint: '/generate_first', category: 'tts', hw: 'GPU', likes: 800 },
  { label: 'Chatterbox Multilingual TTS', space: 'ResembleAI/Chatterbox-Multilingual-TTS', endpoint: '/generate_tts_audio', category: 'tts', hw: 'GPU', likes: 340 },
  { label: 'E2 / F5-TTS', space: 'mrfakename/E2-F5-TTS', endpoint: '/basic_tts', category: 'tts', hw: 'GPU', likes: 520 },
]

export function detectGradioSpaceCategory(
  baseUrl: string,
  endpoint = '',
): GradioSpaceCategory {
  const lowerUrl = baseUrl.trim().toLowerCase()
  const match = GRADIO_SPACES.find((s) => s.space.toLowerCase() === lowerUrl)
  if (match) return match.category

  const hint = `${lowerUrl} ${endpoint.toLowerCase()}`
  if (/tts|speech|kokoro|chatterbox|voice|audio/.test(hint)) return 'tts'
  if (/video|wan2|ltx-video|cogvideo|t2v|i2v/.test(hint)) return 'video'
  if (/flux|sdxl|stable-diffusion|txt2img|image|z-image|kolors|sanasprint|sana|wai|nsfw|pony|illustrious|realvis|epicrealism|juggernaut|noobai|adult|myspace|imgunc|mystic|noct-q|lumen/.test(hint)) return 'image'
  return 'chat'
}

export function getGradioFallbackPresets(
  category: GradioSpaceCategory,
  excludeSpaces: string[],
): GradioSpacePreset[] {
  const excluded = new Set(excludeSpaces.map((s) => s.trim().toLowerCase()))
  return GRADIO_SPACES.filter(
    (item) => item.category === category && !excluded.has(item.space.toLowerCase()),
  )
}
