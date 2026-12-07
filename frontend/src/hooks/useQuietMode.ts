import { useEffect, useState } from 'react'

type TauriWindow = { __TAURI_INTERNALS__?: { invoke: (cmd: string, args?: Record<string, unknown>) => Promise<unknown> } }
const tauri = () => (window as unknown as TauriWindow).__TAURI_INTERNALS__

export type QuietState = 'idle' | 'on' | 'needs-setup' | 'unsupported' | 'web'
export const isDesktopApp = () => Boolean(tauri())
export const isMac = () => /Mac/i.test(navigator.platform || navigator.userAgent)

/**
 * Mutes the computer's notification pop-ups while `active` is true and puts them back afterwards.
 * Only the desktop app can do this; in a browser it reports 'web' and does nothing.
 */
export function useQuietMode(active: boolean): QuietState {
  const [state, setState] = useState<QuietState>(() => (tauri() ? 'idle' : 'web'))
  useEffect(() => {
    const t = tauri()
    if (!t) return
    let cancelled = false
    t.invoke('set_quiet', { on: active })
      .then(() => { if (!cancelled) setState(active ? 'on' : 'idle') })
      .catch((e: unknown) => {
        if (cancelled) return
        const msg = String(e)
        setState(msg.startsWith('setup') ? 'needs-setup' : 'unsupported')
      })
    return () => { cancelled = true }
  }, [active])
  return state
}
