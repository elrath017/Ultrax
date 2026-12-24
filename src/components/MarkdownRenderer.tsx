import 'katex/dist/contrib/mhchem.mjs'
import { Check, Copy, Terminal } from 'lucide-react'
import { isValidElement, useMemo, useState, type ReactNode } from 'react'
import ReactMarkdown from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import rehypeKatex from 'rehype-katex'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'

/** Common LaTeX shorthand macros that models sometimes emit without defining. */
const KATEX_MACROS: Record<string, string> = {
  '\\R': '\\mathbb{R}',
  '\\N': '\\mathbb{N}',
  '\\Z': '\\mathbb{Z}',
  '\\Q': '\\mathbb{Q}',
  '\\C': '\\mathbb{C}',
}

/**
 * Rewrites top-level LaTeX environments that KaTeX expects in their
 * math-mode equivalents (`align` -> `aligned`, `gather` -> `gathered`).
 */
function normalizeLatexEnvironments(expr: string): string {
  return expr
    .replace(/\\begin\{align\*?\}/g, '\\begin{aligned}')
    .replace(/\\end\{align\*?\}/g, '\\end{aligned}')
    .replace(/\\begin\{eqnarray\*?\}/g, '\\begin{aligned}')
    .replace(/\\end\{eqnarray\*?\}/g, '\\end{aligned}')
    .replace(/\\begin\{gather\*?\}/g, '\\begin{gathered}')
    .replace(/\\end\{gather\*?\}/g, '\\end{gathered}')
}

/**
 * Escapes likely currency dollar signs on a single non-code line so prose like
 * "costs $5 and $10" or "$1,200/month vs $2,400/month" is not misread as math,
 * while preserving genuine inline math like "$54,872$", "$2$", and "$1^3=1$".
 */
function escapeCurrencyDollarsOnLine(line: string): string {
  // Don't touch lines with display-math markers
  if (!line.includes('$')) return line

  let out = ''
  let i = 0
  const len = line.length

  while (i < len) {
    // Keep already-escaped \$ untouched
    if (line[i] === '\\' && i + 1 < len && line[i + 1] === '$') {
      out += '\\$'
      i += 2
      continue
    }

    // Preserve $$...$$ display math spans verbatim
    if (line[i] === '$' && line[i + 1] === '$') {
      const closeIdx = line.indexOf('$$', i + 2)
      if (closeIdx !== -1) {
        out += line.slice(i, closeIdx + 2)
        i = closeIdx + 2
        continue
      }
      out += '$$'
      i += 2
      continue
    }

    if (line[i] === '$') {
      // Find next unescaped single $
      let closeIdx = -1
      for (let j = i + 1; j < len; j++) {
        if (line[j] === '\\' && j + 1 < len) {
          j++
          continue
        }
        if (line[j] === '$') {
          closeIdx = j
          break
        }
      }

      if (closeIdx === -1) {
        out += '$'
        i++
        continue
      }

      const inner = line.slice(i + 1, closeIdx)
      const hasLatexSyntax = /[\\^_={}<>+\-*]/.test(inner)
      const startsWithPrice = /^\d[\d,]*(?:\.\d+)?(?:\s*[KMBkmb])?/.test(inner)
      const looksLikeProseBetweenPrices =
        !hasLatexSyntax &&
        startsWithPrice &&
        (/^\d[\d,]*(?:\.\d+)?(?:\s*[KMBkmb])?(?:\/[a-zA-Z]+)?\s+[a-zA-Z]{2,}/.test(inner) ||
          /^\d[\d,]*(?:\.\d+)?(?:\s*[KMBkmb])?(?:\/[a-zA-Z]+)?\s*[-–—/,;]\s*$/.test(inner) ||
          /\s$/.test(inner))

      const hasLeadingSpace = /^\s/.test(inner)

      if (looksLikeProseBetweenPrices || hasLeadingSpace) {
        out += '\\$'
        i++
        continue
      }

      // Genuine inline math span
      out += `$${normalizeLatexEnvironments(inner)}$`
      i = closeIdx + 1
      continue
    }

    out += line[i]
    i++
  }

  return out
}

/**
 * Normalizes AI-generated markdown before passing to remark-math / KaTeX:
 * 1. Leaves fenced code blocks and inline code spans completely untouched.
 * 2. Converts `\[...\]` -> `$$...$$` and `\(...\)` -> `$...$`.
 * 3. Maps `align`/`eqnarray`/`gather` -> `aligned`/`gathered` inside math.
 * 4. Escapes plain currency pairs like `$5 and $10` so they stay as prices.
 * 5. Handles unclosed trailing `$$` / `\[` blocks cleanly while streaming.
 */
function preprocessMarkdown(markdown: string, isStreaming: boolean): string {
  const segments = markdown.split(/(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]+`)/g)

  return segments
    .map((segment, index) => {
      // Odd indices are code blocks / inline code — leave verbatim
      if (index % 2 === 1) return segment

      let text = segment
        // Display math: \[ ... \] -> \n$$\n...\n$$\n
        .replace(
          /\\\[([\s\S]*?)\\\]/g,
          (_m, expr: string) => `\n$$\n${normalizeLatexEnvironments(expr.trim())}\n$$\n`,
        )
        // Inline math: \( ... \) -> $...$
        .replace(
          /\\\(([\s\S]*?)\\\)/g,
          (_m, expr: string) => `$${normalizeLatexEnvironments(expr.trim())}$`,
        )
        // Normalize environments inside existing $$...$$ blocks
        .replace(
          /\$\$([\s\S]*?)\$\$/g,
          (_m, expr: string) => `$$${normalizeLatexEnvironments(expr)}$$`,
        )
        // Handle bare top-level \begin{align}...\end{align} without $$ wrappers
        .replace(
          /(^|\n)(\\begin\{(align\*?|equation\*?|gather\*?|eqnarray\*?)\}[\s\S]*?\\end\{\3\})/g,
          (_m, lead: string, block: string) =>
            `${lead}\n$$\n${normalizeLatexEnvironments(block.replace(/\\(begin|end)\{equation\*?\}/g, '').trim())}\n$$\n`,
        )

      // While streaming, gracefully close an unclosed trailing \[... or $$... block
      // so KaTeX renders live math instead of showing raw delimiter characters.
      if (isStreaming && index === segments.length - 1) {
        const lastOpenBracket = text.lastIndexOf('\\[')
        const lastCloseBracket = text.lastIndexOf('\\]')
        if (lastOpenBracket > lastCloseBracket) {
          const head = text.slice(0, lastOpenBracket)
          const tail = text.slice(lastOpenBracket + 2).trim()
          text = tail
            ? `${head}\n$$\n${normalizeLatexEnvironments(tail)}\n$$\n`
            : `${head}\n*…*`
        } else {
          const doubleDollarMatches = text.match(/\$\$/g)
          if (doubleDollarMatches && doubleDollarMatches.length % 2 === 1) {
            const lastPos = text.lastIndexOf('$$')
            const tail = text.slice(lastPos + 2)
            if (tail.trim()) {
              text = `${text.slice(0, lastPos)}\n$$\n${normalizeLatexEnvironments(tail.trim())}\n$$\n`
            } else {
              text = text.slice(0, lastPos)
            }
          }
        }
      }

      // Escape currency $ pairs outside display math blocks
      const mathParts = text.split(/(\$\$[\s\S]*?\$\$)/g)
      return mathParts
        .map((part, pIdx) => {
          if (pIdx % 2 === 1) return part
          return part.split('\n').map(escapeCurrencyDollarsOnLine).join('\n')
        })
        .join('')
    })
    .join('')
}

function extractText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(extractText).join('')
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractText(node.props.children)
  }
  return ''
}

function CodeBlock({ children, className }: { children?: ReactNode; className?: string }) {
  const [copied, setCopied] = useState(false)
  const match = /language-([\w-+#]+)/.exec(className || '')
  const language = match?.[1] || 'text'
  const rawCode = extractText(children).replace(/\n$/, '')

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(rawCode)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      // ignore clipboard failure
    }
  }

  return (
    <div className="my-3.5 overflow-hidden rounded-xl border border-white/10 bg-[var(--ux-code-bg)] shadow-sm">
      <div className="flex items-center justify-between border-b border-white/10 bg-white/[0.04] px-3.5 py-2">
        <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
          <Terminal className="h-3.5 w-3.5 text-indigo-400" />
          <span className="font-mono lowercase">{language}</span>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-slate-300 transition hover:bg-white/10 hover:text-white cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              <span className="text-emerald-400">Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <div className="overflow-x-auto">
        <pre className="m-0 bg-transparent p-0">
          <code className={className}>{children}</code>
        </pre>
      </div>
    </div>
  )
}

function CopyableBlockquote({ children }: { children?: ReactNode }) {
  const [copied, setCopied] = useState(false)
  const rawText = extractText(children).replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
  const promptMatch = /^\s*(?:image\s+|video\s+|positive\s+|negative\s+)?prompt\s*:\s*/i.exec(rawText)
  const isPromptQuote = Boolean(promptMatch)
  const textToCopy = promptMatch ? rawText.slice(promptMatch[0].length).trim() : rawText

  const handleCopy = async () => {
    if (!textToCopy) return
    try {
      await navigator.clipboard.writeText(textToCopy)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      // ignore clipboard failure
    }
  }

  return (
    <div className="group my-3.5 overflow-hidden rounded-r-xl border-l-[3px] border-indigo-500 bg-indigo-500/[0.06]">
      <div className="flex items-center justify-between border-b border-[var(--ux-border)] px-3.5 py-1.5">
        <span className="text-[11px] font-medium text-[var(--ux-text-muted)]">
          {isPromptQuote ? 'Prompt' : 'Quote'}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-[var(--ux-text-secondary)] transition hover:bg-indigo-500/15 hover:text-[var(--ux-text)] cursor-pointer"
          title={isPromptQuote ? 'Copy prompt text (without "Prompt:" label)' : 'Copy text'}
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-emerald-400" />
              <span className="text-emerald-400">Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              <span>{isPromptQuote ? 'Copy prompt' : 'Copy'}</span>
            </>
          )}
        </button>
      </div>
      <div className="px-4 py-2.5 text-[var(--ux-text-secondary)] [&>p:first-child]:mt-0 [&>p:last-child]:mb-0">
        {children}
      </div>
    </div>
  )
}

interface MarkdownRendererProps {
  content: string
  isStreaming?: boolean
}

export function MarkdownRenderer({ content, isStreaming }: MarkdownRendererProps) {
  const processedContent = useMemo(
    () => preprocessMarkdown(content, Boolean(isStreaming)),
    [content, isStreaming],
  )

  return (
    <div className="ultrax-prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[
          [
            rehypeKatex,
            {
              strict: false,
              throwOnError: false,
              macros: KATEX_MACROS,
            },
          ],
          rehypeHighlight,
        ]}
        components={{
          pre({ children }) {
            if (isValidElement<{ className?: string; children?: ReactNode }>(children)) {
              return (
                <CodeBlock className={children.props.className}>
                  {children.props.children}
                </CodeBlock>
              )
            }
            return <CodeBlock>{children}</CodeBlock>
          },
          a({ href, children }) {
            return (
              <a href={href} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            )
          },
          blockquote({ children }) {
            return <CopyableBlockquote>{children}</CopyableBlockquote>
          },
        }}
      >
        {processedContent}
      </ReactMarkdown>
      {isStreaming && <span className="ultrax-cursor" aria-hidden="true" />}
    </div>
  )
}
