import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { paletteFor } from '../city/sprites'
import { matchesSearch } from '../App'

// Regression: the invisible-character strip covered zero-width space,
// bidi controls and marks, word joiner, invisible math operators,
// variation selectors and the rest of the default-ignorable set, but
// not the C0/C1 control characters pasted terminal and log text
// carries (BEL U+0007, ESC U+001B, DEL U+007F, the C1 range). They
// render as nothing in a name, so a name of only U+0007 passed the
// form's required check and created a blank agent, 'Alice' plus BEL
// passed the duplicate check beside Alice, and 'Chef' plus BEL
// missed the seed-role lookup, worked at the office instead of the
// restaurant, and sat in the role filter as a second
// identical-looking entry hashing to a different sprite palette.
// They now strip at creation, in the duplicate/required checks, in
// restore and in the search fold, like the other invisible
// characters. The whitespace controls (tab, newline and friends,
// U+0009-U+000D) stay for the spacing collapse, so a pasted
// 'Mary\tJane' still stores as 'Mary Jane', not 'MaryJane'.
describe('add agent control characters', () => {
  const mk = (e: SimEngine, name: string, role: string) =>
    e.addAgent({ name, role, personality: { sociability: 60, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })

  it('control characters store the plain name and role', () => {
    const e = new SimEngine(42)
    const a = mk(e, 'Zed\u0007 Probe', 'Chef\u0007')
    expect(a.name).toBe('Zed Probe')
    expect(a.role).toBe('Chef')
    expect(a.workplace).toBe('restaurant')
    expect(paletteFor(a.role)).toBe(paletteFor('Chef'))
    expect([...new Set(e.agents.map(x => x.role))].filter(r => r.includes('hef'))).toEqual(['Chef'])
    expect(e.events.filter(x => x.agentId === a.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['Zed Probe joined Smallville as Chef.'])
    // The rest of the ranges strip the same way: C0, DEL and C1.
    expect(mk(e, 'Ana\u0000\u001b Probe', 'Wizard\u007f').name).toBe('Ana Probe')
    expect(mk(e, 'Ben\u0085\u009f Probe', 'Wizard').name).toBe('Ben Probe')
    // A name of only controls collapses to empty, which the form's
    // required check (pinned below) rejects.
    expect(mk(e, '\u0007\u001b', 'Wizard').name).toBe('')
    expect(mk(e, '\u007f\u0085', 'Wizard').name).toBe('')
    // Whitespace controls still collapse to a space, not nothing.
    expect(mk(e, 'Mary\tJane', 'Wizard').name).toBe('Mary Jane')
  })

  it('the form required and duplicate checks strip controls', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const submit = app.slice(app.indexOf('const submitAdd'), app.indexOf('const doSave'))
    expect(submit).toMatch(/\\u0000-\\u0008\\u000e-\\u001f\\u007f-\\u009f/)
    expect(submit).toMatch(/fail\('name', 'Name is required\.'\)/)
    expect(submit).toMatch(/fail\('name', 'An agent with that name already exists\.'\)/)
  })

  it('search ignores controls on either side', () => {
    expect(matchesSearch('Zed Probe Chef Walking', 'zed\u0007 chef')).toBe(true)
    expect(matchesSearch('Zed\u0007 Probe Chef\u001b Walking', 'zed chef')).toBe(true)
    expect(matchesSearch('Zed Probe Chef Walking', 'zed teacher')).toBe(false)
  })

  it('a pre-fix save loads plain with its join kept, a twin pair and a blank name are rejected', () => {
    const e = new SimEngine(42)
    const a = mk(e, 'Zed Probe', 'Chef')
    const snap = JSON.parse(JSON.stringify(e.snapshot()))
    const saved = snap.agents.find((x: any) => x.id === a.id)
    saved.name = 'Zed\u0007 Probe'; saved.role = 'Chef\u001b'
    const join = snap.events.find((x: any) => x.agentId === a.id && x.category === 'SYSTEM')
    join.message = 'Zed\u0007 Probe joined Smallville as Chef\u001b.'
    const e2 = new SimEngine(1); e2.restore(snap)
    const restored = e2.agents.find(x => x.id === a.id)!
    expect(restored.name).toBe('Zed Probe')
    expect(restored.role).toBe('Chef')
    expect(e2.events.filter(x => x.agentId === a.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['Zed Probe joined Smallville as Chef.'])

    const twin = JSON.parse(JSON.stringify(e.snapshot()))
    twin.agents.find((x: any) => x.id !== a.id).name = 'Zed\u007f Probe'
    expect(() => new SimEngine(1).restore(twin)).toThrow(/duplicate agent name/)

    const blank = JSON.parse(JSON.stringify(e.snapshot()))
    blank.agents.find((x: any) => x.id === a.id).name = '\u0007'
    expect(() => new SimEngine(1).restore(blank)).toThrow(/malformed agent/)
  })
})
