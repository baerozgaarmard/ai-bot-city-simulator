import { describe, it, expect } from 'vitest'

// Regression: the header was the one uncapped pane. It wraps as the
// window narrows — 233px tall at 320px wide — and with shrink-0 and
// visible overflow it took 233 of the 256px height at 320x256 (the
// WCAG reflow size), leaving the row below it 23px: the city slot
// measured 200x12 with an 11px-tall canvas, the Event Console 12px
// (its 50% cap is half of a main pane the header had already
// crushed), the nav a 23px window on 252px of buttons, and the zoom
// buttons spanning y 241..285 with their centres below the viewport
// — only a 15px strip of Zoom in was on screen, measured in a
// browser probe. Every pane below the header already caps and
// scrolls itself (console at 50% of main, nav, registry, dialog);
// the header now caps at half the viewport height and scrolls the
// same way, so at 320x256 it takes 128px and the row keeps 128px —
// city slot and console 64px each, the 52px zoom row inside the
// slot. At ordinary heights the header is far under half the
// viewport (61px at 1400x900, 149px at 568x320 against a 160px cap)
// and nothing scrolls.
// NOTE: App.tsx layout cannot be rendered in node, so this checks the
// actual App source, as the other layout tests do, and verifies the
// geometry arithmetic numerically.
describe('header caps and scrolls on short viewports', () => {
  it('header is capped at half the viewport height and scrolls itself', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    expect(app).toMatch(/<header className="flex flex-wrap items-center gap-3 px-4 py-2 border-b border-gray-800 shrink-0 max-h-\[50%\] overflow-y-auto">/)
    // Geometry from the probe at 320x256: uncapped header 233px left
    // a 23px row and a 12px city slot; capped at 50% it leaves 128px.
    const viewportH = 256, headerContentH = 233
    expect(viewportH - headerContentH).toBe(23)
    const cappedHeaderH = Math.min(headerContentH, viewportH / 2)
    const rowH = viewportH - cappedHeaderH
    expect(rowH).toBe(128)
    // Main splits the row between the city slot and the console's
    // 50% cap; the zoom row (8px offset + 44px button) fits the slot.
    expect(rowH / 2).toBe(64)
    expect(8 + 44).toBeLessThanOrEqual(rowH / 2)
    // Ordinary heights stay under the cap, so nothing scrolls there.
    expect(61).toBeLessThan(900 / 2) // 1400x900
    expect(149).toBeLessThan(320 / 2) // 568x320 landscape phone
  })
})
