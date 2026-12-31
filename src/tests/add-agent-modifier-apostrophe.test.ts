import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { paletteFor } from '../city/sprites'
import { matchesSearch } from '../App'

// Regression: name/role comparison folded the curly apostrophe
// autocorrect substitutes, but not the modifier-letter apostrophes
// pasted text carries — U+02BB (ʻokina, the correct Hawaiian
// spelling) and U+02BC (ʼ, the apostrophe letter in Ukrainian and
// other orthographies). An agent added as 'Hawaiʻi Probe' with
// role 'Childrenʼs Teacher' was invisible to a straight-apostrophe
// search ("hawai'i" returned 'No agents match' over the visible
// row), its straight-spelling twin "Hawai'i Probe" passed the
// duplicate check and created a second identical-looking agent,
// and the two role spellings sat in the role filter as separate
// entries hashing to different sprite palettes, measured in a
// browser probe at 1400x900 (24 -> 26 agents, both role entries
// listed). Storage keeps the typed spelling — ʻ and ʼ are the
// correct forms, like ß and ς — but every comparison (duplicate
// check, role reuse/merge, restore) and the search fold now map
// them to the straight apostrophe a keyboard types, on both sides.
describe('add agent modifier apostrophe', () => {
  const mk = (e: SimEngine, name: string, role: string) =>
    e.addAgent({ name, role, personality: { sociability: 60, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })

  it('a straight-apostrophe role spelling reuses the modifier role already in the city', () => {
    const e = new SimEngine(42)
    const a = mk(e, 'Hawai\u02bbi Probe', 'Children\u02bcs Teacher')
    const b = mk(e, 'Hans Probe', "Children's Teacher")
    expect(a.name).toBe('Hawai\u02bbi Probe')
    expect(b.role).toBe(a.role)
    expect(paletteFor(b.role)).toBe(paletteFor(a.role))
    expect([...new Set(e.agents.map(x => x.role))].filter(r => r.includes('hildren'))).toEqual(['Children\u02bcs Teacher'])
    expect(e.events.filter(x => x.agentId === b.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['Hans Probe joined Smallville as Children\u02bcs Teacher.'])
  })

  it('the form duplicate check folds modifier apostrophes', async () => {
    // App.tsx cannot be rendered in node, so pin the submitAdd source
    // the way the other dialog tests do; the browser probe verifies
    // the behaviour end to end.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const submit = app.slice(app.indexOf('const submitAdd'), app.indexOf('const doSave'))
    expect(submit).toMatch(/\\u02bb\\u02bc/)
    expect(submit).toMatch(/fail\('name', 'An agent with that name already exists\.'\)/)
  })

  it('plain and modifier spellings find each other in search', () => {
    expect(matchesSearch('Hawai\u02bbi Probe Children\u02bcs Teacher Walking', "hawai'i children's")).toBe(true)
    expect(matchesSearch("Hawai'i Probe Children's Teacher Walking", 'hawai\u02bbi children\u02bcs')).toBe(true)
    expect(matchesSearch('Hawai\u02bbi Probe Children\u02bcs Teacher Walking', "hawai'i chef")).toBe(false)
  })

  it('a pre-fix save merges modifier roles with joins kept, and a twin pair is rejected', () => {
    const e = new SimEngine(42)
    const a = mk(e, 'Hawai\u02bbi Probe', 'Children\u02bcs Teacher')
    const b = mk(e, 'Hans Probe', 'Children\u02bcs Teacher')
    const snap = JSON.parse(JSON.stringify(e.snapshot()))
    const savedB = snap.agents.find((x: any) => x.id === b.id)
    savedB.role = "Children's Teacher"
    const joinB = snap.events.find((x: any) => x.agentId === b.id && x.category === 'SYSTEM')
    joinB.message = "Hans Probe joined Smallville as Children's Teacher."
    const e2 = new SimEngine(1); e2.restore(snap)
    expect(e2.agents.find(x => x.id === a.id)!.name).toBe('Hawai\u02bbi Probe')
    expect(e2.agents.find(x => x.id === b.id)!.role).toBe('Children\u02bcs Teacher')
    expect(e2.events.filter(x => x.agentId === b.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['Hans Probe joined Smallville as Children\u02bcs Teacher.'])

    const twin = JSON.parse(JSON.stringify(e.snapshot()))
    twin.agents.find((x: any) => x.id !== a.id).name = "Hawai'i Probe"
    expect(() => new SimEngine(1).restore(twin)).toThrow(/duplicate agent name/)
  })
})
