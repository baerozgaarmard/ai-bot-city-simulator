import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { paletteFor } from '../city/sprites'
import { matchesSearch } from '../App'

// Regression: name/role normalization folded the curly apostrophe
// (U+2018/U+2019) word processors and phone autocorrect substitute,
// but not the curly double quotes (U+201C/U+201D) the same autocorrect
// substitutes around a nickname. NFKC leaves both, so a pasted
// 'James \u201cJim\u201d Probe' passed the duplicate check beside
// 'James "Jim" Probe' and created a near-identical twin, a
// 'Night \u201cOwl\u201d Guard' sat in the role filter as a second entry beside
// 'Night "Owl" Guard' hashing to a different sprite palette, and
// searching '"jim"' on a plain keyboard matched neither row. Both
// quotes now fold to the straight double quote at creation, in the
// duplicate check, in restore and in the search fold, the way the
// curly apostrophe folds to the straight one.
describe('add agent curly double quotes', () => {
  const mk = (e: SimEngine, name: string, role: string) =>
    e.addAgent({ name, role, personality: { sociability: 60, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })

  it('curly double quotes store the plain name and role', () => {
    const e = new SimEngine(42)
    mk(e, 'James "Jim" Probe', 'Night "Owl" Guard')
    const b = mk(e, 'Beth \u201cBee\u201d Probe', 'Night \u201cOwl\u201d Guard')
    expect(b.name).toBe('Beth "Bee" Probe')
    expect(b.role).toBe('Night "Owl" Guard')
    expect(paletteFor(b.role)).toBe(paletteFor('Night "Owl" Guard'))
    expect([...new Set(e.agents.map(x => x.role))].filter(r => r.includes('Owl'))).toEqual(['Night "Owl" Guard'])
    expect(e.events.filter(x => x.agentId === b.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['Beth "Bee" Probe joined Smallville as Night "Owl" Guard.'])
  })

  it('the form duplicate check folds curly double quotes', async () => {
    // App.tsx cannot be rendered in node, so pin the submitAdd source
    // the way the other dialog tests do; the browser probe verifies
    // the behaviour end to end.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const submit = app.slice(app.indexOf('const submitAdd'), app.indexOf('const doSave'))
    expect(submit).toMatch(/\\u201c\\u201d/)
    expect(submit).toMatch(/fail\('name', 'An agent with that name already exists\.'\)/)
  })

  it('search folds curly double quotes on either side', () => {
    expect(matchesSearch('James "Jim" Probe Night "Owl" Guard Walking', '\u201cjim\u201d \u201cowl\u201d')).toBe(true)
    expect(matchesSearch('James \u201cJim\u201d Probe Night \u201cOwl\u201d Guard Walking', '"jim" "owl"')).toBe(true)
    expect(matchesSearch('James "Jim" Probe Night "Owl" Guard Walking', '"jim" teacher')).toBe(false)
  })

  it('a pre-fix save loads plain with its join kept, and a twin pair is rejected', () => {
    const e = new SimEngine(42)
    const a = mk(e, 'James "Jim" Probe', 'Night "Owl" Guard')
    const snap = JSON.parse(JSON.stringify(e.snapshot()))
    const saved = snap.agents.find((x: any) => x.id === a.id)
    saved.name = 'James \u201cJim\u201d Probe'; saved.role = 'Night \u201cOwl\u201d Guard'
    const join = snap.events.find((x: any) => x.agentId === a.id && x.category === 'SYSTEM')
    join.message = 'James \u201cJim\u201d Probe joined Smallville as Night \u201cOwl\u201d Guard.'
    const e2 = new SimEngine(1); e2.restore(snap)
    const restored = e2.agents.find(x => x.id === a.id)!
    expect(restored.name).toBe('James "Jim" Probe')
    expect(restored.role).toBe('Night "Owl" Guard')
    expect(e2.events.filter(x => x.agentId === a.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['James "Jim" Probe joined Smallville as Night "Owl" Guard.'])

    const twin = JSON.parse(JSON.stringify(e.snapshot()))
    twin.agents.find((x: any) => x.id !== a.id).name = 'James \u201cJim\u201d Probe'
    expect(() => new SimEngine(1).restore(twin)).toThrow(/duplicate agent name/)
  })
})
