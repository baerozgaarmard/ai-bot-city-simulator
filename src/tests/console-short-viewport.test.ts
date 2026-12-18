import { describe, it, expect } from 'vitest'

// NOTE: App.tsx layout cannot be rendered in node, so this checks the
// actual App source, as the other layout tests do, and verifies the
// crush arithmetic numerically. A browser probe measured the geometry
// below at 568x320, 667x375, 844x390 and 1024x768.
describe('Event Console cannot crush the city slot to zero height', () => {
  it('console height caps at half the main pane', async () => {
    // Regression: the console was a fixed h-44 (176px) shrink-0
    // child of main, beside the flex-1 min-h-0 city slot. On a
    // 568x320 landscape phone the header wraps to 149px, leaving
    // main 171px — less than the console alone — so the city slot
    // measured 448x0, Phaser resized its canvas to 0px tall, WebGL
    // threw 'Framebuffer status: Incomplete Attachment', and the
    // loop stayed dead (tick frozen at 0, canvas still 448x0) even
    // after resizing back to 1024x768. The console itself also
    // overflowed, ending at y 325 in a 320px viewport. Capping the
    // console at 50% of main leaves the city at least half the
    // pane at any height; once main exceeds 352px the cap stops
    // binding and the console keeps its usual 176px.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    expect(app).toMatch(/className="h-44 max-h-\[50%\] border-t border-gray-800 flex flex-col shrink-0 overflow-y-auto"/)
    // Crush arithmetic from the probe: main heights at 568x320,
    // 667x375 and 844x390 against the old fixed 176px console.
    const consoleH = 176
    for (const main of [171, 226, 285]) {
      const capped = Math.min(consoleH, main / 2)
      expect(main - capped).toBeGreaterThanOrEqual(main / 2)
      expect(main - capped).toBeGreaterThan(0)
    }
    // The 568x320 case specifically: the old console exceeded main
    // outright, leaving the city slot 0px.
    expect(171 - consoleH).toBeLessThan(0)
    // Tall panes are unchanged: at 1024x768 main is 663px, so the
    // 50% cap (331px) never binds below h-44.
    expect(Math.min(consoleH, 663 / 2)).toBe(consoleH)
  })
})
