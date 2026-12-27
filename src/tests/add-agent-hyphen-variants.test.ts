import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { paletteFor } from '../city/sprites'
import { matchesSearch } from '../App'

// Regression: name/role normalization folded case, spacing, accents,
// compatibility forms, curly apostrophes and invisible characters, but
// not the hyphen variants pasted text carries — U+2010 HYPHEN and
// U+2011 NON-BREAKING HYPHEN, what Word's non-breaking-hyphen shortcut
// and PDF text extraction substitute for the ASCII hyphen a keyboard
// types. NFKC leaves both, so a pasted 'Anne\u2011Marie' passed the
// duplicate check beside 'Anne-Marie' and created an identical-looking
// twin, a 'Dog\u2010Walker' sat in the role filter as a second entry
// beside 'Dog-Walker' hashing to a different sprite palette, and
// searching 'anne-marie' on a plain keyboard matched neither row.
// Both variants now fold to the ASCII hyphen at creation, in the
// duplicate check, in restore and in the search fold, the way the
// curly apostrophe folds to the straight one.
describe('add agent hyphen variants', () => {
  const mk = (e: SimEngine, name: string, role: string) =>
    e.addAgent({ name, role, personality: { sociability: 60, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })

  it('hyphen variants store the plain name and role', () => {
    const e = new SimEngine(42)
    mk(e, 'Anne-Marie Probe', 'Dog-Walker')
    const b = mk(e, 'Beth\u2011Probe', 'Dog\u2010Walker')
    expect(b.name).toBe('Beth-Probe')
    expect(b.role).toBe('Dog-Walker')
    expect(paletteFor(b.role)).toBe(paletteFor('Dog-Walker'))
    expect([...new Set(e.agents.map(x => x.role))].filter(r => r.includes('Walker'))).toEqual(['Dog-Walker'])
    expect(e.events.filter(x => x.agentId === b.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['Beth-Probe joined Smallville as Dog-Walker.'])
  })

  it('the form duplicate check folds hyphen variants', async () => {
    // App.tsx cannot be rendered in node, so pin the submitAdd source
    // the way the other dialog tests do; the browser probe verifies
    // the behaviour end to end.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const submit = app.slice(app.indexOf('const submitAdd'), app.indexOf('const doSave'))
    expect(submit).toMatch(/\\u2010\\u2011/)
    expect(submit).toMatch(/fail\('name', 'An agent with that name already exists\.'\)/)
  })

  it('search folds hyphen variants on either side', () => {
    expect(matchesSearch('Anne-Marie Probe Dog-Walker Walking', 'anne\u2011marie dog\u2010walker')).toBe(true)
    expect(matchesSearch('Anne\u2011Marie Probe Dog\u2010Walker Walking', 'anne-marie dog-walker')).toBe(true)
    expect(matchesSearch('Anne-Marie Probe Dog-Walker Walking', 'anne-marie teacher')).toBe(false)
  })

  it('a pre-fix save loads plain with its join kept, and a twin pair is rejected', () => {
    const e = new SimEngine(42)
    const a = mk(e, 'Anne-Marie Probe', 'Dog-Walker')
    const snap = JSON.parse(JSON.stringify(e.snapshot()))
    const saved = snap.agents.find((x: any) => x.id === a.id)
    saved.name = 'Anne\u2011Marie Probe'; saved.role = 'Dog\u2010Walker'
    const join = snap.events.find((x: any) => x.agentId === a.id && x.category === 'SYSTEM')
    join.message = 'Anne\u2011Marie Probe joined Smallville as Dog\u2010Walker.'
    const e2 = new SimEngine(1); e2.restore(snap)
    const restored = e2.agents.find(x => x.id === a.id)!
    expect(restored.name).toBe('Anne-Marie Probe')
    expect(restored.role).toBe('Dog-Walker')
    expect(e2.events.filter(x => x.agentId === a.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['Anne-Marie Probe joined Smallville as Dog-Walker.'])

    const twin = JSON.parse(JSON.stringify(e.snapshot()))
    twin.agents.find((x: any) => x.id !== a.id).name = 'Anne\u2011Marie Probe'
    expect(() => new SimEngine(1).restore(twin)).toThrow(/duplicate agent name/)
  })
})
