import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { paletteFor } from '../city/sprites'
import { matchesSearch } from '../App'

// Regression: the invisible-character strip covered zero-width space,
// bidi marks and controls, word joiner, invisible math operators and
// variation selectors U+FE00-U+FE0F, but not the rest of Unicode's
// default-ignorable set — the Hangul fillers (U+3164/U+FFA0, the
// classic blank-name characters, and U+115F/U+1160 they normalize
// to), tag characters (U+E0001, U+E0020-U+E007F, what subdivision
// flag emoji carry), the variation-selector supplement
// (U+E0100-U+E01EF), Mongolian free variation selectors and vowel
// separator (U+180B-U+180F), Khmer inherent aq/aa (U+17B4/U+17B5),
// interlinear annotation anchors (U+FFF9-U+FFFB), shorthand format
// controls (U+1BCA0-U+1BCA3) and musical format controls
// (U+1D173-U+1D17A). They render as nothing on their own, so a name
// of only U+3164 passed the form's required check and created a
// blank agent, 'Alice' plus a tag character passed the duplicate
// check beside Alice, and 'Chef' plus a tag missed the seed-role
// lookup, worked at the office instead of the restaurant, and sat in
// the role filter as a second identical-looking entry hashing to a
// different sprite palette. They now strip at creation, in the
// duplicate/required checks, in restore and in the search fold, like
// the other invisible format characters. ZWNJ/ZWJ stay.
describe('add agent default-ignorable characters', () => {
  const mk = (e: SimEngine, name: string, role: string) =>
    e.addAgent({ name, role, personality: { sociability: 60, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })

  it('default-ignorable characters store the plain name and role', () => {
    const e = new SimEngine(42)
    const a = mk(e, 'Zed\u3164 Probe', 'Chef\u{E0067}')
    expect(a.name).toBe('Zed Probe')
    expect(a.role).toBe('Chef')
    expect(a.workplace).toBe('restaurant')
    expect(paletteFor(a.role)).toBe(paletteFor('Chef'))
    expect([...new Set(e.agents.map(x => x.role))].filter(r => r.includes('hef'))).toEqual(['Chef'])
    expect(e.events.filter(x => x.agentId === a.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['Zed Probe joined Smallville as Chef.'])
    // The rest of the set strips the same way.
    expect(mk(e, 'Ana\u180b\u17b4 Probe', 'Wizard\ufff9').name).toBe('Ana Probe')
    expect(mk(e, 'Ben\u{1BCA0}\u{1D173} Probe', 'Wizard').name).toBe('Ben Probe')
    // A name of only default-ignorables collapses to empty, which
    // the form's required check (pinned below) rejects.
    expect(mk(e, '\u3164\uffa0', 'Wizard').name).toBe('')
    expect(mk(e, '\u{E0067}\u{E0100}', 'Wizard').name).toBe('')
    // ZWNJ/ZWJ are kept: Indic and Persian names and emoji need them.
    expect(mk(e, 'Zed\u200c Probe', 'Wizard').name).toBe('Zed\u200c Probe')
  })

  it('the form required and duplicate checks strip default-ignorables', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const submit = app.slice(app.indexOf('const submitAdd'), app.indexOf('const doSave'))
    expect(submit).toMatch(/\\u3164/)
    expect(submit).toMatch(/\\u\{e0020\}-\\u\{e007f\}/)
    expect(submit).toMatch(/fail\('name', 'Name is required\.'\)/)
    expect(submit).toMatch(/fail\('name', 'An agent with that name already exists\.'\)/)
  })

  it('search ignores default-ignorables on either side', () => {
    expect(matchesSearch('Zed Probe Chef Walking', 'zed\u3164 chef')).toBe(true)
    expect(matchesSearch('Zed Probe Chef Walking', 'zed\u{E0067} chef')).toBe(true)
    expect(matchesSearch('Zed\u3164 Probe Chef\u{E0067} Walking', 'zed chef')).toBe(true)
    expect(matchesSearch('Zed Probe Chef Walking', 'zed teacher')).toBe(false)
  })

  it('a pre-fix save loads plain with its join kept, a twin pair and a blank name are rejected', () => {
    const e = new SimEngine(42)
    const a = mk(e, 'Zed Probe', 'Chef')
    const snap = JSON.parse(JSON.stringify(e.snapshot()))
    const saved = snap.agents.find((x: any) => x.id === a.id)
    saved.name = 'Zed\u3164 Probe'; saved.role = 'Chef\u{E0067}'
    const join = snap.events.find((x: any) => x.agentId === a.id && x.category === 'SYSTEM')
    join.message = 'Zed\u3164 Probe joined Smallville as Chef\u{E0067}.'
    const e2 = new SimEngine(1); e2.restore(snap)
    const restored = e2.agents.find(x => x.id === a.id)!
    expect(restored.name).toBe('Zed Probe')
    expect(restored.role).toBe('Chef')
    expect(e2.events.filter(x => x.agentId === a.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['Zed Probe joined Smallville as Chef.'])

    const twin = JSON.parse(JSON.stringify(e.snapshot()))
    twin.agents.find((x: any) => x.id !== a.id).name = 'Zed\u{E0100} Probe'
    expect(() => new SimEngine(1).restore(twin)).toThrow(/duplicate agent name/)

    const blank = JSON.parse(JSON.stringify(e.snapshot()))
    blank.agents.find((x: any) => x.id === a.id).name = '\u3164'
    expect(() => new SimEngine(1).restore(blank)).toThrow(/malformed agent/)
  })
})
