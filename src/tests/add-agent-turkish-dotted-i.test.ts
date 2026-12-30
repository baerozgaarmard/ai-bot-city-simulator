import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { paletteFor } from '../city/sprites'
import { matchesSearch } from '../App'

// Regression: case-insensitive comparison used toLowerCase(), which
// lowercases Turkish dotted capital I (İ, U+0130) to 'i' plus a
// combining dot above (U+0307), not to plain 'i' — İ is the
// uppercase of i in Turkish, so 'İREM' is the uppercase of 'irem'
// and 'İŞÇİ' of 'işçi'. The dotted spelling passed the duplicate
// check beside 'irem' and created a twin, and an 'İŞÇİ' sat in the
// role filter as a second entry beside 'işçi' hashing to a
// different sprite palette. Search already folded İ to i (NFKD
// splits it and the combining-marks strip drops the dot); the
// comparisons did not. The stored spelling is left alone — İ is
// the correct form — but every case-insensitive comparison
// (duplicate check, role reuse/merge, restore) now folds the
// i-plus-dot sequence to plain i on both sides.
describe('add agent turkish dotted i', () => {
  const mk = (e: SimEngine, name: string, role: string) =>
    e.addAgent({ name, role, personality: { sociability: 60, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })

  it('an İ-uppercase role spelling reuses the i role already in the city', () => {
    const e = new SimEngine(42)
    mk(e, 'İrem Probe', 'işçi')
    const b = mk(e, 'Hans Probe', 'İŞÇİ')
    expect(b.role).toBe('işçi')
    expect(paletteFor(b.role)).toBe(paletteFor('işçi'))
    expect([...new Set(e.agents.map(x => x.role))].filter(r => /şçi/i.test(r))).toEqual(['işçi'])
    expect(e.events.filter(x => x.agentId === b.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['Hans Probe joined Smallville as işçi.'])
  })

  it('the form duplicate check folds dotted capital I', async () => {
    // App.tsx cannot be rendered in node, so pin the submitAdd source
    // the way the other dialog tests do; the browser probe verifies
    // the behaviour end to end.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const submit = app.slice(app.indexOf('const submitAdd'), app.indexOf('const doSave'))
    expect(submit).toMatch(/replace\(\/i\\u0307\/g, 'i'\)/)
    expect(submit).toMatch(/fail\('name', 'An agent with that name already exists\.'\)/)
  })

  it('search already folds dotted capital I on either side', () => {
    expect(matchesSearch('İrem Probe Walking', 'irem')).toBe(true)
    expect(matchesSearch('irem Probe Walking', 'İrem')).toBe(true)
    expect(matchesSearch('İrem Probe Walking', 'irem chef')).toBe(false)
  })

  it('a pre-fix save merges İ roles with joins kept, and a twin pair is rejected', () => {
    const e = new SimEngine(42)
    const a = mk(e, 'İrem Probe', 'işçi')
    const b = mk(e, 'Hans Probe', 'işçi')
    const snap = JSON.parse(JSON.stringify(e.snapshot()))
    const savedB = snap.agents.find((x: any) => x.id === b.id)
    savedB.role = 'İŞÇİ'
    const joinB = snap.events.find((x: any) => x.agentId === b.id && x.category === 'SYSTEM')
    joinB.message = 'Hans Probe joined Smallville as İŞÇİ.'
    const e2 = new SimEngine(1); e2.restore(snap)
    expect(e2.agents.find(x => x.id === b.id)!.role).toBe('işçi')
    expect(e2.events.filter(x => x.agentId === b.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['Hans Probe joined Smallville as işçi.'])

    const twin = JSON.parse(JSON.stringify(e.snapshot()))
    twin.agents.find((x: any) => x.id !== a.id).name = 'irem probe'
    expect(() => new SimEngine(1).restore(twin)).toThrow(/duplicate agent name/)
  })
})
