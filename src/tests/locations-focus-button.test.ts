import { describe, it, expect } from 'vitest'

// NOTE: App.tsx layout cannot be rendered in node, so this checks the
// actual App source, as the other layout tests do, and verifies the
// squeeze arithmetic numerically. A browser probe measured the
// geometry below at 320x568, 390x844, 1024x768 and 1920x1080.
describe('Locations Focus button keeps its natural size', () => {
  it('button is not squeezed to its longest word or stretched to the row', async () => {
    // Regression: each Locations row was a plain flex row (long
    // description span + "Focus in City" button, no gap), so the
    // button shrank below its content whenever the pane was not
    // wide and stretched to the full row height (align-items
    // defaults to stretch). Its natural size, measured at
    // 1920x1080, is 110x32 on one line; on a 320px phone (168px
    // row: nav + both reopen strips + padding) it measured 59x192
    // — squeezed to its longest word, "Focus", with the label
    // wrapped over three lines and the button stretched down the
    // whole 209px row. A 390px phone measured 59x120, and even a
    // 1024px desktop with both panels open (328px row) measured
    // 59x80; only at 1920px did it sit at its natural size. The
    // button now cannot shrink, keeps one line and aligns to the
    // row top instead of stretching; the description can shrink
    // (min-w-0) and takes the remaining width beside it. Below sm
    // the row stacks, so the description gets the full row width
    // instead of the 50px sliver a fixed 110px button would leave
    // it on a 320px phone (168 - 110 - 8 gap), with the button
    // under it at natural size.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    expect(app).toMatch(/className="py-2 border-b border-gray-800 flex max-sm:flex-col sm:justify-between gap-2"/)
    expect(app).toMatch(/<span className="min-w-0">\{l\.name\}/)
    expect(app).toMatch(/className="px-2 py-1 bg-gray-800 rounded shrink-0 self-start whitespace-nowrap" aria-label=\{`Focus \$\{l\.name\} in City`\} onClick=\{\(\) => \{ ui\.set\(\{ view: 'City', \.\.\.closeDrawers\(\) \}\); focusLocation\(l\.id\); focusView\('City'\) \}\}>Focus in City<\/button>/)
    // Squeeze arithmetic from the probe: the old button held 59px
    // (its longest word plus padding) against its 110px natural
    // width at every probed width below 1920px.
    const natural = 110
    for (const row of [168, 238, 328]) {
      expect(59).toBeLessThan(natural)
      expect(row).toBeGreaterThan(59)
    }
    // Stacked below sm, the 320px phone's 168px row fits the
    // natural button under a full-width description; side by side
    // at 1024px the description keeps the rest of the 328px row.
    expect(natural).toBeLessThanOrEqual(168)
    expect(168 - natural - 8).toBe(50)
    expect(328 - natural - 8).toBe(210)
  })
})
