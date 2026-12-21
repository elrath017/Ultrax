# Ultrax

A sleek, local-first AI chat web app (inspired by ChatGPT, Claude, and Gemini) that lets you connect **any of your free or paid API keys** and switch between them **mid-conversation with seamless context handoff**.

## Key Features

- **Bring Any Free API Key**: Built-in presets for **Google Gemini**, **Groq**, **OpenRouter**, **Cerebras**, **Mistral**, **GitHub Models**, **Hugging Face**, **Cohere**, **Together AI**, **Ollama (Local)**, **DeepSeek**, **OpenAI**, **Anthropic Claude**, and any **Custom OpenAI-Compatible** endpoint (SambaNova, Fireworks, NVIDIA NIM, LM Studio, vLLM, etc.).
- **Seamless Mid-Chat Context Handoff**: Switch API keys, providers, or models at any turn. Ultrax normalizes the conversation transcript for the target provider's exact schema (including merging consecutive turns and injecting a crisp continuity instruction) and inserts an inline handoff divider you can click to inspect.
- **3 Context Transfer Modes**:
  - **Full History** — sends full normalized transcript up to a configurable cap.
  - **Hybrid Digest** — condenses older turns into a brief + sends the recent window verbatim.
  - **Recent Window** — sends the latest turns to conserve free-tier tokens.
- **Auto-Fallback on HTTP 429**: When a free key hits a rate limit or quota error, Ultrax can automatically rotate to your next enabled key with full conversation context intact (or give you a 1-click switch button).
- **Rich Chat Experience**: Live streaming with Stop button, collapsible **Thought process** panel for reasoning models (DeepSeek R1, Qwen QwQ, Claude thinking), syntax-highlighted code blocks with Copy button, image & code/text file attachments, inline prompt editing, regenerate, search/pin/rename/export history, and Dark/Light modes.
- **Local-First Privacy**: API keys and conversation history live strictly in your browser's `localStorage`. For endpoints that block CORS during local development, a built-in local-only `/api/proxy` Vite middleware is included.

## Run Locally

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
```

## Shortcuts

- `Enter` — Send message
- `Shift + Enter` — New line
- `Ctrl + K` / `Cmd + K` — New chat
