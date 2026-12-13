import { useEffect, useRef, useState } from 'react'
import { engine } from '../simulation/engine'
import { useUI } from '../stores/store'

// One fallback tick for when Phaser never loaded. engine.step() is
// otherwise only called from PhaserScene.update(), so a failed Phaser
// load (WebGL blocked, chunk error) left the whole simulation frozen
// behind the "controls still work" message — tick, clock, agents and
// events never advanced, and Pause/Speed toggled a loop that did not
// exist. This applies the same rules the Phaser loop does: honour
// pause and speed, and clamp the elapsed time to 100ms so returning
// to a hidden tab does not jump the clock by the whole absence.
export function fallbackStep(acc: { v: number }, elapsedMs: number) {
  const ui = useUI.getState()
  engine.paused = ui.paused; engine.speed = ui.speed
  if (!ui.paused) engine.step((Math.min(elapsedMs, 100) / 1000) * ui.speed, acc)
  ui.sync()
}

// shortcut: Phaser is loaded on demand, not at page load — the shell renders first.
// If Phaser fails (e.g. WebGL blocked), the error state replaces a stuck blank canvas.
export default function CityView() {
  const ref = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  useEffect(() => {
    if (!ref.current) return
    let cancelled = false
    let game: { destroy: (removeCanvas: boolean) => void } | null = null
    Promise.all([import('phaser'), import('../city/PhaserScene')]).then(([Phaser, scene]) => {
      if (cancelled || !ref.current) return
      game = new Phaser.default.Game({ type: Phaser.default.AUTO, parent: ref.current, width: 960, height: 560, backgroundColor: '#0a0a0b', scene: [scene.PhaserScene], scale: { mode: Phaser.default.Scale.RESIZE, autoCenter: Phaser.default.Scale.CENTER_BOTH } })
      setStatus('ready')
    }).catch(() => { if (!cancelled) setStatus('error') })
    return () => { cancelled = true; game?.destroy(true) }
  }, [])
  // No Phaser loop will ever run in the error state, so drive the
  // engine from a plain interval instead (see fallbackStep). Only
  // the error state does this: while loading, Phaser may still take
  // over, and stepping here too would double-advance the sim.
  useEffect(() => {
    if (status !== 'error') return
    const acc = { v: 0 }
    let last = performance.now()
    const id = setInterval(() => { const now = performance.now(); fallbackStep(acc, now - last); last = now }, 100)
    return () => clearInterval(id)
  }, [status])
  return (
    <div ref={ref} className="w-full h-full min-h-0 bg-[#0a0a0b]" aria-label="City viewport">
      {status === 'loading' && <p className="p-4 text-sm text-gray-300" role="status">Loading city…</p>}
      {status === 'error' && <p className="p-4 text-sm text-red-400" role="alert">City could not load. Try reloading the page — the agent list and controls above still work.</p>}
    </div>
  )
}
