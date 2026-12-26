import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { paletteFor } from '../city/sprites'
import { matchesSearch } from '../App'

// Regression: name/role normalization folded case, spacing, accents
// and compatibility forms, but not the curly apostrophe word
// processors and phone autocorrect substitute for the straight one.
// An agent pasted in as 'O’Brien Probe' (U+2019) stored verbatim, so
// the straight-spelling twin passed the duplicate check beside it,
// a "Children’s Teacher" sat in the role filter as a second entry
// beside "Children's Teacher" hashing to a different sprite palette,
// and searching "o'brien" on a plain keyboard matched none of them.
// Names and roles now store the straight apostrophe, the duplicate
// check compares it on both sides, restore folds a pre-fix save's
// name, role and event messages so its genuine join survives
// re-derived instead of dropping as forged while a curly/straight
// twin pair is rejected as the duplicate it is, and the search fold
// maps it so either spelling finds the row.
describe('add agent curly apostrophe', () => {
  const mk = (e: SimEngine, name: string, role: string) =>
    e.addAgent({ name, role, personality: { sociability: 60, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })

  it('curly spellings store the straight name and role', () => {
    const e = new SimEngine(42)
    const a = mk(e, 'O’Brien Probe', 'Children’s Teacher')
    expect(a.name).toBe("O'Brien Probe")
    expect(a.role).toBe("Children's Teacher")
    const b = mk(e, 'Gwen Probe', "Children's Teacher")
    expect(b.role).toBe(a.role)
    expect(paletteFor(b.role)).toBe(paletteFor(a.role))
    expect([...new Set(e.agents.map(x => x.role))].filter(r => r.includes('hildren'))).toEqual(["Children's Teacher"])
    expect(e.events.filter(x => x.agentId === a.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(["O'Brien Probe joined Smallville as Children's Teacher."])
  })

  it('the duplicate check folds curly apostrophes', async () => {
    // App.tsx cannot be rendered in node, so pin the submitAdd source
    // the way the other dialog tests do.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const submit = app.slice(app.indexOf('const submitAdd'), app.indexOf('const doSave'))
    expect(submit).toMatch(/\\u2018\\u2019/)
    expect(submit).toMatch(/fail\('name', 'An agent with that name already exists\.'\)/)
  })

  it('plain and curly spellings find each other in search', () => {
    expect(matchesSearch('O’Brien Probe Children’s Teacher Walking', "o'brien children's")).toBe(true)
    expect(matchesSearch("O'Brien Probe Children's Teacher Walking", 'o’Brien')).toBe(true)
    expect(matchesSearch('O’Brien Probe Children’s Teacher Walking', "o'brien chef")).toBe(false)
  })

  it('a pre-fix save loads straight with its join kept, and a twin pair is rejected', () => {
    const e = new SimEngine(42)
    const a = mk(e, "O'Brien Probe", "Children's Teacher")
    const snap = JSON.parse(JSON.stringify(e.snapshot()))
    const saved = snap.agents.find((x: any) => x.id === a.id)
    saved.name = 'O’Brien Probe'; saved.role = 'Children’s Teacher'
    const join = snap.events.find((x: any) => x.agentId === a.id && x.category === 'SYSTEM')
    join.message = 'O’Brien Probe joined Smallville as Children’s Teacher.'
    const e2 = new SimEngine(1); e2.restore(snap)
    const restored = e2.agents.find(x => x.id === a.id)!
    expect(restored.name).toBe("O'Brien Probe")
    expect(restored.role).toBe("Children's Teacher")
    expect(e2.events.filter(x => x.agentId === a.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(["O'Brien Probe joined Smallville as Children's Teacher."])

    const twin = JSON.parse(JSON.stringify(e.snapshot()))
    const other = twin.agents.find((x: any) => x.id !== a.id)
    other.name = 'O’Brien Probe'
    expect(() => new SimEngine(1).restore(twin)).toThrow(/duplicate agent name/)
  })
})
