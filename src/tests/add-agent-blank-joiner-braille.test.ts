import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { paletteFor } from '../city/sprites'
import { matchesSearch } from '../App'

// Regression: the invisible-character strip deliberately keeps
// ZWNJ/ZWJ (U+200C/U+200D) because Indic and Persian names and
// emoji sequences need them, but a name or role of only joiners
// renders as nothing — it passed the form's required check and
// created a blank agent (measured in a browser probe at 1400x900:
// a U+200D name added a 25th agent with a blank registry row).
// The braille blank (U+2800) is the same hole outside the
// format-character set: an empty braille cell renders blank, is
// not whitespace to trim() or \s, and NFKC leaves it, so a
// U+2800-only name also created a blank agent, 'Alice' plus
// U+2800 passed the duplicate check beside Alice, and 'Chef'
// plus U+2800 missed the seed-role lookup, worked at the office
// instead of the restaurant, and sat in the role filter as a
// second identical-looking entry hashing to a different sprite
// palette. The braille blank now strips like the other invisible
// characters; joiners still store inside a real name, but a
// name/role with nothing but joiners (and spaces) is blank and
// is rejected by the form and by restore.
describe('add agent blank joiner and braille names', () => {
  const mk = (e: SimEngine, name: string, role: string) =>
    e.addAgent({ name, role, personality: { sociability: 60, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })

  it('braille blank stores the plain name and role, joiner-only collapses to empty', () => {
    const e = new SimEngine(42)
    const a = mk(e, 'Zed\u2800 Probe', 'Chef\u2800')
    expect(a.name).toBe('Zed Probe')
    expect(a.role).toBe('Chef')
    expect(a.workplace).toBe('restaurant')
    expect(paletteFor(a.role)).toBe(paletteFor('Chef'))
    expect([...new Set(e.agents.map(x => x.role))].filter(r => r.includes('hef'))).toEqual(['Chef'])
    expect(e.events.filter(x => x.agentId === a.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['Zed Probe joined Smallville as Chef.'])
    // A name of only braille blanks or only joiners is blank,
    // which the form's required check (pinned below) rejects.
    expect(mk(e, '\u2800\u2800', 'Wizard').name).toBe('')
    expect(mk(e, '\u200d', 'Wizard').name).toBe('')
    expect(mk(e, '\u200c \u200d', 'Wizard').name).toBe('')
    expect(mk(e, 'Ana Probe', '\u200d').role).toBe('')
    // Joiners inside a real name still store, as before.
    expect(mk(e, 'Zed\u200c Probe', 'Wizard').name).toBe('Zed\u200c Probe')
  })

  it('the form required checks reject joiner-only and braille-only fields', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const submit = app.slice(app.indexOf('const submitAdd'), app.indexOf('const doSave'))
    expect(submit).toMatch(/\\u2800/)
    expect(submit).toMatch(/stripInvisible\(form\.name\)\.replace\(\/\[\\u200c\\u200d\\p\{M\}\]\/gu, ''\)\.trim\(\)/)
    expect(submit).toMatch(/stripInvisible\(form\.role\)\.replace\(\/\[\\u200c\\u200d\\p\{M\}\]\/gu, ''\)\.trim\(\)/)
    expect(submit).toMatch(/fail\('name', 'Name is required\.'\)/)
    expect(submit).toMatch(/fail\('role', 'Role is required\.'\)/)
  })

  it('search ignores the braille blank on either side', () => {
    expect(matchesSearch('Zed Probe Chef Walking', 'zed\u2800 chef')).toBe(true)
    expect(matchesSearch('Zed\u2800 Probe Chef\u2800 Walking', 'zed chef')).toBe(true)
    expect(matchesSearch('Zed Probe Chef Walking', 'zed teacher')).toBe(false)
  })

  it('a pre-fix save loads plain with its join kept, a twin pair and blank names are rejected', () => {
    const e = new SimEngine(42)
    const a = mk(e, 'Zed Probe', 'Chef')
    const snap = JSON.parse(JSON.stringify(e.snapshot()))
    const saved = snap.agents.find((x: any) => x.id === a.id)
    saved.name = 'Zed\u2800 Probe'; saved.role = 'Chef\u2800'
    const join = snap.events.find((x: any) => x.agentId === a.id && x.category === 'SYSTEM')
    join.message = 'Zed\u2800 Probe joined Smallville as Chef\u2800.'
    const e2 = new SimEngine(1); e2.restore(snap)
    const restored = e2.agents.find(x => x.id === a.id)!
    expect(restored.name).toBe('Zed Probe')
    expect(restored.role).toBe('Chef')
    expect(e2.events.filter(x => x.agentId === a.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['Zed Probe joined Smallville as Chef.'])

    const twin = JSON.parse(JSON.stringify(e.snapshot()))
    twin.agents.find((x: any) => x.id !== a.id).name = 'Zed\u2800 Probe'
    expect(() => new SimEngine(1).restore(twin)).toThrow(/duplicate agent name/)

    for (const blankName of ['\u2800', '\u200d', '\u200c \u200d']) {
      const blank = JSON.parse(JSON.stringify(e.snapshot()))
      blank.agents.find((x: any) => x.id === a.id).name = blankName
      expect(() => new SimEngine(1).restore(blank)).toThrow(/malformed agent/)
    }
    const blankRole = JSON.parse(JSON.stringify(e.snapshot()))
    blankRole.agents.find((x: any) => x.id === a.id).role = '\u200d'
    expect(() => new SimEngine(1).restore(blankRole)).toThrow(/malformed agent/)
  })
})
