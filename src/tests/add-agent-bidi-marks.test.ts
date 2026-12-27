import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { paletteFor } from '../city/sprites'
import { matchesSearch } from '../App'

// Regression: the invisible-character strip covered bidi embeddings
// and isolates (U+202A-202E, U+2066-2069) but not the bidi marks
// themselves — left-to-right / right-to-left mark (U+200E/U+200F),
// which editors and web pages insert around mixed-direction text —
// nor the invisible math operators (U+2061-2064) pasted formula text
// carries, nor the deprecated format controls (U+206A-206F). A name
// of only U+200E passed the form's required check and created a
// blank agent, 'Alice\u200e' passed the duplicate check beside
// Alice, and 'Chef\u200f' missed the seed-role lookup, worked at
// the office instead of the restaurant, and sat in the role filter
// as a second, identical-looking 'Chef' hashing to a different
// sprite palette. They now strip at creation, in the
// duplicate/required checks, in restore and in the search fold,
// like the other invisible format characters. ZWNJ/ZWJ stay.
describe('add agent bidi marks and invisible operators', () => {
  const mk = (e: SimEngine, name: string, role: string) =>
    e.addAgent({ name, role, personality: { sociability: 60, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })

  it('bidi marks and invisible operators store the plain name and role', () => {
    const e = new SimEngine(42)
    const a = mk(e, 'Zed\u200e Probe', 'Chef\u200f')
    expect(a.name).toBe('Zed Probe')
    expect(a.role).toBe('Chef')
    expect(a.workplace).toBe('restaurant')
    expect(paletteFor(a.role)).toBe(paletteFor('Chef'))
    expect([...new Set(e.agents.map(x => x.role))].filter(r => r.includes('hef'))).toEqual(['Chef'])
    expect(e.events.filter(x => x.agentId === a.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['Zed Probe joined Smallville as Chef.'])
    // A name of only such characters collapses to empty, which the
    // form's required check (pinned below) rejects.
    expect(mk(e, '\u200e\u2061\u206a', 'Wizard').name).toBe('')
    // ZWNJ/ZWJ are kept: Indic and Persian names and emoji need them.
    expect(mk(e, 'Zed\u200c Probe', 'Wizard').name).toBe('Zed\u200c Probe')
  })

  it('the form required and duplicate checks strip bidi marks', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const submit = app.slice(app.indexOf('const submitAdd'), app.indexOf('const doSave'))
    expect(submit).toMatch(/\\u200e/)
    expect(submit).toMatch(/fail\('name', 'Name is required\.'\)/)
    expect(submit).toMatch(/fail\('name', 'An agent with that name already exists\.'\)/)
  })

  it('search ignores bidi marks on either side', () => {
    expect(matchesSearch('Zed Probe Chef Walking', 'zed\u200e chef')).toBe(true)
    expect(matchesSearch('Zed\u200e Probe Chef\u200f Walking', 'zed chef')).toBe(true)
    expect(matchesSearch('Zed Probe Chef Walking', 'zed teacher')).toBe(false)
  })

  it('a pre-fix save loads plain with its join kept, a twin pair and a blank name are rejected', () => {
    const e = new SimEngine(42)
    const a = mk(e, 'Zed Probe', 'Chef')
    const snap = JSON.parse(JSON.stringify(e.snapshot()))
    const saved = snap.agents.find((x: any) => x.id === a.id)
    saved.name = 'Zed\u200e Probe'; saved.role = 'Chef\u200f'
    const join = snap.events.find((x: any) => x.agentId === a.id && x.category === 'SYSTEM')
    join.message = 'Zed\u200e Probe joined Smallville as Chef\u200f.'
    const e2 = new SimEngine(1); e2.restore(snap)
    const restored = e2.agents.find(x => x.id === a.id)!
    expect(restored.name).toBe('Zed Probe')
    expect(restored.role).toBe('Chef')
    expect(e2.events.filter(x => x.agentId === a.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['Zed Probe joined Smallville as Chef.'])

    const twin = JSON.parse(JSON.stringify(e.snapshot()))
    twin.agents.find((x: any) => x.id !== a.id).name = 'Zed\u200e Probe'
    expect(() => new SimEngine(1).restore(twin)).toThrow(/duplicate agent name/)

    const blank = JSON.parse(JSON.stringify(e.snapshot()))
    blank.agents.find((x: any) => x.id === a.id).name = '\u200e'
    expect(() => new SimEngine(1).restore(blank)).toThrow(/malformed agent/)
  })
})
