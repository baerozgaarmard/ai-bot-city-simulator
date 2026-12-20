import { describe, it, expect } from 'vitest'

// NOTE: App.tsx layout cannot be rendered in node, so this checks the
// actual App source, as the other layout tests do, and verifies the
// covering arithmetic numerically. A browser probe at 390x844
// measured the geometry below.
describe('opening one panel drawer below lg closes the other', () => {
  it('the two drawers cannot bury each other on a phone', async () => {
    // Regression: below lg both panels are absolute drawers at the
    // same z-40 (see panel-overlay-narrow), but each reopen strip
    // only uncollapsed its own panel. On a 390px phone the registry
    // drawer spans x 56..344 and the inspector x 70..390, so opening
    // the inspector with the registry already open buried the
    // registry under it: only a 14px sliver showed, and its search
    // box (centre x 200) and Collapse panel button (centre x 109)
    // both hit-tested to the inspector, measured in a browser
    // probe. Add Agent's submitAdd opened the inspector the same
    // way over an open registry. Opening one drawer below lg now
    // closes the other; at lg and up the panels are in-flow columns
    // side by side and both stay as the user left them.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    // The open helpers reuse the store's drawer breakpoint, like
    // closeDrawers does for view switches.
    expect(app).toMatch(/const openLeft = \(\) => \(\{ leftCollapsed: false, \.\.\.\(narrowAtLoad\(\) \? \{ rightCollapsed: true \} : \{\}\) \}\)/)
    expect(app).toMatch(/const openRight = \(\) => \(\{ rightCollapsed: false, \.\.\.\(narrowAtLoad\(\) \? \{ leftCollapsed: true \} : \{\}\) \}\)/)
    // Every handler that opens a panel goes through them: the two
    // reopen strips and Add Agent's submitAdd.
    expect(app).toMatch(/aria-label="Show agent registry panel" ref=\{leftToggleRef\} onClick=\{\(\) => toggleFocus\(leftToggleRef, openLeft\(\)\)\}/)
    expect(app).toMatch(/aria-label="Show agent inspector panel" ref=\{rightToggleRef\} onClick=\{\(\) => toggleFocus\(rightToggleRef, openRight\(\)\)\}/)
    expect(app).toMatch(/ui\.set\(\{ search: '', roleFilter: 'All', stateFilter: 'All', \.\.\.openRight\(\) \}\)/)
    // The reopen strips render above the drawers below lg, or the
    // open inspector drawer (x 70..390) covers the registry strip's
    // centre (x 72) and the switch back is a 14px sliver tap.
    expect(app.match(/\[writing-mode:vertical-rl\] max-lg:relative max-lg:z-50/g)).toHaveLength(2)
    // Covering arithmetic for the probed phone: the inspector drawer
    // (w-80, right-anchored) covers the registry drawer's controls,
    // leaving only the sliver between the nav and its left edge.
    const registryLeft = 56, registryRight = 56 + 288
    const inspectorLeft = 390 - 320
    expect(inspectorLeft - registryLeft).toBe(14) // visible sliver
    expect(200).toBeGreaterThan(inspectorLeft) // search centre buried
    expect(200).toBeLessThan(registryRight)
    expect(109).toBeGreaterThan(inspectorLeft) // Collapse centre buried
  })
})
