import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { fmt, TimerRing } from '../components/TimerRing'
import type { ClockStyle } from '../prefs'
import { ReadingSheet } from '../components/ReadingSheet'
import { Book, Chevron, Pause, Play, Shield } from '../components/Icons'
import { NotePicker } from '../components/NotePicker'
import { IvyGrowth } from '../components/IvyGrowth'
import { uploadFiles, type Material } from '../data/library'
import { ACCEPT } from '../lib/extract'
import type { Note } from '../data/mock'
import type { usePomodoro } from '../hooks/usePomodoro'

interface Props {
  note: Note
  timer: ReturnType<typeof usePomodoro>
  longEvery: number
  guardOn: boolean
  muted?: boolean
  reading: boolean
  setReading: (r: boolean) => void
  subIdx: number
  setSubIdx: (i: number) => void
  finished: Set<number>
  onFinish: () => void
  readSecs: number // time spent reading the open part
  needSecs: number // reading time needed before it can be marked as finished
  clock?: ClockStyle
  files: Material[] // the student's uploaded and imported files
  onPickNote: (m: Material) => void
  grow: number | null // when the last focus interval ended, while ivy is still growing over the timer
}

/** Focus mode (Figure 4.1 and 4.2): the Pomodoro ring, or the reading sheet with a small timer. */
export function FocusMode({ note, timer, longEvery, guardOn, muted, reading, setReading, subIdx, setSubIdx, finished, onFinish, readSecs, needSecs, clock, files, onPickNote, grow }: Props) {
  const sub = note.subChapters[subIdx] ?? note.subChapters[0]
  // After a long break the dots start again; during the long break all four stay lit.
  const done = timer.phase === 'long' ? longEvery : timer.completed % longEvery
  const [picker, setPicker] = useState(false)
  const [warn, setWarn] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const closePicker = useCallback(() => setPicker(false), [])
  const pickUpload = () => { setPicker(false); fileRef.current?.click() }
  const fitRef = useFitToParent(reading, clock, warn)
  const fileInput = <input ref={fileRef} type="file" hidden multiple accept={ACCEPT}
    onChange={(e) => { if (e.target.files?.length) setWarn(uploadFiles(e.target.files)); e.target.value = '' }} />
  const warnEl = warn && <p className="form-error" role="alert">{warn}</p>
  const pickerEl = picker && <NotePicker current={note.id} files={files} onUpload={pickUpload} onClose={closePicker}
    onPick={(m) => { setPicker(false); onPickNote(m) }} />

  if (reading && sub) {
    return (
      <div className="reading">
        <div className="mini-timer glass">
          <span>{timer.phase === 'focus' ? 'Focus' : 'Break'}</span>
          <strong className="display">{fmt(timer.remaining)}</strong>
          <button className="link-btn" onClick={timer.running ? timer.pause : timer.start}>{timer.running ? 'Pause' : 'Start'}</button>
        </div>
        {fileInput}
        <ReadingSheet note={note} sub={sub} finished={finished.has(sub.id)} onFinish={onFinish} readSecs={readSecs} needSecs={needSecs}
          onClose={() => setReading(false)}
          nextTitle={note.subChapters[subIdx + 1]?.title}
          onNext={() => setSubIdx(subIdx + 1)} onPart={setSubIdx}
          prevTitle={subIdx > 0 ? note.subChapters[subIdx - 1]?.title : undefined}
          onPrev={() => setSubIdx(subIdx - 1)}
          picker={<div className="picker-anchor">
            <button className="link-btn" data-picker-toggle aria-expanded={picker} onClick={() => setPicker(!picker)}>Choose notes <Chevron size={13} /></button>
            {pickerEl}
          </div>} />
      </div>
    )
  }

  return (
    <div className="focus" ref={fitRef}>
      <div className="timer-wrap">
        <TimerRing remaining={timer.remaining} progress={timer.progress} phase={timer.phase} running={timer.running} done={done} cycle={longEvery} clock={clock} />
        {grow !== null && <IvyGrowth key={grow} style="swag-round" round={!clock || ['Ring', 'Analog', 'Dots'].includes(clock)} />}
      </div>
      {fileInput}
      {warnEl}
      {sub
        ? <p className="studying">{timer.phase === 'focus' ? 'Studying' : 'Up next'} <strong>{sub.title}</strong> · {note.title}</p>
        : <p className="studying">No notes yet. <button className="link-btn" onClick={() => fileRef.current?.click()}>Upload notes</button> to read them here.</p>}
      <div className="controls">
        <button className="btn btn-accent" onClick={timer.running ? timer.pause : timer.start}>
          {timer.running ? <><Pause size={16} /> Pause</> : <><Play size={16} /> {timer.phase === 'focus' ? (timer.progress > 0 ? 'Resume' : 'Start focus') : 'Start break'}</>}
        </button>
        <button className="btn btn-ghost" onClick={timer.reset} disabled={timer.progress === 0}>Reset</button>
        <div className="picker-anchor">
          <button className="btn btn-ghost" data-picker-toggle aria-expanded={picker} onClick={() => setPicker(!picker)}><Book size={17} /> Open notes</button>
          {pickerEl}
        </div>
      </div>
      <p className="guard"><Shield size={14} /> {guardOn ? 'Focus guard on · leaving this page restarts the interval' : 'Focus guard is off'}{muted ? ' · notifications muted' : ''}</p>
    </div>
  )
}

/**
 * Shrinks the focus block (clock, buttons and guard line) just enough to fit the space between the
 * top and bottom zones, so nothing overlaps in a small window. It never grows past its natural size.
 */
function useFitToParent(...deps: unknown[]) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    const box = el?.parentElement
    if (!el || !box) return
    const fit = () => {
      el.style.zoom = '1'
      const cs = getComputedStyle(box)
      const availH = box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)
      const availW = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
      const z = Math.min(1, availH / el.scrollHeight, availW / el.scrollWidth)
      el.style.zoom = z < 1 ? String(Math.max(0.4, Math.floor(z * 100) / 100)) : ''
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(box)
    return () => ro.disconnect()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return ref
}
