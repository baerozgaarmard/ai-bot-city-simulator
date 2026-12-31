import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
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
    let unsubscribe: (() => void) | null = null
    Promise.all([import('phaser'), import('../city/PhaserScene')]).then(([Phaser, scene]) => {
      if (cancelled || !ref.current) return
      // Ready comes from the scene's create(), not from constructing
      // the Game: Phaser boots asynchronously and preload() loads the
      // v3 building PNGs before create() runs, so declaring ready
      // here dropped the loading text and showed the zoom buttons
      // over a blank pane while they still forwarded to no scene
      // (see onSceneReady in PhaserScene). Subscribe first, so a
      // fast boot cannot create the scene before anyone is listening.
      unsubscribe = scene.onSceneReady(() => { if (!cancelled) setStatus('ready') })
      game = new Phaser.default.Game({ type: Phaser.default.AUTO, parent: ref.current, width: 960, height: 560, backgroundColor: '#0a0a0b', scene: [scene.PhaserScene], scale: { mode: Phaser.default.Scale.RESIZE, autoCenter: Phaser.default.Scale.CENTER_BOTH } })
    }).catch(() => { if (!cancelled) setStatus('error') })
    return () => { cancelled = true; unsubscribe?.(); game?.destroy(true) }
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
  // The city camera was pointer-only: pan is a drag, zoom is the
  // wheel and sprite selection is a click, and the viewport div's
  // aria-label sat on a generic element, so it never reached the
  // accessibility tree at all — measured in a browser probe, the
  // main landmark's snapshot started at the Event Console with no
  // city in it, and Tab never landed on the city, so a keyboard
  // user could not pan or zoom at all (Follow/Focus/Reset Camera
  // buttons aside). The viewport is now a named, focusable region
  // whose label carries the keys: arrows pan, +/- zoom, through the
  // same lazy PhaserScene import App uses for its camera buttons,
  // so Phaser stays out of the first bundle. Selection already has
  // a keyboard path (the registry rows), so it needs no key here.
  const onCityKey = (e: KeyboardEvent) => {
    // Modified keys belong to the browser/OS, not the camera: the
    // handler used to match e.key alone, so with the city focused
    // Alt+ArrowRight (browser forward; Alt+ArrowLeft is back)
    // panned the camera instead, and Ctrl/Cmd+= — browser zoom,
    // the control a low-vision user reaches for — zoomed the city
    // and preventDefault blocked the page zoom, measured in a
    // browser probe at 1400x900 (Alt/Ctrl/Meta+ArrowRight each
    // scrolled the same 102.61px as a plain ArrowRight, Ctrl+=
    // took the city zoom 0.624 -> 0.780). Shift stays: '+' and
    // '_' are shifted keys on common layouts, so gating it would
    // break the zoom keys themselves.
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const step = 64
    const pan: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
    if (pan[e.key]) { e.preventDefault(); const [dx, dy] = pan[e.key]; import('../city/PhaserScene').then(s => s.panCamera(dx, dy)) }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); import('../city/PhaserScene').then(s => s.zoomCamera(1.25)) }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); import('../city/PhaserScene').then(s => s.zoomCamera(0.8)) }
  }
  return (
    <div ref={ref} className="city-viewport relative w-full h-full min-h-0 bg-[#0a0a0b]" role="region" tabIndex={0} aria-label="City viewport. Use arrow keys to pan, plus and minus keys to zoom." onKeyDown={onCityKey}>
      {status === 'loading' && <p className="p-4 text-sm text-gray-300" role="status">Loading city…</p>}
      {status === 'error' && <p className="p-4 text-sm text-red-400" role="alert">City could not load. Try reloading the page — the agent list and controls above still work.</p>}
      {/* On-screen zoom for touch: zoom was the wheel and the +/-
          keys, neither of which a phone has, and there is no pinch
          handler, so on a 390x844 touch probe the button list held
          no zoom control at all and the fitted district view was
          the only zoom a touch user could ever see (Follow/Focus/
          Reset Camera centre or refit, they do not zoom). Two 44px
          buttons over the canvas corner drive the same zoomCamera
          the keys do, centre-anchored within the wheel's clamp;
          they sit above the canvas (z-10) so a tap lands on the
          button, not the pan drag, and only once the city is
          ready, so they never offer a zoom that cannot happen. The
          column needs 100px (8 offset + 44 + 4 gap + 44), but a
          short slot can be 84-86px tall (320x400, 568x320, where the
          console caps at half the pane), so Zoom out hung below the
          city into the Event Console and covered the top strip of
          its Clear button and the corner of its search box — taps
          there zoomed instead of clearing/searching, measured in a
          browser probe. The viewport is a size container (see
          index.css) and the stack turns into a 52px row exactly
          when the slot is under 100px; ordinary heights keep the
          column. */}
      {status === 'ready' && (
        <div className="zoom-stack absolute right-2 top-2 z-10 flex flex-col gap-1">
          <button className="w-11 h-11 rounded bg-gray-800/90 text-lg leading-none hover:bg-gray-700" aria-label="Zoom in" onClick={() => import('../city/PhaserScene').then(s => s.zoomCamera(1.25))}>+</button>
          <button className="w-11 h-11 rounded bg-gray-800/90 text-lg leading-none hover:bg-gray-700" aria-label="Zoom out" onClick={() => import('../city/PhaserScene').then(s => s.zoomCamera(0.8))}>−</button>
        </div>
      )}
    </div>
  )
}
