import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { paletteFor } from '../city/sprites'
import { matchesSearch } from '../App'

// Regression: name/role normalization used NFC, which folds composed
// vs decomposed accents but not compatibility forms — the spellings
// pasted text carries from PDFs and CJK keyboards. A role typed
// 'Ｃｈｅｆ' (fullwidth) or 'Oﬃce Worker' (ffi ligature, U+FB03)
// stored verbatim, so it missed the seed-role lookup (the fullwidth
// Chef worked at the office instead of the restaurant), sat in the
// role filter as a second entry beside the plain spelling, and
// hashed to a different sprite palette; a fullwidth 'Ａｌｉｃｅ'
// likewise passed the duplicate check beside Alice, and searching
// 'chef'/'office'/'alice' on a plain keyboard matched none of them.
// Names and roles now store NFKC (which also composes accents, so
// the NFC behaviour is kept), the duplicate check compares NFKC,
// restore NFKC-normalizes a pre-fix save's name, role and event
// messages so its genuine join survives, and the search fold uses
// NFKD so either spelling finds the row.
describe('add agent compatibility forms', () => {
  const mk = (e: SimEngine, name: string, role: string) =>
    e.addAgent({ name, role, personality: { sociability: 60, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })

  it('fullwidth and ligature spellings store the plain name and role', () => {
    const e = new SimEngine(42)
    const a = mk(e, 'Ｆｉｎｎ Probe', 'Ｃｈｅｆ')
    expect(a.name).toBe('Finn Probe')
    expect(a.role).toBe('Chef')
    expect(a.workplace).toBe('restaurant')
    expect(paletteFor(a.role)).toBe(paletteFor('Chef'))
    const b = mk(e, 'Gwen Probe', 'Oﬃce Worker')
    expect(b.role).toBe('Office Worker')
    expect([...new Set(e.agents.map(x => x.role))].filter(r => r.includes('ffice'))).toEqual(['Office Worker'])
    expect(e.events.filter(x => x.agentId === a.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['Finn Probe joined Smallville as Chef.'])
  })

  it('the duplicate check compares NFKC-normalized names', async () => {
    // App.tsx cannot be rendered in node, so pin the submitAdd source
    // the way the other dialog tests do.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const submit = app.slice(app.indexOf('const submitAdd'), app.indexOf('const doSave'))
    expect(submit).toMatch(/normalize\('NFKC'\)/)
    expect(submit).toMatch(/fail\('name', 'An agent with that name already exists\.'\)/)
  })

  it('plain and compatibility spellings find each other in search', () => {
    expect(matchesSearch('Ｆｉｎｎ Probe Ｃｈｅｆ Walking', 'finn chef')).toBe(true)
    expect(matchesSearch('Gwen Probe Oﬃce Worker Walking', 'office')).toBe(true)
    expect(matchesSearch('Finn Probe Chef Walking', 'ｆｉｎｎ ｃｈｅｆ')).toBe(true)
    expect(matchesSearch('Ｆｉｎｎ Probe Ｃｈｅｆ Walking', 'finn teacher')).toBe(false)
    // The accent fold and its non-Latin guard survive the wider fold.
    expect(matchesSearch('José Probe Café Owner Walking', 'jose cafe')).toBe(true)
    expect(matchesSearch('कारण Chef Walking', 'किरण')).toBe(false)
  })

  it('a pre-fix save loads plain with its join kept, and a twin pair is rejected', () => {
    const e = new SimEngine(42)
    const a = mk(e, 'Finn Probe', 'Chef')
    const snap = JSON.parse(JSON.stringify(e.snapshot()))
    const saved = snap.agents.find((x: any) => x.id === a.id)
    saved.name = 'Ｆｉｎｎ Probe'; saved.role = 'Ｃｈｅｆ'; saved.workplace = 'office'
    const join = snap.events.find((x: any) => x.agentId === a.id && x.category === 'SYSTEM')
    join.message = 'Ｆｉｎｎ Probe joined Smallville as Ｃｈｅｆ.'
    const e2 = new SimEngine(1); e2.restore(snap)
    const restored = e2.agents.find(x => x.id === a.id)!
    expect(restored.name).toBe('Finn Probe')
    expect(restored.role).toBe('Chef')
    expect(restored.workplace).toBe('restaurant')
    expect(e2.events.filter(x => x.agentId === a.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['Finn Probe joined Smallville as Chef.'])

    const twin = JSON.parse(JSON.stringify(e.snapshot()))
    const other = twin.agents.find((x: any) => x.id !== a.id)
    other.name = 'Ｆｉｎｎ Probe'
    expect(() => new SimEngine(1).restore(twin)).toThrow(/duplicate agent name/)
  })
})
