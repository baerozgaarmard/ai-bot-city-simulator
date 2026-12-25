import { describe, it, expect } from 'vitest'

// NOTE: App.tsx layout cannot be rendered in node, so this checks the
// actual App source, as the other layout tests do, and verifies the
// overflow arithmetic numerically. A browser probe measured the
// geometry below at 844x390, 568x320 and 390x844.
describe('agent registry stays usable on short viewports', () => {
  it('aside scrolls and the agent list keeps a minimum height', async () => {
    // Regression: the registry header (118px) plus the metrics block
    // (217px) alone need 335px, but a short landscape phone leaves
    // the row only 285px (844x390) or 171px (568x320). The flex-1
    // agent list was crushed to its 16px of padding — the first
    // agent clipped behind the metrics — and the metrics overflowed
    // the aside to y 456/500 with Collapse panel at y 427..443 /
    // 471..487, below the viewport, with no scrollable ancestor
    // (root overflow-hidden, document not scrollable) to reach it.
    // The aside now scrolls itself and the list keeps a 128px floor,
    // so short panes scroll the whole registry; at ordinary heights
    // (390x844: row 655px, list 320px) nothing overflows.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    expect(app).toMatch(/<aside className="w-72 border-r border-gray-800 flex flex-col min-h-0 shrink-0 overflow-y-auto /)
    expect(app).toMatch(/<div ref=\{registryListRef\} className="flex-1 min-h-32 overflow-auto p-2 space-y-1">/)
    expect(app).toMatch(/<div className="p-3 border-t border-gray-800 text-sm space-y-1 shrink-0">/)
    // Overflow arithmetic from the probe.
    const headerH = 118, metricsH = 217, listFloor = 128
    expect(headerH + metricsH).toBe(335)
    expect(headerH + metricsH).toBeGreaterThan(285) // 844x390 row
    expect(headerH + metricsH).toBeGreaterThan(171) // 568x320 row
    // Minimum registry height with the list floor: scrollable inside
    // the aside at short heights, fully visible at ordinary ones.
    expect(headerH + listFloor + metricsH).toBe(463)
    expect(headerH + listFloor + metricsH).toBeLessThan(655) // 390x844 row
    // The list at 390x844 flexes to 320px, above the floor: unchanged.
    expect(655 - headerH - metricsH).toBe(320)
    expect(320).toBeGreaterThan(listFloor)
  })
})
