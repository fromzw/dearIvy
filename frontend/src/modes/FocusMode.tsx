import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { fmt, TimerRing } from '../components/TimerRing'
import type { ClockStyle } from '../prefs'
import { ReadingSheet } from '../components/ReadingSheet'
import { Book, Chevron, Pause, Play, Shield, Upload } from '../components/Icons'
import { NotePicker } from '../components/NotePicker'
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
  clock?: ClockStyle
  sample: Note // the built-in sample note
  files: Material[] // the student's uploaded and imported files
  onPickNote: (m: Material | null) => void
  onAllNotes: () => void
  useSample: boolean // the student chose to start with the sample notes instead of uploading
  onUseSample: () => void
}

/** Focus mode (Figure 4.1 and 4.2): the Pomodoro ring, or the reading sheet with a small timer. */
export function FocusMode({ note, timer, longEvery, guardOn, muted, reading, setReading, subIdx, setSubIdx, finished, onFinish, clock, sample, files, onPickNote, onAllNotes, useSample, onUseSample }: Props) {
  const sub = note.subChapters[subIdx] ?? note.subChapters[0]
  // After a long break the dots start again; during the long break all four stay lit.
  const done = timer.phase === 'long' ? longEvery : timer.completed % longEvery
  const [picker, setPicker] = useState(false)
  const [warn, setWarn] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const closePicker = useCallback(() => setPicker(false), [])
  const pickUpload = () => { setPicker(false); fileRef.current?.click() }
  const ready = files.filter((m) => m.status === 'ready')
  const readingFiles = files.filter((m) => m.status === 'reading')
  // Before the first focus interval, students without notes of their own are asked to upload some.
  const fresh = timer.phase === 'focus' && !timer.running && timer.progress === 0 && timer.completed === 0
  const askUpload = fresh && !ready.length && !useSample
  const fitRef = useFitToParent(reading, clock, askUpload, readingFiles.length, warn)

  const fileInput = <input ref={fileRef} type="file" hidden multiple accept={ACCEPT}
    onChange={(e) => { if (e.target.files?.length) setWarn(uploadFiles(e.target.files)); e.target.value = '' }} />
  const pickerEl = picker && <NotePicker current={note.id} sample={sample} files={files} onUpload={pickUpload} onClose={closePicker}
    onPick={(m) => { setPicker(false); onPickNote(m) }} />

  if (reading) {
    return (
      <div className="reading">
        <div className="mini-timer glass">
          <span>{timer.phase === 'focus' ? 'Focus' : 'Break'}</span>
          <strong className="display">{fmt(timer.remaining)}</strong>
          <button className="link-btn" onClick={timer.running ? timer.pause : timer.start}>{timer.running ? 'Pause' : 'Start'}</button>
        </div>
        {fileInput}
        <ReadingSheet note={note} sub={sub} finished={finished.has(sub.id)} onFinish={onFinish}
          onClose={() => setReading(false)}
          nextTitle={note.subChapters[subIdx + 1]?.title}
          onNext={() => setSubIdx(subIdx + 1)} onPart={setSubIdx}
          picker={<div className="picker-anchor">
            <button className="link-btn" data-picker-toggle aria-expanded={picker} onClick={() => setPicker(!picker)}>Choose notes <Chevron size={13} /></button>
            {pickerEl}
          </div>} />
      </div>
    )
  }

  return (
    <div className="focus" ref={fitRef}>
      <TimerRing remaining={timer.remaining} progress={timer.progress} phase={timer.phase} running={timer.running} done={done} cycle={longEvery} clock={clock} />
      {fileInput}
      {askUpload && (
        <div className="upload-hint glass" role="note">
          <Upload size={20} />
          <div>
            <strong>Upload your notes before you start</strong>
            <p>{readingFiles.length
              ? `Reading ${readingFiles.length === 1 ? readingFiles[0].title : `${readingFiles.length} files`}… You can start as soon as it’s ready.`
              : 'Then you can open them here while you focus, and Ivy makes study cards from them. PDF, Word, PowerPoint, pictures or text.'}</p>
            {warn && <p className="form-error" role="alert">{warn}</p>}
            <div className="hint-actions">
              <button className="btn btn-accent sm" onClick={() => fileRef.current?.click()}><Upload size={15} /> Upload notes</button>
              <button className="link-btn" onClick={onAllNotes}>Import from Google Classroom</button>
              <button className="link-btn" onClick={onUseSample}>Use the sample notes</button>
            </div>
          </div>
        </div>
      )}
      <p className="studying">{timer.phase === 'focus' ? 'Studying' : 'Up next'} <strong>{sub.title}</strong> · {note.title}</p>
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
