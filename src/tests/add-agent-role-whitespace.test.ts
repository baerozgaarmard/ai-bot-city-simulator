import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { paletteFor } from '../city/sprites'

// Regression: canonicalRole trimmed the ends of a free-text role and
// matched its case, but not its internal spacing, so an occupation
// typed with a double space (or a tab, as pasted text leaves) missed
// the seed-role lookup the same way 'chef' once did: adding a
// 'Bus  Driver' stored that spelling verbatim, sent him to work at
// the office instead of the bus stop, gave him a hashed fallback
// sprite instead of the Bus Driver palette, and put a second,
// identical-looking 'Bus Driver' entry in the role filter beside
// Ian's — measured in an engine probe. Internal whitespace runs now
// collapse to one space before the lookup, for unknown roles too, so
// 'Café  Owner' and 'Café Owner' are one role in the filter. A save
// written before the fix holds the double-spaced role and a join
// event naming it; restore canonicalizes the role, so the event
// check must accept (and re-derive) that message instead of dropping
// the join row as forged.
describe('add agent role internal whitespace', () => {
  const mk = (e: SimEngine, name: string, role: string) =>
    e.addAgent({ name, role, personality: { sociability: 60, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })

  it('a double-spaced known role canonicalizes like the single-spaced one', () => {
    const e = new SimEngine(42)
    for (const [name, role] of [['Dana', 'Bus  Driver'], ['Eli', 'Bus\tDriver'], ['Fay', ' bus   driver ']] as const) {
      const a = mk(e, name, role)
      expect(a.role).toBe('Bus Driver')
      expect(a.workplace).toBe('bus')
      expect(paletteFor(a.role)).toBe(paletteFor('Bus Driver'))
    }
    // One Bus Driver entry in the role filter, not one per spacing.
    expect([...new Set(e.agents.map(a => a.role))].filter(r => r.includes('Bus'))).toEqual(['Bus Driver'])
  })

  it('an unknown role keeps its spelling with spacing collapsed', () => {
    const e = new SimEngine(42)
    const a = mk(e, 'Gus', 'Café  Owner')
    expect(a.role).toBe('Café Owner')
    expect(a.workplace).toBe('office')
  })

  it('a pre-fix save loads with the role canonicalized and its join event kept', () => {
    const e = new SimEngine(42)
    const a = mk(e, 'Hana', 'Bus Driver')
    const snap = JSON.parse(JSON.stringify(e.snapshot()))
    const saved = snap.agents.find((x: any) => x.id === a.id)
    saved.role = 'Bus  Driver'; saved.workplace = 'office'
    snap.events.find((x: any) => x.agentId === a.id && x.category === 'SYSTEM').message = 'Hana joined Smallville as Bus  Driver.'
    const e2 = new SimEngine(1)
    e2.restore(snap)
    const loaded = e2.agents.find(x => x.id === a.id)!
    expect(loaded.role).toBe('Bus Driver')
    expect(loaded.workplace).toBe('bus')
    expect(e2.events.filter(x => x.agentId === a.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['Hana joined Smallville as Bus Driver.'])
  })
})
