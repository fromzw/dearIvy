import { useEffect, useRef, useState } from 'react'
import { IvyMark } from '../components/IvyMark'
import { Minus, Send } from '../components/Icons'
import { askIvy, greeting, suggestions, type ChatMessage } from '../data/chatApi'
import { scenes, type Scene } from '../prefs'

function useClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 10_000)
    return () => window.clearInterval(id)
  }, [])
  return now
}

function greet(h: number) {
  if (h < 5) return ['Still up', 'Go gently, it’s late.']
  if (h < 12) return ['Good morning', 'A calm start counts.']
  if (h < 18) return ['Good afternoon', 'Ease in, no rush.']
  return ['Good evening', 'No pressure tonight.']
}

interface Props {
  scene: Scene
  setScene: (s: Scene) => void
  nextPart: string
  onSkim: () => void
  onCards: () => void
}

/** Ambient mode (Figure 4.5): clock, greeting, light suggestions and the chat with Ivy. Focus guard is off here. */
export function AmbientMode({ scene, setScene, nextPart, onSkim, onCards }: Props) {
  const now = useClock()
  const [chat, setChat] = useState(false)
  const [msgs, setMsgs] = useState<ChatMessage[]>([greeting])
  const [typing, setTyping] = useState(false)
  const [draft, setDraft] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const time = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
  const [hello, line] = greet(now.getHours())

  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' }) }, [msgs, typing])

  const send = async (text: string) => {
    const t = text.trim()
    if (!t || typing) return
    setDraft('')
    setMsgs((m) => [...m, { from: 'me', text: t }])
    setTyping(true)
    const reply = await askIvy(t)
    setTyping(false)
    setMsgs((m) => [...m, { from: 'ivy', text: reply }])
  }

  if (!chat) {
    return (
      <div className="ambient">
        <div className="clock display" aria-label={`The time is ${time}`}>{time}</div>
        <p className="greeting display">{hello}. {line}</p>
        <div className="ambient-actions">
          <button className="btn btn-accent" onClick={() => setChat(true)}><IvyMark size={18} /> Talk to Ivy</button>
          <button className="btn btn-ghost" onClick={onSkim}>Skim {nextPart}</button>
          <button className="btn btn-ghost" onClick={onCards}>Flip 5 easy cards</button>
        </div>
        <div className="scene-picker" role="radiogroup" aria-label="Scene">
          <span className="muted small">Scene</span>
          {scenes.map((s) => (
            <button key={s} role="radio" aria-checked={s === scene} className={`chip ${s === scene ? 'on' : ''}`} onClick={() => setScene(s)}>{s}</button>
          ))}
        </div>
        <p className="muted small">Relaxed session · switching tabs won’t reset anything</p>
      </div>
    )
  }

  return (
    <div className="ambient chatting">
      <div className="clock-line"><span className="display">{time}</span> <em className="display">{hello}</em></div>
      <section className="glass chat" aria-label="Chat with Ivy">
        <header className="chat-head">
          <span className="ivy-badge"><IvyMark size={20} /></span>
          <div>
            <strong className="display">Ivy</strong>
            <small>Your study companion · answers from your notes</small>
          </div>
          <button className="icon-btn sm glass" aria-label="Close chat" onClick={() => setChat(false)}><Minus size={16} /></button>
        </header>
        <div className="chat-list" ref={list} aria-live="polite">
          {msgs.map((m, i) => <p key={i} className={`bubble ${m.from}`}>{m.text}</p>)}
          {typing && <p className="bubble ivy typing" aria-label="Ivy is typing"><i /><i /><i /></p>}
        </div>
        <div className="chat-suggest">
          {suggestions.map((s) => <button key={s} className="chip sm" onClick={() => send(s)} disabled={typing}>{s}</button>)}
        </div>
        <form className="chat-input" onSubmit={(e) => { e.preventDefault(); send(draft) }}>
          <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Ask Ivy anything…" aria-label="Message Ivy" maxLength={500} />
          <button className="send" aria-label="Send" disabled={!draft.trim() || typing}><Send size={18} /></button>
        </form>
      </section>
    </div>
  )
}
