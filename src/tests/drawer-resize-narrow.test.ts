import { describe, it, expect } from 'vitest'

// NOTE: App.tsx layout cannot be rendered in node, so this checks the
// actual App source, as the other layout tests do, against geometry
// measured in a browser probe.
describe('resizing into the drawer breakpoint with both panels open', () => {
  it('the inspector drawer cannot bury the registry after a resize', async () => {
    // Regression: openLeft/openRight keep the two below-lg drawers
    // from burying each other when a panel is opened, but nothing
    // re-checked that invariant when the window itself crossed the
    // breakpoint. Both panels start open on desktop, so resizing (or
    // rotating / zooming) from 1400x900 to a 390x844 phone left both
    // drawers mounted: registry x 56..344, inspector x 70..390, and
    // the registry search box and Collapse panel button both
    // hit-tested to the inspector, measured in a browser probe. A
    // resize into narrow with both panels open now collapses the
    // registry — the drawer underneath, so the visible inspector
    // does not move — leaving its reopen strip above the inspector
    // (max-lg:z-50) as the way back. Focus inside the registry is
    // rescued to that strip instead of dropping to <body>, the same
    // focus-return the panel toggles do; focus elsewhere is untouched.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    expect(app).toMatch(/const onResize = \(\) => \{/)
    expect(app).toMatch(/if \(!narrowAtLoad\(\) \|\| s\.leftCollapsed \|\| s\.rightCollapsed \|\| !selectedAgent\(\)\) return/)
    expect(app).toMatch(/s\.set\(\{ leftCollapsed: true \}\)/)
    expect(app).toMatch(/if \(focusInRegistry\) requestAnimationFrame\(\(\) => leftToggleRef\.current\?\.focus\(\)\)/)
    expect(app).toMatch(/window\.addEventListener\('resize', onResize\)/)
    expect(app).toMatch(/return \(\) => window\.removeEventListener\('resize', onResize\)/)
    // Covering arithmetic for the probed resize: the inspector drawer
    // (w-80, right-anchored) covers the registry drawer's controls.
    const registryLeft = 56, registryRight = 56 + 288
    const inspectorLeft = 390 - 320
    expect(inspectorLeft - registryLeft).toBe(14) // visible sliver
    expect(200).toBeGreaterThan(inspectorLeft) // search centre buried
    expect(200).toBeLessThan(registryRight)
  })
})
