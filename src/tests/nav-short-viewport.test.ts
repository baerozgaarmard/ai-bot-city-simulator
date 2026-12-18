import { describe, it, expect } from 'vitest'

// NOTE: App.tsx layout cannot be rendered in node, so this checks the
// actual App source, as the other layout tests do, and verifies the
// overflow arithmetic numerically. A browser probe measured the
// geometry below at 568x320.
describe('nav views stay reachable on short viewports', () => {
  it('nav scrolls internally instead of overflowing the viewport', async () => {
    // Regression: the nav was a plain flex column with visible
    // overflow. Its six buttons (36px each, 4px gaps, 8px top
    // padding) need 244px, but on a 568x320 landscape phone the
    // wrapped header (149px) leaves the row only 171px, so Event
    // Log sat at y 317..353 and Settings at y 357..393 — below the
    // 320px viewport, with no scrollable ancestor (root
    // overflow-hidden, document scrollHeight 320) to reach them.
    // overflow-y-auto makes the nav itself the scroller; at
    // ordinary heights (390x844: row 655px) nothing overflows.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    expect(app).toMatch(/<nav className="w-14 border-r border-gray-800 flex flex-col items-center py-2 gap-1 shrink-0 overflow-y-auto"/)
    // Overflow arithmetic from the probe: button bottoms relative
    // to the nav top, against the 171px row at 568x320.
    const buttonH = 36, gap = 4, padTop = 8, rowH = 171, headerH = 149
    const bottom = (i: number) => padTop + i * (buttonH + gap) + buttonH
    expect(bottom(5)).toBe(244) // Settings bottom, nav-relative
    expect(headerH + bottom(4)).toBe(353) // Event Log bottom, absolute
    expect(headerH + bottom(5)).toBe(393) // Settings bottom, absolute
    expect(bottom(5)).toBeGreaterThan(rowH)
    // Tall panes are unchanged: no overflow to scroll.
    expect(bottom(5)).toBeLessThan(655)
  })
})
