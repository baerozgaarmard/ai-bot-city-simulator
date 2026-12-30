import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

// Regression: restore() claimed to give a saved name the same
// normalization addAgent gives it, but its hand-rolled chain trimmed
// only the ends before stripping invisible characters and never
// collapsed internal spacing — so a save holding both 'Mary Jane'
// and 'Mary  Jane' (or 'Mary\tJane', or '\u200b Mary Jane \u200b',
// whose padding the strip leaves behind) loaded both twins, two
// identical-looking registry rows and city labels answering to one
// name, while the Add Agent form and every other spelling fold
// (case, accents, invisible characters, ß, final sigma) reject the
// twin in a save. The restored name now goes through collapseWs,
// the helper addAgent stores names with, and event messages get the
// same whitespace collapse so a pre-fix save's genuine join and
// movement rows naming the double-spaced spelling are kept plain
// instead of dropping as forged.
describe('restore() name whitespace', () => {
  const mk = (e: SimEngine) =>
    e.addAgent({ name: 'Mary Jane', role: 'Chef', personality: { sociability: 60, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })

  it('a whitespace-variant twin pair in a save is rejected as a duplicate', () => {
    const e = new SimEngine(42)
    const a = mk(e)
    for (const twin of ['Mary  Jane', 'Mary\tJane', '\u200b Mary Jane \u200b']) {
      const snap = JSON.parse(JSON.stringify(e.snapshot()))
      snap.agents.find((x: any) => x.id !== a.id).name = twin
      expect(() => new SimEngine(1).restore(snap)).toThrow(/duplicate agent name/)
    }
  })

  it('a pre-fix double-spaced save loads plain with its history kept', () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    for (let i = 0; i < 10; i++) e.step(1, acc)
    const a = mk(e)
    const snap = JSON.parse(JSON.stringify(e.snapshot()))
    snap.agents.find((x: any) => x.id === a.id).name = 'Mary  Jane'
    const join = snap.events.find((x: any) => x.agentId === a.id && x.category === 'SYSTEM')
    join.message = 'Mary  Jane joined Smallville as Chef.'
    snap.simMinutes += 5
    snap.events.unshift({ id: 'ev-probe-move', tick: join.tick + 1, time: join.time, category: 'MOVEMENT', agentId: a.id, agentName: 'Mary  Jane', locationId: 'cafe', message: 'Mary  Jane arrived at Neural Cafe to eat.' })
    const e2 = new SimEngine(1); e2.restore(snap)
    expect(e2.agents.find(x => x.id === a.id)!.name).toBe('Mary Jane')
    expect(e2.events.filter(x => x.agentId === a.id).map(x => x.message)).toEqual(expect.arrayContaining([
      'Mary Jane joined Smallville as Chef.',
      'Mary Jane arrived at Neural Cafe to eat.',
    ]))
  })
})
