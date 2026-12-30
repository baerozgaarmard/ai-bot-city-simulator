import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

// Regression: a name or role of only combining marks (accents,
// vowel signs, tone marks) has no base character to attach to, so
// it renders as a few floating marks — effectively blank, like the
// joiner-only and braille-blank names already rejected. It passed
// the form's required check (trim() does not remove marks, and the
// invisible-character strip deliberately keeps them, since real
// names need them on their base letters) and created a blank
// agent, measured in a browser probe at 1400x900: a name of
// U+0301 U+0302 and a role of U+093C added a 25th agent whose
// inspector name and role, registry row and join event all read
// blank. Marks on a real base character still store, as before;
// a name/role with nothing but marks (and joiners/spaces) is
// blank and is rejected by the form and by restore.
describe('add agent combining-mark-only names', () => {
  const mk = (e: SimEngine, name: string, role: string) =>
    e.addAgent({ name, role, personality: { sociability: 60, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })

  it('a mark-only name or role collapses to empty, marks on a base still store', () => {
    const e = new SimEngine(42)
    // Latin accents, a Devanagari nukta, a Thai tone mark and an
    // enclosing keycap: every mark category (Mn, Mc, Me) is blank
    // without a base character.
    expect(mk(e, '\u0301\u0302', 'Wizard').name).toBe('')
    expect(mk(e, '\u093c', 'Wizard').name).toBe('')
    expect(mk(e, '\u0e48', 'Wizard').name).toBe('')
    expect(mk(e, '\u20e3', 'Wizard').name).toBe('')
    expect(mk(e, '\u0301 \u200d\u0302', 'Wizard').name).toBe('')
    expect(mk(e, 'Ana Probe', '\u0301').role).toBe('')
    // Marks attached to a base character are part of the name.
    expect(mk(e, 'Jose\u0301 Probe', 'Wizard').name).toBe('José Probe')
    expect(mk(e, '\u0915\u093c Probe', 'Wizard').name).toBe('\u0915\u093c Probe')
    expect(mk(e, '\u0e01\u0e48 Probe', 'Wizard').name).toBe('\u0e01\u0e48 Probe')
  })

  it('the form required checks reject mark-only fields', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const submit = app.slice(app.indexOf('const submitAdd'), app.indexOf('const doSave'))
    expect(submit).toMatch(/stripInvisible\(form\.name\)\.replace\(\/\[\\u200c\\u200d\\p\{M\}\]\/gu, ''\)\.trim\(\)/)
    expect(submit).toMatch(/stripInvisible\(form\.role\)\.replace\(\/\[\\u200c\\u200d\\p\{M\}\]\/gu, ''\)\.trim\(\)/)
    expect(submit).toMatch(/fail\('name', 'Name is required\.'\)/)
    expect(submit).toMatch(/fail\('role', 'Role is required\.'\)/)
  })

  it('a pre-fix save with a mark-only name or role is rejected', () => {
    const e = new SimEngine(42)
    const a = mk(e, 'Zed Probe', 'Chef')
    for (const blankName of ['\u0301\u0302', '\u093c', '\u0301 \u200d']) {
      const blank = JSON.parse(JSON.stringify(e.snapshot()))
      blank.agents.find((x: any) => x.id === a.id).name = blankName
      expect(() => new SimEngine(1).restore(blank)).toThrow(/malformed agent/)
    }
    const blankRole = JSON.parse(JSON.stringify(e.snapshot()))
    blankRole.agents.find((x: any) => x.id === a.id).role = '\u0e48'
    expect(() => new SimEngine(1).restore(blankRole)).toThrow(/malformed agent/)
    // A real save is untouched.
    const e2 = new SimEngine(1)
    e2.restore(JSON.parse(JSON.stringify(e.snapshot())))
    expect(e2.agents.find(x => x.id === a.id)!.name).toBe('Zed Probe')
  })
})
