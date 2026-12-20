import { describe, it, expect } from 'vitest'

// NOTE: App.tsx cannot be rendered in node, so this checks the actual
// App source, as the other dialog tests do, against behaviour measured
// in a browser probe.
describe('filter and search controls have accessible names', () => {
  it('no combobox is announced unnamed and searches do not rest on placeholders', async () => {
    // Regression: the role filter, state filter and event-category
    // selects had no label at all, and the event/memory searches
    // rested on their placeholders, while the agent search beside
    // them carries an aria-label. Measured in a browser probe, the
    // accessibility tree read three bare "combobox" entries with
    // empty names (all showing "All"), so a screen-reader user
    // tabbing through the registry and console could not tell which
    // dropdown filtered by role, which by state, and which by event
    // category. Each control now carries an aria-label naming what
    // it filters or searches, like the agent search already did.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    expect(app).toMatch(/value=\{ui\.roleFilter\} aria-label="Filter agents by role"/)
    expect(app).toMatch(/value=\{ui\.stateFilter\} aria-label="Filter agents by state"/)
    expect(app).toMatch(/value=\{ui\.consoleCategory\} aria-label="Filter events by category"/)
    expect(app).toMatch(/placeholder="Search events…" value=\{ui\.consoleSearch\} onChange=\{e => ui\.set\(\{ consoleSearch: e\.target\.value \}\)\} aria-label="Search events"/)
    expect(app).toMatch(/placeholder="Search memories…" value=\{ui\.memorySearch\} onChange=\{e => ui\.set\(\{ memorySearch: e\.target\.value, memoryOwnerId: null \}\)\} aria-label="Search memories"/)
  })
})
