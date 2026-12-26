import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { paletteFor } from '../city/sprites'
import { matchesSearch } from '../App'

// Regression: name/role normalization folded case, spacing, accents,
// compatibility forms and curly apostrophes, but not the invisible
// format characters pasted text carries — zero-width space (U+200B,
// from web pages), soft hyphen (U+00AD, from PDFs), word joiner and
// bidi controls. A name of only U+200B passed the form's trim-based
// "Name is required" check and created a blank agent (a second blank
// one beside it with U+2060), 'Alice\u200b' passed the duplicate
// check beside Alice, and 'Ch\u200bef' missed the seed-role lookup,
// worked at the office instead of the restaurant, and sat in the role
// filter as a second, identical-looking 'Chef' hashing to a different
// sprite palette. Invisible format characters now strip at creation,
// in the duplicate/required checks, in restore and in the search
// fold, so either spelling is the same agent. ZWNJ/ZWJ (U+200C/U+200D)
// are kept: Indic and Persian names and emoji sequences need them.
describe('add agent invisible characters', () => {
  const mk = (e: SimEngine, name: string, role: string) =>
    e.addAgent({ name, role, personality: { sociability: 60, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })

  it('invisible characters store the plain name and role', () => {
    const e = new SimEngine(42)
    const a = mk(e, 'Zed\u200b Probe', 'Ch\u00adef')
    expect(a.name).toBe('Zed Probe')
    expect(a.role).toBe('Chef')
    expect(a.workplace).toBe('restaurant')
    expect(paletteFor(a.role)).toBe(paletteFor('Chef'))
    expect([...new Set(e.agents.map(x => x.role))].filter(r => r.includes('hef'))).toEqual(['Chef'])
    expect(e.events.filter(x => x.agentId === a.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['Zed Probe joined Smallville as Chef.'])
    // A name/role of only invisible characters collapses to empty,
    // which the form's required check (pinned below) rejects.
    expect(mk(e, '\u200b\u2060', '\u202e').name).toBe('')
  })

  it('the form required and duplicate checks strip invisible characters', async () => {
    // App.tsx cannot be rendered in node, so pin the submitAdd source
    // the way the other dialog tests do; the browser probe verifies
    // the behaviour end to end.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const submit = app.slice(app.indexOf('const submitAdd'), app.indexOf('const doSave'))
    expect(submit).toMatch(/\\u200b/)
    expect(submit).toMatch(/fail\('name', 'Name is required\.'\)/)
    expect(submit).toMatch(/fail\('role', 'Role is required\.'\)/)
    expect(submit).toMatch(/fail\('name', 'An agent with that name already exists\.'\)/)
  })

  it('search ignores invisible characters on either side', () => {
    expect(matchesSearch('Zed Probe Chef Walking', 'zed\u200b chef')).toBe(true)
    expect(matchesSearch('Zed\u200b Probe Ch\u00adef Walking', 'zed chef')).toBe(true)
    expect(matchesSearch('Zed Probe Chef Walking', 'zed teacher')).toBe(false)
  })

  it('a pre-fix save loads plain with its join kept, a twin pair and a blank name are rejected', () => {
    const e = new SimEngine(42)
    const a = mk(e, 'Zed Probe', 'Chef')
    const snap = JSON.parse(JSON.stringify(e.snapshot()))
    const saved = snap.agents.find((x: any) => x.id === a.id)
    saved.name = 'Zed\u200b Probe'; saved.role = 'Ch\u00adef'
    const join = snap.events.find((x: any) => x.agentId === a.id && x.category === 'SYSTEM')
    join.message = 'Zed\u200b Probe joined Smallville as Ch\u00adef.'
    const e2 = new SimEngine(1); e2.restore(snap)
    const restored = e2.agents.find(x => x.id === a.id)!
    expect(restored.name).toBe('Zed Probe')
    expect(restored.role).toBe('Chef')
    expect(e2.events.filter(x => x.agentId === a.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['Zed Probe joined Smallville as Chef.'])

    const twin = JSON.parse(JSON.stringify(e.snapshot()))
    twin.agents.find((x: any) => x.id !== a.id).name = 'Zed\u200b Probe'
    expect(() => new SimEngine(1).restore(twin)).toThrow(/duplicate agent name/)

    const blank = JSON.parse(JSON.stringify(e.snapshot()))
    blank.agents.find((x: any) => x.id === a.id).name = '\u200b'
    expect(() => new SimEngine(1).restore(blank)).toThrow(/malformed agent/)
  })
})
