import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { paletteFor } from '../city/sprites'
import { matchesSearch } from '../App'

// Regression: the invisible-character strip covered the assigned
// parts of the tag plane — the language tag U+E0001, the tag
// characters U+E0020-U+E007F and the variation-selector supplement
// U+E0100-U+E01EF — but not the unassigned gaps between and around
// them (U+E0000, U+E0002-U+E001F, U+E0080-U+E00FF,
// U+E01F0-U+E0FFF). The whole plane U+E0000-U+E0FFF is
// default-ignorable, gaps included, and the gaps measure zero
// width with no ink in Chromium, so they render as nothing: a name
// of only U+E0000, U+E0080 or U+E0FFF passed the form's required
// check and created a blank agent (measured in a browser probe at
// 1400x900, 24 -> 27 agents over the blank rows), 'Greta' plus
// U+E0000 passed the duplicate check beside Greta Probe, and
// 'Chef' plus U+E0080 missed the seed-role lookup, worked at the
// office instead of the restaurant, and sat in the role filter as
// a second identical-looking entry hashing to a different sprite
// palette. The strip now covers the whole tag plane in all three
// copies — storing names/roles, the form's required and duplicate
// checks, restore, and the search fold — which closes the
// default-ignorable set except ZWNJ/ZWJ, kept for Indic and
// Persian names and emoji.
describe('add agent tag-plane characters', () => {
  const mk = (e: SimEngine, name: string, role: string) =>
    e.addAgent({ name, role, personality: { sociability: 60, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })

  it('tag-plane gaps store the plain name and role', () => {
    const e = new SimEngine(42)
    const a = mk(e, 'Greta\u{E0000} Probe', 'Chef\u{E0080}')
    expect(a.name).toBe('Greta Probe')
    expect(a.role).toBe('Chef')
    expect(a.workplace).toBe('restaurant')
    expect(paletteFor(a.role)).toBe(paletteFor('Chef'))
    expect([...new Set(e.agents.map(x => x.role))].filter(r => r.includes('hef'))).toEqual(['Chef'])
    expect(e.events.filter(x => x.agentId === a.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['Greta Probe joined Smallville as Chef.'])
    // Every gap strips the same way, plane ends included.
    expect(mk(e, 'Ana\u{E0002} Probe', 'Wizard\u{E01F0}').name).toBe('Ana Probe')
    expect(mk(e, 'Ben\u{E0FFF} Probe', 'Wizard').name).toBe('Ben Probe')
    // A name of only these characters collapses to empty, which
    // the form's required check (pinned below) rejects.
    expect(mk(e, '\u{E0000}\u{E0080}', 'Wizard').name).toBe('')
    expect(mk(e, '\u{E0FFF}', 'Wizard').name).toBe('')
    // ZWNJ/ZWJ are kept: Indic and Persian names and emoji need them.
    expect(mk(e, 'Greta\u200c Probe', 'Wizard').name).toBe('Greta\u200c Probe')
  })

  it('the form required and duplicate checks strip the whole tag plane', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const submit = app.slice(app.indexOf('const submitAdd'), app.indexOf('const doSave'))
    expect(submit).toMatch(/\\u\{e0000\}-\\u\{e0fff\}/)
    expect(submit).toMatch(/fail\('name', 'Name is required\.'\)/)
    expect(submit).toMatch(/fail\('name', 'An agent with that name already exists\.'\)/)
  })

  it('search ignores tag-plane gaps on either side', () => {
    expect(matchesSearch('Greta Probe Chef Walking', 'greta\u{E0000} chef')).toBe(true)
    expect(matchesSearch('Greta Probe Chef Walking', 'greta\u{E0FFF} chef')).toBe(true)
    expect(matchesSearch('Greta\u{E0000} Probe Chef\u{E0080} Walking', 'greta chef')).toBe(true)
    expect(matchesSearch('Greta Probe Chef Walking', 'greta teacher')).toBe(false)
  })

  it('a pre-fix save loads plain with its join kept, a twin pair and a blank name are rejected', () => {
    const e = new SimEngine(42)
    const a = mk(e, 'Greta Probe', 'Chef')
    const snap = JSON.parse(JSON.stringify(e.snapshot()))
    const saved = snap.agents.find((x: any) => x.id === a.id)
    saved.name = 'Greta\u{E0000} Probe'; saved.role = 'Chef\u{E0080}'
    const join = snap.events.find((x: any) => x.agentId === a.id && x.category === 'SYSTEM')
    join.message = 'Greta\u{E0000} Probe joined Smallville as Chef\u{E0080}.'
    const e2 = new SimEngine(1); e2.restore(snap)
    const restored = e2.agents.find(x => x.id === a.id)!
    expect(restored.name).toBe('Greta Probe')
    expect(restored.role).toBe('Chef')
    expect(e2.events.filter(x => x.agentId === a.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['Greta Probe joined Smallville as Chef.'])

    const twin = JSON.parse(JSON.stringify(e.snapshot()))
    twin.agents.find((x: any) => x.id !== a.id).name = 'Greta\u{E0FFF} Probe'
    expect(() => new SimEngine(1).restore(twin)).toThrow(/duplicate agent name/)

    const blank = JSON.parse(JSON.stringify(e.snapshot()))
    blank.agents.find((x: any) => x.id === a.id).name = '\u{E0000}'
    expect(() => new SimEngine(1).restore(blank)).toThrow(/malformed agent/)
  })
})
