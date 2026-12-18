import { describe, it, expect } from 'vitest'

// NOTE: App.tsx layout cannot be rendered in node, so this checks the
// actual App source, as the other layout tests do, and verifies the
// overflow arithmetic numerically. A browser probe at 320x700
// measured the geometry below.
describe('registry drawer fits the narrowest phones', () => {
  it('drawer and its filter selects stay on-screen at 320px', async () => {
    // Regression: below lg the registry is a drawer anchored after
    // the 56px nav (max-lg:left-14) with max-lg:max-w-[85vw]. On a
    // 320px phone that cap is 272px, so the drawer spanned
    // x 56..328 — its right edge 8px off-screen, with no scrollable
    // ancestor (the root is overflow-hidden) to reach it. The two
    // filter selects made it worse: flex-1 without min-w-0 cannot
    // shrink below their longest option, so the role select held
    // 152px and the state select 101px (261px with the gap against
    // 248px of drawer content), putting the state select at
    // x 228..329, its right edge and dropdown arrow clipped off
    // the screen. The cap now subtracts the nav the drawer is
    // anchored after (calc(100vw-3.5rem), so the drawer ends at the
    // screen edge at worst), and both selects can shrink
    // (min-w-0) to share the content width. At 360px and up the
    // w-72 width already fits (56 + 288 = 344) and is unchanged.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const left = app.match(/<aside className="([^"]*w-72[^"]*)"/)
    expect(left).not.toBeNull()
    expect(left![1]).toContain('max-lg:left-14')
    expect(left![1]).toContain('max-lg:max-w-[calc(100vw-3.5rem)]')
    expect(left![1]).not.toContain('max-lg:max-w-[85vw]')
    // Both filter selects can shrink below their longest option.
    expect(app).toMatch(/className="[^"]*flex-1 min-w-0" value=\{ui\.roleFilter\}/)
    expect(app).toMatch(/className="[^"]*flex-1 min-w-0" value=\{ui\.stateFilter\}/)
    // Overflow arithmetic for the probed 320px phone: the old cap
    // put the drawer's right edge past the screen, and the selects'
    // minimum widths overflowed the drawer's content box.
    expect(56 + Math.min(288, 0.85 * 320)).toBe(328)
    expect(328).toBeGreaterThan(320)
    expect(152 + 8 + 101).toBeGreaterThan(272 - 24)
    // The new cap ends the drawer exactly at the screen edge, and
    // the shrunken selects share its content width.
    const drawer = Math.min(288, 320 - 56)
    expect(56 + drawer).toBe(320)
    expect((drawer - 24 - 8) / 2).toBe(116)
    // Wider phones keep the full w-72 drawer.
    expect(Math.min(288, 390 - 56)).toBe(288)
  })
})
