import { useState, useEffect, useRef } from 'react'
import { sendChatMessage, getChatHistory, clearChatHistory } from '../lib/api'
import JessiLogo from '../components/JessiLogo'

// ── Typing indicator ──────────────────────────────────────────────────────────
function TypingDots() {
  return (
    <div className="flex items-end gap-2 mb-3">
      <div className="w-8 h-8 shrink-0"><JessiLogo size={32} /></div>
      <div className="bg-white border border-gray-100 rounded-2xl rounded-bl-sm px-4 py-3 shadow-sm">
        <div className="flex gap-1 items-center h-4">
          <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
          <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
          <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
        </div>
      </div>
    </div>
  )
}

// ── Single message bubble ─────────────────────────────────────────────────────
function Bubble({ msg }) {
  const isUser = msg.role === 'user'

  // Render assistant text with basic markdown (bold, newlines)
  function renderText(text) {
    return text
      .split('\n')
      .map((line, i) => {
        // Bold: **text**
        const parts = line.split(/(\*\*[^*]+\*\*)/)
        return (
          <span key={i}>
            {parts.map((p, j) =>
              p.startsWith('**') && p.endsWith('**')
                ? <strong key={j}>{p.slice(2, -2)}</strong>
                : p
            )}
            {i < text.split('\n').length - 1 && <br />}
          </span>
        )
      })
  }

  if (isUser) {
    return (
      <div className="flex justify-end mb-2">
        <div className="max-w-[75%] bg-pink-500 text-white rounded-2xl rounded-br-sm px-4 py-2.5 text-sm leading-relaxed shadow-sm">
          {msg.content}
        </div>
      </div>
    )
  }

  return (
    <div className="flex items-end gap-2 mb-2">
      <div className="w-8 h-8 shrink-0 mb-0.5"><JessiLogo size={32} /></div>
      <div className="max-w-[75%]">
        <div className="bg-white border border-gray-100 rounded-2xl rounded-bl-sm px-4 py-2.5 text-sm leading-relaxed text-gray-800 shadow-sm">
          {renderText(msg.content)}
        </div>
        {msg.sources && msg.sources.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {msg.sources.map((s, i) => (
              <a
                key={i}
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-blue-400 hover:text-blue-600 bg-blue-50 border border-blue-100 px-2 py-0.5 rounded-full truncate max-w-[200px]"
              >
                {s.title || s.url}
              </a>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// ── Date separator ────────────────────────────────────────────────────────────
function DateSep({ label }) {
  return (
    <div className="flex items-center gap-3 my-4">
      <div className="flex-1 h-px bg-gray-100" />
      <span className="text-xs text-gray-300">{label}</span>
      <div className="flex-1 h-px bg-gray-100" />
    </div>
  )
}

function fmtDate(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  const today = new Date()
  const diff  = Math.floor((today - d) / 86400000)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Yesterday'
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

// ── Main page ─────────────────────────────────────────────────────────────────
const STARTER_PROMPTS = [
  "What should I focus on to break into product management?",
  "Review my resume and tell me what's weak",
  "What's the job market like for data journalists right now?",
  "Help me think through whether I should apply to big tech",
]

export default function Jessi() {
  const [messages, setMessages]     = useState([])   // {role, content, sources?, created_at?}
  const [input, setInput]           = useState('')
  const [sending, setSending]       = useState(false)
  const [loadingHistory, setLoadingHistory] = useState(true)
  const [clearing, setClearing]     = useState(false)
  const bottomRef = useRef(null)
  const inputRef  = useRef(null)

  // Load history on mount
  useEffect(() => {
    getChatHistory()
      .then(hist => setMessages(hist.messages || []))
      .finally(() => setLoadingHistory(false))
  }, [])

  // Auto-scroll on new message
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, sending])

  async function send(text) {
    const msg = (text || input).trim()
    if (!msg || sending) return
    setInput('')

    // Optimistic user bubble
    const userMsg = { role: 'user', content: msg, created_at: new Date().toISOString() }
    setMessages(prev => [...prev, userMsg])
    setSending(true)

    try {
      const data = await sendChatMessage(msg)
      const assistantMsg = {
        role:       'assistant',
        content:    data.reply,
        sources:    data.sources || [],
        created_at: new Date().toISOString(),
      }
      setMessages(prev => [...prev, assistantMsg])
    } catch (err) {
      const detail = err?.response?.data?.detail || err?.message || String(err)
      console.error('[Jessi chat error]', err)
      setMessages(prev => [...prev, {
        role:    'assistant',
        content: `Error: ${detail}`,
        created_at: new Date().toISOString(),
      }])
    } finally {
      setSending(false)
      inputRef.current?.focus()
    }
  }

  async function handleClear() {
    if (!window.confirm('Clear all chat history?')) return
    setClearing(true)
    try {
      await clearChatHistory()
      setMessages([])
    } finally {
      setClearing(false)
    }
  }

  // Group messages by date for separators
  function renderMessages() {
    const out = []
    let lastDate = ''
    for (const msg of messages) {
      const dateLabel = fmtDate(msg.created_at)
      if (dateLabel && dateLabel !== lastDate) {
        out.push(<DateSep key={`sep-${msg.created_at}`} label={dateLabel} />)
        lastDate = dateLabel
      }
      out.push(<Bubble key={msg.id || `${msg.role}-${msg.created_at}`} msg={msg} />)
    }
    return out
  }

  return (
    <div className="max-w-2xl mx-auto flex flex-col" style={{ height: 'calc(100vh - 3.5rem - 3rem)' }}>

      {/* Header */}
      <div className="flex items-center justify-between mb-3 shrink-0">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Jessi</h1>
          <p className="text-sm text-gray-400">Your personal career assistant</p>
        </div>
        {messages.length > 0 && (
          <button
            onClick={handleClear}
            disabled={clearing}
            className="text-xs text-gray-300 hover:text-gray-500 disabled:opacity-50"
          >
            {clearing ? 'Clearing…' : 'Clear chat'}
          </button>
        )}
      </div>

      {/* Message thread */}
      <div className="flex-1 overflow-y-auto pr-1 flex flex-col">
        {loadingHistory ? (
          <div className="flex-1 flex items-center justify-center text-pink-300 animate-pulse text-sm">
            Loading conversation…
          </div>
        ) : messages.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-6 pb-4">
            <div className="text-center">
              <div className="mx-auto mb-3 w-16 h-16"><JessiLogo size={64} /></div>
              <p className="text-gray-700 font-medium">Hey — I'm Jessi.</p>
              <p className="text-gray-400 text-sm mt-1 max-w-xs">I know your resume, your preferences, and what you're looking for. Ask me anything.</p>
            </div>
            <div className="flex flex-col gap-2 w-full max-w-sm">
              {STARTER_PROMPTS.map(p => (
                <button
                  key={p}
                  onClick={() => send(p)}
                  className="text-left text-sm text-gray-600 bg-white border border-gray-100 hover:border-pink-200 hover:text-pink-600 rounded-2xl px-4 py-2.5 transition-colors shadow-sm"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col justify-end pt-2">
            {renderMessages()}
            {sending && <TypingDots />}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* Input bar */}
      <div className="shrink-0 pt-3">
        <div className="flex gap-2 bg-white border border-pink-100 rounded-2xl px-3 py-2 shadow-sm focus-within:ring-2 focus-within:ring-pink-200 focus-within:border-pink-300">
          <textarea
            ref={inputRef}
            value={input}
            onChange={e => {
              setInput(e.target.value)
              // Auto-height
              e.target.style.height = 'auto'
              e.target.style.height = Math.min(e.target.scrollHeight, 120) + 'px'
            }}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                send()
              }
            }}
            placeholder="Ask Jessi anything…"
            rows={1}
            disabled={sending}
            className="flex-1 text-sm text-gray-800 placeholder-gray-300 resize-none focus:outline-none disabled:opacity-50 leading-relaxed bg-transparent"
            style={{ maxHeight: '120px', overflowY: 'auto' }}
          />
          <button
            onClick={() => send()}
            disabled={!input.trim() || sending}
            className="self-end w-8 h-8 rounded-xl bg-pink-500 hover:bg-pink-400 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center transition-colors shrink-0"
          >
            <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 10.5 12 3m0 0 7.5 7.5M12 3v18" />
            </svg>
          </button>
        </div>
        <p className="text-center text-xs text-gray-300 mt-1.5">
          Shift+Enter for new line · Enter to send ·{' '}
          <a href="/settings" className="hover:text-pink-400 transition-colors">Add resume &amp; goals in Settings</a>
        </p>
      </div>
    </div>
  )
}
