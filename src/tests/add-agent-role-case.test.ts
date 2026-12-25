import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { paletteFor } from '../city/sprites'

// Regression: canonicalRole matched a free-text role's case only
// against the seed table, so a seed role typed 'chef' or 'BUS DRIVER'
// stored the canonical spelling, but an unknown role kept its typed
// case verbatim — adding a 'Wizard', a 'wizard' and a 'WIZARD' put
// three entries for one occupation in the role filter, picking any
// one of them showed only that one agent, and each spelling hashed
// to a different sprite palette, measured in an engine probe. The
// spacing collapse already made 'Café  Owner' and 'Café Owner' one
// filter entry for unknown roles; case was the same hole. A new
// agent now takes the spelling an existing agent with that role
// already carries (first spelling wins, like the seed table's
// workplaces), and restore merges case variants the same way, so a
// save written before the fix loads as one role and its join events
// — naming the typed case — are kept and re-derived, not dropped
// as forged.
describe('add agent role case variants', () => {
  const mk = (e: SimEngine, name: string, role: string) =>
    e.addAgent({ name, role, personality: { sociability: 60, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })

  it('case variants of an unknown role store one spelling', () => {
    const e = new SimEngine(42)
    const added = [mk(e, 'Probe One', 'Wizard'), mk(e, 'Probe Two', 'wizard'), mk(e, 'Probe Three', 'WIZARD')]
    expect(added.map(a => a.role)).toEqual(['Wizard', 'Wizard', 'Wizard'])
    // One Wizard entry in the role filter, and picking it shows all three.
    expect([...new Set(e.agents.map(a => a.role))].filter(r => /wizard/i.test(r))).toEqual(['Wizard'])
    expect(e.agents.filter(a => a.role === 'Wizard').map(a => a.name)).toEqual(['Probe One', 'Probe Two', 'Probe Three'])
    for (const a of added) expect(paletteFor(a.role)).toBe(paletteFor('Wizard'))
    expect(e.events.filter(x => x.category === 'SYSTEM').map(x => x.message).sort()).toEqual([
      'Probe One joined Smallville as Wizard.',
      'Probe Three joined Smallville as Wizard.',
      'Probe Two joined Smallville as Wizard.',
    ])
  })

  it('a pre-fix save loads with case variants merged and join events kept', () => {
    const e = new SimEngine(42)
    const a = mk(e, 'Probe One', 'Wizard')
    const b = mk(e, 'Probe Two', 'Wizard')
    const snap = JSON.parse(JSON.stringify(e.snapshot()))
    snap.agents.find((x: any) => x.id === b.id).role = 'wizard'
    snap.events.find((x: any) => x.agentId === b.id && x.category === 'SYSTEM').message = 'Probe Two joined Smallville as wizard.'
    const e2 = new SimEngine(1)
    e2.restore(snap)
    expect(e2.agents.find(x => x.id === a.id)!.role).toBe('Wizard')
    expect(e2.agents.find(x => x.id === b.id)!.role).toBe('Wizard')
    expect([...new Set(e2.agents.map(x => x.role))].filter(r => /wizard/i.test(r))).toEqual(['Wizard'])
    expect(e2.events.filter(x => x.agentId === b.id && x.category === 'SYSTEM').map(x => x.message))
      .toEqual(['Probe Two joined Smallville as Wizard.'])
  })
})
