import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

// Regression: the role filter used the string 'All' both as its
// no-filter sentinel and as an option value, but roles are free
// text from Add Agent — an agent whose occupation is literally
// "All" put a second, identical "All" option in the select, and
// picking it set roleFilter to 'All', which the filter reads as
// no filter, so the registry kept showing all 25 agents instead
// of the one All-role agent (measured in a browser probe at
// 1400x900). That role could never be filtered to. The no-filter
// option now carries the empty string, which no agent's role can
// be (submitAdd requires a non-empty role and restore rejects
// blank ones), so 'All' the role filters like any other.
//
// NOTE: App.tsx cannot be rendered in node (no DOM test env
// installed), so the view checks read its actual source, as
// state-filter-options.test.ts does; the engine check pins the
// premise that an "All" occupation is stored verbatim.
describe('role filter with an agent whose role is "All"', () => {
  it('addAgent stores the occupation "All" verbatim', () => {
    const e = new SimEngine(42)
    const a = e.addAgent({ name: 'Zed', role: 'All', personality: { sociability: 60, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })
    expect(a.role).toBe('All')
    expect(e.agents.filter(x => x.role === 'All')).toHaveLength(1)
    expect(e.agents.length).toBeGreaterThan(1)
  })

  it('the no-filter sentinel is the empty string, not a possible role', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const store = fs.readFileSync(path.join(process.cwd(), 'src', 'stores', 'store.ts'), 'utf8')
    // Initial state and both filter resets use the empty sentinel.
    expect(store).toContain("roleFilter: ''")
    expect(app).not.toContain("roleFilter: 'All'")
    expect(app.match(/roleFilter: ''/g)).toHaveLength(2)
    // The filter treats only the empty sentinel as no filter, so a
    // roleFilter of 'All' matches just the All-role agents.
    expect(app).toContain('(!ui.roleFilter || a.role === ui.roleFilter)')
    expect(app).not.toContain("ui.roleFilter === 'All'")
    // The "All" option carries the empty value; role options keep
    // their role as the value, 'All' included.
    const roleSelect = app.slice(app.indexOf('value={ui.roleFilter}'), app.indexOf('</select>', app.indexOf('value={ui.roleFilter}')))
    expect(roleSelect).toContain('<option value="">All</option>')
    expect(roleSelect).toContain('agents.map(a => a.role)')
  })
})
