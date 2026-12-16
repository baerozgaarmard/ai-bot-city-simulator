import { describe, it, expect } from 'vitest'

// NOTE: App.tsx cannot be rendered in node (no DOM test env installed),
// so this checks the actual doLoad source in that file, as
// add-agent-form.test.ts does for submitAdd. The e2e suite covers the
// load flow at runtime.
describe('load resets stale search/filters', () => {
  it('doLoad clears the registry, console and memory filters after a successful restore', async () => {
    // Regression: the search and filter fields name agents, roles and
    // states of the world on screen, and restore() replaces that world
    // wholesale — so after loading a save, a search for an added agent,
    // a role filter for a role the save never had, or a state filter
    // for a state no loaded agent was in left the registry showing 'No
    // agents match this search/filter' (and the console/memories empty)
    // for a world that loaded fine, with a blank select whose value
    // matched no option.
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const load = src.slice(src.indexOf('const doLoad'), src.indexOf('const doReset'))
    // clearedEvents is the one field not reset to empty: it comes from
    // the save, or loading resurrects the events cleared before saving
    // (see clear-events-persist.test.ts).
    expect(load).toMatch(/engine\.restore\(s\); const liveEventIds = new Set\(engine\.events\.map\(e => e\.id\)\); ui\.set\(\{ search: '', roleFilter: 'All', stateFilter: 'All', consoleSearch: '', consoleCategory: 'All', memorySearch: '', memoryOwnerId: null, selectedId: engine\.agents\.some\(a => a\.id === ui\.selectedId\) \? ui\.selectedId : engine\.agents\[0\]\.id, clearedEvents: new Set\(\(s\.clearedEventIds \?\? \[\]\)\.filter\(id => liveEventIds\.has\(id\)\)\) \}\)/)
    // The reset runs after the restore, before the sync that repaints —
    // and only on the success path: a missing save returns early and a
    // failed restore throws, so neither reaches it.
    expect(load.indexOf('engine.restore(s)')).toBeLessThan(load.indexOf("search: ''"))
    expect(load.indexOf("search: ''")).toBeLessThan(load.indexOf('ui.sync()'))
    expect(load.indexOf("if (!s) { alert('No saved world found.'); return }")).toBeLessThan(load.indexOf("search: ''"))
  })
})
