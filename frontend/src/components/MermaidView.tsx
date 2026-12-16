import { useEffect, useRef, useState } from 'react'

let ready: Promise<typeof import('mermaid').default> | null = null
/** Mermaid is large, so it is only loaded the first time a diagram is drawn. */
function load() {
  ready ??= import('mermaid').then(({ default: m }) => {
    m.initialize({
      startOnLoad: false,
      securityLevel: 'strict', // labels are plain text; no links, scripts or HTML from the diagram
      theme: 'base',
      fontFamily: 'inherit',
      themeVariables: {
        primaryColor: '#e7f0ea', primaryBorderColor: '#2f6b4a', primaryTextColor: '#22302a', lineColor: '#5a6760',
        secondaryColor: '#e8eef6', tertiaryColor: '#f6efe7', fontSize: '14px',
        actorBkg: '#e7f0ea',
        xyChart: { plotColorPalette: '#2f6b4a, #3a6ea5, #b0683a, #7a52a3', backgroundColor: '#fbfcfa' },
        pie1: '#2f6b4a', pie2: '#3a6ea5', pie3: '#b0683a', pie4: '#7a52a3', pie5: '#a8435f', pie6: '#2f8a86', actorBorder: '#2f6b4a', signalColor: '#22302a', noteBkgColor: '#f3f1e8', noteBorderColor: '#c9b46a',
      },
    })
    return m
  })
  return ready
}

let n = 0
/** Draws a Mermaid diagram as SVG. Calls onFail when the diagram can't be drawn, so a simpler one can be shown. */
export function MermaidView({ code: raw, onFail, big = false }: { code: string; onFail: () => void; big?: boolean }) {
  // Side-by-side flowcharts shrink to nothing in the narrow panel, so they are drawn top to bottom there.
  const code = big ? raw : raw.replace(/^(flowchart|graph)\s+(LR|RL)\b/, '$1 TD')
  const box = useRef<HTMLDivElement>(null)
  const [done, setDone] = useState(false)
  useEffect(() => {
    let gone = false
    setDone(false)
    void load().then(async (m) => {
      try {
        const { svg } = await m.render(`dg-${++n}`, code)
        if (!gone && box.current) { box.current.innerHTML = svg; setDone(true) }
      } catch { if (!gone) onFail() }
    }).catch(() => { if (!gone) onFail() })
    return () => { gone = true }
  }, [code]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      {!done && <p className="typing" aria-label="Drawing"><i /><i /><i /></p>}
      <div className={`mermaid-box${big ? ' big' : ''}`} ref={box} />
    </>
  )
}
