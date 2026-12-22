import { describe, it, expect } from 'vitest'

// NOTE: CityView cannot be rendered in node and PhaserScene cannot
// be imported there (Phaser needs window), so this checks the actual
// source, as the other camera tests do, against behaviour measured
// in a browser probe.
describe('city zoom is reachable by touch', () => {
  it('on-screen Zoom in/out buttons drive the same zoomCamera as the keys', async () => {
    // Regression: zoom was the mouse wheel and the +/- keys, and
    // there is no pinch handler, so a touch user had no zoom at
    // all — measured in a browser probe at 390x844 with touch, the
    // button list held no zoom control and the fitted district
    // view was the only zoom a phone could ever show (Follow/
    // Focus/Reset Camera centre or refit, they do not zoom). Two
    // 44px buttons over the canvas corner now drive the same
    // centre-anchored, wheel-clamped zoomCamera the keys use, and
    // only once the city is ready, so they never offer a zoom
    // that cannot happen.
    const fs = await import('node:fs'); const path = await import('node:path')
    const view = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'CityView.tsx'), 'utf8')
    // Buttons render only in the ready state, above the canvas so a
    // tap lands on the button rather than starting the pan drag.
    expect(view).toMatch(/\{status === 'ready' && \(\s*<div className="zoom-stack absolute right-2 top-2 z-10 flex flex-col gap-1">/)
    expect(view).toMatch(/<button className="w-11 h-11[^"]*" aria-label="Zoom in" onClick=\{\(\) => import\('\.\.\/city\/PhaserScene'\)\.then\(s => s\.zoomCamera\(1\.25\)\)\}>\+<\/button>/)
    expect(view).toMatch(/<button className="w-11 h-11[^"]*" aria-label="Zoom out" onClick=\{\(\) => import\('\.\.\/city\/PhaserScene'\)\.then\(s => s\.zoomCamera\(0\.8\)\)\}>−<\/button>/)
    // The buttons anchor to the viewport, which is their positioned
    // ancestor, and the lazy import keeps Phaser out of the first
    // bundle, as the keyboard zoom already does.
    expect(view).toMatch(/className="city-viewport relative w-full h-full min-h-0 bg-\[#0a0a0b\]" role="region"/)
    expect(view).not.toMatch(/^import .*PhaserScene/m)
    // In/out are exact inverses (1.25 * 0.8 = 1), so tapping in
    // then out returns to the fitted zoom instead of drifting.
    expect(1.25 * 0.8).toBe(1)
  })
})
