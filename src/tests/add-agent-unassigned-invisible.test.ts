import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { paletteFor } from '../city/sprites'
import { matchesSearch } from '../App'

// Regression: the invisible-character strip covered the invisible
// math operators and deprecated format controls either side of
// U+2065 (U+2060-U+2064 and U+2066-U+206F) and the interlinear
// annotation anchors U+FFF9-U+FFFB, but not U+2065 itself, the
// unassigned specials U+FFF0-U+FFF8 just before those anchors, or
// U+FFFC, the object replacement character rich-text paste carries
// where an embedded object sat. U+2065 and U+FFF0-U+FFF8 are
// default-ignorable like their covered neighbours, and U+FFFC
// measures zero width with no ink in Chromium, so all of them
// render as nothing: a name of only U+2065 or U+FFFC passed the
// form's required check and created a blank agent (measured in a
// browser probe at 1400x900, 24 -> 28 agents over the blank rows),
// 'Greta' plus U+FFFC passed the duplicate check beside Greta, and
// 'Chef' plus U+FFFC missed the seed-role lookup, worked at the
// office instead of the restaurant, and sat in the role filter as
// a second identical-looking entry hashing to a different sprite
// palette. They now strip at creation, in the duplicate/required
// checks, in restore and in the search fold, like the rest of the
// invisible set. ZWNJ/ZWJ stay.
describe('add agent unassigned invisible characters', () => {
  const mk = (e: SimEngine, name: string, role: string) =>
    e.addAgent({ name, role, personality: { sociability: 60, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })

  it('U+2065 and U+FFFC store the plain name and role', () => {
    const e = new SimEngine(42)
    const a = mk(e, 'Greta\u2065 Probe', 'Chef\ufffc')
    expect(a.name).toBe('Greta Probe')
    expect(a.role).toBe('Chef')
    expect(a.workplace).toBe('restaurant')
    expect(paletteFor(a.role)).toBe(paletteFor('Chef'))
    expect([...new Set(e.agents.map(x => x.role))].filter(r => r.includes('hef'))).toEqual(['Chef'])
    expect(e.events.filter(x => x.agentId === a.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['Greta Probe joined Smallville as Chef.'])
    // The unassigned specials before the annotation anchors strip too.
    expect(mk(e, 'Ana\ufff0 Probe', 'Wizard\ufff8').name).toBe('Ana Probe')
    // A name of only these characters collapses to empty, which
    // the form's required check (pinned below) rejects.
    expect(mk(e, '\u2065\ufffc', 'Wizard').name).toBe('')
    expect(mk(e, '\ufff0', 'Wizard').name).toBe('')
    // ZWNJ/ZWJ are kept: Indic and Persian names and emoji need them.
    expect(mk(e, 'Greta\u200c Probe', 'Wizard').name).toBe('Greta\u200c Probe')
  })

  it('the form required and duplicate checks strip them', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const submit = app.slice(app.indexOf('const submitAdd'), app.indexOf('const doSave'))
    expect(submit).toMatch(/\\u2060-\\u206f/)
    expect(submit).toMatch(/\\ufff0-\\ufffc/)
    expect(submit).toMatch(/fail\('name', 'Name is required\.'\)/)
    expect(submit).toMatch(/fail\('name', 'An agent with that name already exists\.'\)/)
  })

  it('search ignores them on either side', () => {
    expect(matchesSearch('Greta Probe Chef Walking', 'greta\u2065 chef')).toBe(true)
    expect(matchesSearch('Greta Probe Chef Walking', 'greta\ufffc chef')).toBe(true)
    expect(matchesSearch('Greta\u2065 Probe Chef\ufffc Walking', 'greta chef')).toBe(true)
    expect(matchesSearch('Greta Probe Chef Walking', 'greta teacher')).toBe(false)
  })

  it('a pre-fix save loads plain with its join kept, a twin pair and a blank name are rejected', () => {
    const e = new SimEngine(42)
    const a = mk(e, 'Greta Probe', 'Chef')
    const snap = JSON.parse(JSON.stringify(e.snapshot()))
    const saved = snap.agents.find((x: any) => x.id === a.id)
    saved.name = 'Greta\u2065 Probe'; saved.role = 'Chef\ufffc'
    const join = snap.events.find((x: any) => x.agentId === a.id && x.category === 'SYSTEM')
    join.message = 'Greta\u2065 Probe joined Smallville as Chef\ufffc.'
    const e2 = new SimEngine(1); e2.restore(snap)
    const restored = e2.agents.find(x => x.id === a.id)!
    expect(restored.name).toBe('Greta Probe')
    expect(restored.role).toBe('Chef')
    expect(e2.events.filter(x => x.agentId === a.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['Greta Probe joined Smallville as Chef.'])

    const twin = JSON.parse(JSON.stringify(e.snapshot()))
    twin.agents.find((x: any) => x.id !== a.id).name = 'Greta\ufffc Probe'
    expect(() => new SimEngine(1).restore(twin)).toThrow(/duplicate agent name/)

    const blank = JSON.parse(JSON.stringify(e.snapshot()))
    blank.agents.find((x: any) => x.id === a.id).name = '\u2065'
    expect(() => new SimEngine(1).restore(blank)).toThrow(/malformed agent/)
  })
})
