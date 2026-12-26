import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { paletteFor } from '../city/sprites'

// Regression: name/role normalization folded case and collapsed
// spacing, but not Unicode composition — 'José' typed with a composed
// é (U+00E9) and 'Jose' + combining acute (U+0301, what pasted text
// from some sources carries) render identically yet compared unequal,
// so the decomposed spelling passed the Add Agent duplicate check
// beside its composed twin, and a decomposed 'Café Owner' sat in the
// role filter as a second, identical-looking entry hashing to a
// different sprite palette, measured in an engine probe. Names and
// roles now store NFKC, the duplicate check compares NFKC on both
// sides, and restore NFKC-normalizes a pre-fix save's name, role and
// event messages so its genuine join survives instead of dropping
// as forged, while a composed/decomposed twin pair in one save is
// rejected as the duplicate it is.
describe('add agent unicode normalization', () => {
  const mk = (e: SimEngine, name: string, role: string) =>
    e.addAgent({ name, role, personality: { sociability: 60, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })

  it('composed and decomposed spellings store one name and role form', () => {
    const e = new SimEngine(42)
    const a = mk(e, 'José Probe', 'Café Owner')
    const b = mk(e, 'Jose\u0301 Second', 'Cafe\u0301 Owner')
    expect(b.name).toBe('José Second')
    expect(b.role).toBe('Café Owner')
    expect([...new Set(e.agents.map(x => x.role))].filter(r => r.includes('Caf'))).toEqual(['Café Owner'])
    expect(paletteFor(b.role)).toBe(paletteFor(a.role))
    expect(e.events.filter(x => x.agentId === b.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['José Second joined Smallville as Café Owner.'])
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

  it('a pre-fix save loads composed with its join kept, and a twin pair is rejected', () => {
    const e = new SimEngine(42)
    const a = mk(e, 'José Probe', 'Café Owner')
    const snap = JSON.parse(JSON.stringify(e.snapshot()))
    const saved = snap.agents.find((x: any) => x.id === a.id)
    saved.name = saved.name.normalize('NFD'); saved.role = saved.role.normalize('NFD')
    const join = snap.events.find((x: any) => x.agentId === a.id && x.category === 'SYSTEM')
    join.message = join.message.normalize('NFD')
    const e2 = new SimEngine(1); e2.restore(snap)
    const restored = e2.agents.find(x => x.id === a.id)!
    expect(restored.name).toBe('José Probe')
    expect(restored.role).toBe('Café Owner')
    expect(e2.events.filter(x => x.agentId === a.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['José Probe joined Smallville as Café Owner.'])

    const twin = JSON.parse(JSON.stringify(e.snapshot()))
    const other = twin.agents.find((x: any) => x.id !== a.id)
    other.name = 'José Probe'.normalize('NFD')
    expect(() => new SimEngine(1).restore(twin)).toThrow(/duplicate agent name/)
  })
})
