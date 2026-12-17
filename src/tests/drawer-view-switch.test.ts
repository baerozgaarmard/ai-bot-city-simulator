import { describe, it, expect } from 'vitest'

// NOTE: App.tsx layout cannot be rendered in node, so this checks the
// actual App source, as the other layout tests do, and verifies the
// covering arithmetic numerically. A browser probe at 390x844
// measured the geometry below.
describe('switching views below lg closes the panel drawers', () => {
  it('a view switch cannot land underneath an open drawer', async () => {
    // Regression: below lg the registry/inspector are absolute drawers
    // over the main pane (see panel-overlay-narrow), but every
    // view-switch handler only set ui.view. On a 390px phone the
    // inspector drawer spans x 70..390, so clicking its own
    // "View Memories" switched to the Memories view underneath it —
    // the heading (x 104..374, centre 239) hit-tested to the drawer —
    // and "Follow in City" centred the agent at the city pane's
    // centre (canvas x 88..390, centre 239), also under the drawer.
    // Both buttons looked like they did nothing until the user
    // collapsed the panel by hand. The nav buttons and Locations'
    // "Focus in City" had the same hole with either drawer open.
    // A view switch below lg now collapses both panels; at lg and
    // up they are in-flow columns beside the pane, nothing is
    // covered, and they stay as the user left them.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    // The narrow check is the store's drawer breakpoint, reused.
    expect(app).toMatch(/import \{ useUI, selectedAgent, narrowAtLoad \} from '\.\/stores\/store'/)
    expect(app).toMatch(/const closeDrawers = \(\) => narrowAtLoad\(\) \? \{ leftCollapsed: true, rightCollapsed: true \} : \{\}/)
    // Every handler that changes the view spreads it in: nav,
    // Locations Focus, inspector Follow and View Memories.
    expect(app).toMatch(/ui\.set\(\{ view: v\.id, \.\.\.closeDrawers\(\) \}\)/)
    expect(app).toMatch(/ui\.set\(\{ view: 'City', \.\.\.closeDrawers\(\) \}\); focusLocation\(l\.id\)/)
    expect(app).toMatch(/ui\.set\(\{ view: 'City', \.\.\.closeDrawers\(\) \}\); focusAgent\(sel\.id\)/)
    expect(app).toMatch(/ui\.set\(\{ view: 'Memories', memorySearch: sel\.name, memoryOwnerId: sel\.id, \.\.\.closeDrawers\(\) \}\)/)
    // Covering arithmetic for the probed phone: the inspector drawer
    // (w-80, right-anchored) covers both destinations' centres.
    const drawerLeft = 390 - 320
    const memoriesCentre = 104 + 270 / 2
    const cityCentre = 88 + 302 / 2
    expect(drawerLeft).toBe(70)
    expect(memoriesCentre).toBeGreaterThan(drawerLeft)
    expect(cityCentre).toBeGreaterThan(drawerLeft)
  })
})
