import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

// Regression: the Add Agent form trimmed a name's ends and the
// duplicate check matched its case, but neither collapsed its
// internal spacing — the same hole canonicalRole had for roles. So
// adding 'Mary Jane' and then 'Mary  Jane' (double space, or a tab
// from pasted text) passed the "already exists" check and created a
// second agent whose registry row, city label and join event read
// identically to the first, measured in a browser probe at 1400x900:
// both adds accepted, two 'Mary Jane' rows, no alert. Names now
// collapse internal whitespace runs at creation, like roles, and the
// duplicate check compares the collapsed spelling on both sides, so
// the twin is rejected whichever spacing is typed — and a
// double-spaced agent loaded from a pre-fix save blocks its
// single-spaced twin too. (restore() now collapses the saved name
// itself; see restore-name-whitespace.test.ts.)
describe('add agent name internal whitespace', () => {
  const mk = (e: SimEngine, name: string) =>
    e.addAgent({ name, role: 'Chef', personality: { sociability: 60, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })

  it('a double-spaced or tabbed name is stored single-spaced', () => {
    const e = new SimEngine(42)
    expect(mk(e, 'Mary  Jane').name).toBe('Mary Jane')
    expect(mk(e, 'John\tDoe').name).toBe('John Doe')
    expect(mk(e, '  Fay   Wray ').name).toBe('Fay Wray')
    // The join event names the stored spelling, not the typed one.
    expect(e.events.filter(x => x.category === 'SYSTEM').map(x => x.message)).toContain('Mary Jane joined Smallville as Chef.')
  })

  it('the duplicate check compares whitespace-collapsed names', async () => {
    // App.tsx cannot be rendered in node, so pin the submitAdd source
    // the way the other dialog tests do; the browser probe verifies
    // the behaviour end to end.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const submit = app.slice(app.indexOf('const submitAdd'), app.indexOf('const doSave'))
    expect(submit).toMatch(/replace\(\/\\s\+\/g, ' '\)/)
    expect(submit).toMatch(/fail\('name', 'An agent with that name already exists\.'\)/)
  })
})
