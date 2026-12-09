import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { IvyMark, type IvyMood } from '../components/IvyMark'
import { Refresh, Send } from '../components/Icons'
import { askIvy, greeting, loadChat, newId, saveChat, starters, type ChatAction, type ChatContext, type ChatMessage } from '../data/chatApi'

/** The real time, ticking on the second boundary so the minute flips exactly when it changes. */
function useClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let id = 0
    const tick = () => { setNow(new Date()); id = window.setTimeout(tick, 1000 - (Date.now() % 1000) + 5) }
    id = window.setTimeout(tick, 1000 - (Date.now() % 1000) + 5)
    return () => window.clearTimeout(id)
  }, [])
  return now
}

function greet(h: number) {
  if (h < 5) return ['Still up', 'Go gently, it’s late.']
  if (h < 12) return ['Good morning', 'A calm start counts.']
  if (h < 18) return ['Good afternoon', 'Ease in, no rush.']
  return ['Good evening', 'No pressure tonight.']
}

const hm = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString()
const dayLabel = (t: number) => {
  const d = new Date(t), today = new Date()
  const y = new Date(today); y.setDate(today.getDate() - 1)
  if (d.toDateString() === today.toDateString()) return 'Today'
  if (d.toDateString() === y.toDateString()) return 'Yesterday'
  return d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' })
}

interface Props {
  name?: string
  reviewsDue: number
  nextPart: string
  topics: ChatContext['topics']
  focusMin: number
  hiddenCard?: ChatContext['hiddenCard']
  onAction: (a: ChatAction) => void
}

/**
 * Ivy mode: the time as it is right now, and a chat with Ivy. A relaxed space, so the focus guard is
 * off here. Replies are worked out on this device from the student's notes (data/chatApi.ts).
 */
export function IvyMode({ name, reviewsDue, nextPart, topics, focusMin, hiddenCard, onAction }: Props) {
  const now = useClock()
  const [msgs, setMsgs] = useState<ChatMessage[]>(() => { const h = loadChat(); return h.length ? h : [greeting({ now: new Date(), name })] })
  const [follow, setFollow] = useState<string[]>(starters)
  const [typing, setTyping] = useState(false)
  const [streaming, setStreaming] = useState<{ id: string; shown: number } | null>(null)
  const [draft, setDraft] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  const time = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
  const secs = String(now.getSeconds()).padStart(2, '0')
  const date = now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })
  const [hello, line] = greet(now.getHours())
  const busy = typing || !!streaming
  const mood: IvyMood = typing ? 'playful' : 'welcome'

  useEffect(() => saveChat(msgs), [msgs])
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' }) }, [msgs, typing, streaming?.shown])
  useEffect(() => { if (window.matchMedia('(pointer: fine)').matches) box.current?.focus() }, [])

  // The textarea grows with what's typed, up to about five lines.
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`
  }, [draft])

  // Ivy's newest reply appears a few words at a time.
  useEffect(() => {
    if (!streaming) return
    const m = msgs.find((x) => x.id === streaming.id)
    const t = window.setTimeout(() => {
      const nextSpace = m ? m.text.indexOf(' ', streaming.shown + 6) : -1
      setStreaming(nextSpace === -1 ? null : { id: streaming.id, shown: nextSpace })
    }, 28)
    return () => window.clearTimeout(t)
  }, [streaming, msgs])

  const send = async (text: string) => {
    const t = text.trim()
    if (!t || busy) return
    setDraft('')
    setMsgs((m) => [...m, { id: newId(), from: 'me', text: t, at: Date.now() }])
    setTyping(true)
    const r = await askIvy(t, { now: new Date(), name, reviewsDue, nextPart, topics, focusMin, hiddenCard })
    const id = newId()
    setTyping(false)
    setMsgs((m) => [...m, { id, from: 'ivy', text: r.text, at: Date.now(), source: r.source, actions: r.actions }])
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) setStreaming({ id, shown: 0 })
    setFollow(r.follow ?? starters)
  }

  const clear = () => {
    setMsgs([greeting({ now: new Date(), name })])
    setFollow(starters)
    setStreaming(null)
  }

  return (
    <div className="ivy-mode">
      <section className="ivy-side" aria-label="Current time">
        <div className="clock display" role="timer" aria-live="off" aria-label={`The time is ${time}`}>
          {time}<span className="clock-secs" aria-hidden="true">{secs}</span>
        </div>
        <p className="ivy-date">{date}</p>
        <p className="greeting display">{hello}. {line}</p>
        <div className="ivy-quick">
          {nextPart && <button className="btn btn-ghost sm" onClick={() => onAction('read')}>Skim {nextPart}</button>}
          <button className="btn btn-ghost sm" onClick={() => onAction('review')}>Flip 5 easy cards</button>
        </div>
        <p className="muted small ivy-relaxed">Relaxed session · switching tabs won’t reset anything</p>
      </section>

      <section className="glass chat" aria-label="Chat with Ivy">
        <header className="chat-head">
          <span className="ivy-badge"><IvyMark mood={mood} size={22} /></span>
          <div>
            <strong className="display">Ivy</strong>
            <small>{typing ? 'typing…' : 'Your study companion · answers from your notes'}</small>
          </div>
          <span className="chat-clock" aria-hidden="true">{time}</span>
          <button className="icon-btn sm plain" aria-label="Start a new chat" title="New chat" onClick={clear} disabled={busy}><Refresh size={16} /></button>
        </header>
        <div className="chat-list" ref={list} aria-live="polite">
          {msgs.map((m, i) => {
            const prev = msgs[i - 1]
            const newDay = !prev || !sameDay(prev.at, m.at)
            const first = newDay || prev.from !== m.from
            const next = msgs[i + 1]
            const last = !next || next.from !== m.from || !sameDay(next.at, m.at)
            const shown = streaming?.id === m.id ? m.text.slice(0, streaming.shown) : m.text
            const done = streaming?.id !== m.id
            return (
              <div key={m.id ?? i} className={`msg ${m.from} ${first ? 'first' : ''} ${last ? 'last' : ''}`}>
                {newDay && <p className="chat-day"><span>{dayLabel(m.at)}</span></p>}
                <div className="msg-row">
                  {m.from === 'ivy' && <span className="msg-avatar" aria-hidden="true">{first && <IvyMark size={15} />}</span>}
                  <div className="msg-body">
                    <p className={`bubble ${m.from}`}>{shown}{!done && <span className="caret" aria-hidden="true" />}</p>
                    {done && m.source && <small className="msg-source">From {m.source}</small>}
                    {done && m.actions && (
                      <div className="msg-actions">
                        {m.actions.map((a) => <button key={a.label} className="chip sm" onClick={() => onAction(a.do)}>{a.label}</button>)}
                      </div>
                    )}
                    {last && done && <small className="msg-time">{m.from === 'ivy' ? 'Ivy · ' : ''}{hm(m.at)}</small>}
                  </div>
                </div>
              </div>
            )
          })}
          {typing && (
            <div className="msg ivy first last">
              <div className="msg-row">
                <span className="msg-avatar" aria-hidden="true"><IvyMark size={15} /></span>
                <p className="bubble ivy typing" aria-label="Ivy is typing"><i /><i /><i /></p>
              </div>
            </div>
          )}
        </div>
        <div className="chat-suggest" aria-label="Suggestions">
          {follow.map((s) => <button key={s} className="chip sm" onClick={() => send(s)} disabled={busy}>{s}</button>)}
        </div>
        <form className="chat-input" onSubmit={(e) => { e.preventDefault(); void send(draft) }}>
          <textarea ref={box} rows={1} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Message Ivy…" aria-label="Message Ivy" maxLength={500}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(draft) } }} />
          <button className="send" aria-label="Send" disabled={!draft.trim() || busy}><Send size={18} /></button>
        </form>
      </section>
    </div>
  )
}
