import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

// Regression: loading a save that does not contain the selected agent
// left selectedId naming nobody. The everyday route there is Add
// Agent (submitAdd selects the new agent and opens the inspector on
// it) followed by Load of a save made before the add: restore()
// replaces engine.agents wholesale, selectedAgent() then returns
// null, and the inspector aside — rendered only when a selection
// exists — vanished from the layout, with no registry row
// highlighted, no selection ring or path in the city, and not even
// the collapsed-panel reopen button (it too requires a selection).
// The load reported success while silently closing the inspector;
// only clicking a registry row brought it back. Every other stale
// reference a load creates is already repaired — search/filters and
// the memory owner reset, cleared events come from the save, a
// followed agent who left the world drops the follow — so the
// selection must be repaired the same way: keep it when the loaded
// world still holds that agent, otherwise select the loaded world's
// first agent, the one a fresh session opens on.
//
// NOTE: App.tsx cannot be rendered in node (no DOM test env
// installed), so the wiring checks read its actual source, as
// load-resets-filters.test.ts does; the engine check pins the
// add-then-load-older-save shape that strands the selection.
describe('load repairs a stale selection', () => {
  it('add-then-load-older-save strands the selected id', () => {
    const e = new SimEngine(42)
    const baseline = JSON.parse(JSON.stringify(e.snapshot()))
    const added = e.addAgent({ name: 'Probe', role: 'Chef', personality: { sociability: 60, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })
    // submitAdd selects the created agent; the baseline save predates it.
    const selectedId = added.id
    e.restore(baseline)
    expect(e.agents.some(a => a.id === selectedId)).toBe(false)
    expect(e.agents.length).toBeGreaterThan(0)
  })

  it('doLoad keeps a live selection and otherwise selects the first loaded agent', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const load = src.slice(src.indexOf('const doLoad'), src.indexOf('const doReset'))
    // The repair runs after the restore (it must read the loaded
    // world) and before the sync that repaints, on the success path
    // only — a missing or corrupt save returns/throws before it.
    expect(load).toContain('selectedId: engine.agents.some(a => a.id === ui.selectedId) ? ui.selectedId : engine.agents[0].id')
    expect(load.indexOf('engine.restore(s)')).toBeLessThan(load.indexOf('selectedId:'))
    expect(load.indexOf('selectedId:')).toBeLessThan(load.indexOf('ui.sync()'))
    // The panel really is selection-gated, open and collapsed alike:
    // a stale id is what made the whole inspector disappear.
    expect(src).toContain('{!ui.rightCollapsed && sel && (')
    expect(src).toContain('{ui.rightCollapsed && sel &&')
  })
})
