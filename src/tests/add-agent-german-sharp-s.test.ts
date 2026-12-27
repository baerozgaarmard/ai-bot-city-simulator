import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { paletteFor } from '../city/sprites'
import { matchesSearch } from '../App'

// Regression: case-insensitive comparison used toLowerCase(), which
// keeps German sharp s (ß) distinct from 'ss' even though Unicode
// full case folding maps ß to ss — and SS is how ß is usually
// uppercased, so 'STRASSE' is the uppercase of 'Straße'. The
// uppercase spelling passed the duplicate check beside 'Straße
// Probe' and created a twin, and a 'STRASSENKEHRER' sat in the role
// filter as a second entry beside 'Straßenkehrer' hashing to a
// different sprite palette. Search already folded ß to ss; the
// comparisons did not. The stored spelling is left alone — ß is the
// correct form — but every case-insensitive comparison (duplicate
// check, role reuse/merge, restore) now folds ß to ss on both sides,
// which also covers capital ẞ (it lowercases to ß).
describe('add agent german sharp s', () => {
  const mk = (e: SimEngine, name: string, role: string) =>
    e.addAgent({ name, role, personality: { sociability: 60, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })

  it('an SS-uppercase role spelling reuses the ß role already in the city', () => {
    const e = new SimEngine(42)
    mk(e, 'Greta Probe', 'Straßenkehrer')
    const b = mk(e, 'Hans Probe', 'STRASSENKEHRER')
    expect(b.role).toBe('Straßenkehrer')
    expect(paletteFor(b.role)).toBe(paletteFor('Straßenkehrer'))
    expect([...new Set(e.agents.map(x => x.role))].filter(r => /stra/i.test(r))).toEqual(['Straßenkehrer'])
    expect(e.events.filter(x => x.agentId === b.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['Hans Probe joined Smallville as Straßenkehrer.'])
  })

  it('the form duplicate check folds sharp s', async () => {
    // App.tsx cannot be rendered in node, so pin the submitAdd source
    // the way the other dialog tests do; the browser probe verifies
    // the behaviour end to end.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const submit = app.slice(app.indexOf('const submitAdd'), app.indexOf('const doSave'))
    expect(submit).toMatch(/replace\(\/ß\/g, 'ss'\)/)
    expect(submit).toMatch(/fail\('name', 'An agent with that name already exists\.'\)/)
  })

  it('search already folds sharp s on either side', () => {
    expect(matchesSearch('Greta Straße Walking', 'strasse')).toBe(true)
    expect(matchesSearch('Greta Strasse Walking', 'straße')).toBe(true)
    expect(matchesSearch('Greta Straße Walking', 'strasse chef')).toBe(false)
  })

  it('a pre-fix save merges SS roles with joins kept, and a twin pair is rejected', () => {
    const e = new SimEngine(42)
    const a = mk(e, 'Greta Straße', 'Straßenkehrer')
    const b = mk(e, 'Hans Probe', 'Straßenkehrer')
    const snap = JSON.parse(JSON.stringify(e.snapshot()))
    const savedB = snap.agents.find((x: any) => x.id === b.id)
    savedB.role = 'STRASSENKEHRER'
    const joinB = snap.events.find((x: any) => x.agentId === b.id && x.category === 'SYSTEM')
    joinB.message = 'Hans Probe joined Smallville as STRASSENKEHRER.'
    const e2 = new SimEngine(1); e2.restore(snap)
    expect(e2.agents.find(x => x.id === b.id)!.role).toBe('Straßenkehrer')
    expect(e2.events.filter(x => x.agentId === b.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['Hans Probe joined Smallville as Straßenkehrer.'])

    const twin = JSON.parse(JSON.stringify(e.snapshot()))
    twin.agents.find((x: any) => x.id !== a.id).name = 'GRETA STRASSE'
    expect(() => new SimEngine(1).restore(twin)).toThrow(/duplicate agent name/)
  })
})
