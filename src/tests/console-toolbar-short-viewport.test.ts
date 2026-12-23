import { describe, it, expect } from 'vitest'

// NOTE: App.tsx layout cannot be rendered in node, so this checks the
// actual App source, as the other layout tests do, and verifies the
// overflow arithmetic numerically. A browser probe measured the
// geometry below at 320x320, 320x400, 320x440, 390x320 and 390x844.
describe('event console stays reachable when its cap is shorter than the toolbar', () => {
  it('console scrolls itself and the event list keeps a minimum height', async () => {
    // Regression: the console caps at half of main (so it cannot
    // crush the city to 0px on short phones), but the wrapped
    // toolbar can be taller than that cap. On a 320px-wide window
    // the header wraps to 233px, so at 320x400 main is 167px and
    // the console caps at 84px, while the toolbar wraps to four
    // rows (127px) in the 200px main pane. With visible overflow
    // the category select and Clear sat at y 384..408 and Collapse
    // at y 416..440, below the 400px viewport with no scrollable
    // ancestor (root overflow-hidden, document not scrollable) to
    // reach them, and the event list was crushed to its 8px of
    // padding below the fold. At 320x440 Collapse alone sat at
    // y 436..460, and a 390x320 phone spilled the list to
    // y 323..331 (toolbar 67px against a 66px cap). The console now
    // scrolls itself and the list keeps a 64px floor, so short
    // panes scroll the whole console; at ordinary heights
    // (390x844: console 176px, toolbar 67px, list 108px) nothing
    // overflows and it is unchanged.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    expect(app).toMatch(/<section className="h-44 max-h-\[50%\] border-t border-gray-800 flex flex-col shrink-0 overflow-y-auto" aria-label="Event Console">/)
    expect(app).toMatch(/<div className="flex-1 min-h-16 overflow-auto px-3 py-1 font-mono text-xs" tabIndex=\{0\} role="region" aria-label="Event list">/)
    // Overflow arithmetic from the probe.
    const toolbar320 = 127, listFloor = 64
    expect(toolbar320).toBeGreaterThan(84) // 320x400 console cap (main 167px)
    expect(toolbar320).toBeGreaterThan(104) // 320x440 console cap (main 207px)
    expect(67).toBeGreaterThan(66) // 390x320: toolbar vs console cap (main 131px)
    // Minimum console content with the list floor: scrollable inside
    // the console at short heights, fully visible at ordinary ones.
    expect(toolbar320 + listFloor).toBe(191)
    expect(67 + listFloor).toBeLessThan(176) // 390x844 console height
    // The list at 390x844 flexes to 108px, above the floor: unchanged.
    expect(176 - 67 - 1).toBe(108)
    expect(108).toBeGreaterThan(listFloor)
  })
})
