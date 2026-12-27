import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { paletteFor } from '../city/sprites'
import { matchesSearch } from '../App'

// Regression: case-insensitive comparison used toLowerCase(), which
// keeps Greek final sigma (ς, U+03C2) distinct from medial sigma
// (σ, U+03C3) even though both are case variants of Σ — Unicode case
// folding maps ς to σ. A Greek keyboard's sigma key types σ, so a
// name typed or pasted with a σ-final spelling ('Νίκοσ') passed the
// duplicate check beside the correctly spelled 'Νίκος' and created a
// twin, a 'Φούρναρησ' sat in the role filter as a second entry beside
// 'Φούρναρης' hashing to a different sprite palette, and searching
// 'νικοσ' (what the sigma key produces) matched neither row. The
// stored spelling is left alone — ς is the correct form — but every
// case-insensitive comparison (duplicate check, role reuse/merge,
// restore, search fold) now folds ς to σ on both sides.
describe('add agent greek final sigma', () => {
  const mk = (e: SimEngine, name: string, role: string) =>
    e.addAgent({ name, role, personality: { sociability: 60, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })

  it('a σ-final role spelling reuses the ς-final role already in the city', () => {
    const e = new SimEngine(42)
    mk(e, 'Νίκος', 'Φούρναρης')
    const b = mk(e, 'Μαρία', 'Φούρναρησ')
    expect(b.role).toBe('Φούρναρης')
    expect(paletteFor(b.role)).toBe(paletteFor('Φούρναρης'))
    expect([...new Set(e.agents.map(x => x.role))].filter(r => r.startsWith('Φούρναρη'))).toEqual(['Φούρναρης'])
    expect(e.events.filter(x => x.agentId === b.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['Μαρία joined Smallville as Φούρναρης.'])
  })

  it('the form duplicate check folds final sigma', async () => {
    // App.tsx cannot be rendered in node, so pin the submitAdd source
    // the way the other dialog tests do; the browser probe verifies
    // the behaviour end to end.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const submit = app.slice(app.indexOf('const submitAdd'), app.indexOf('const doSave'))
    expect(submit).toMatch(/replace\(\/ς\/g, 'σ'\)/)
    expect(submit).toMatch(/fail\('name', 'An agent with that name already exists\.'\)/)
  })

  it('search folds final sigma on either side', () => {
    expect(matchesSearch('Νίκος Φούρναρης Walking', 'νικοσ')).toBe(true)
    expect(matchesSearch('Νίκοσ Φούρναρησ Walking', 'νίκος φούρναρης')).toBe(true)
    expect(matchesSearch('Νίκος Φούρναρης Walking', 'νικοσ chef')).toBe(false)
  })

  it('a pre-fix save merges σ-final roles with joins kept, and a twin pair is rejected', () => {
    const e = new SimEngine(42)
    const a = mk(e, 'Νίκος', 'Φούρναρης')
    const b = mk(e, 'Μαρία', 'Φούρναρης')
    const snap = JSON.parse(JSON.stringify(e.snapshot()))
    const savedB = snap.agents.find((x: any) => x.id === b.id)
    savedB.role = 'Φούρναρησ'
    const joinB = snap.events.find((x: any) => x.agentId === b.id && x.category === 'SYSTEM')
    joinB.message = 'Μαρία joined Smallville as Φούρναρησ.'
    const e2 = new SimEngine(1); e2.restore(snap)
    expect(e2.agents.find(x => x.id === b.id)!.role).toBe('Φούρναρης')
    expect(e2.events.filter(x => x.agentId === b.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['Μαρία joined Smallville as Φούρναρης.'])

    const twin = JSON.parse(JSON.stringify(e.snapshot()))
    twin.agents.find((x: any) => x.id !== a.id).name = 'Νίκοσ'
    expect(() => new SimEngine(1).restore(twin)).toThrow(/duplicate agent name/)
  })
})
