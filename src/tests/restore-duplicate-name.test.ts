import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

// Agent names are unique in live operation: the seed table's 24 names
// are distinct and the Add Agent form rejects a name an existing agent
// already has (compared trimmed and case-insensitively). restore()
// rejected duplicate ids and blank names but never duplicate names,
// so a hand-edited save loaded several agents answering to one name —
// identical registry rows and city labels, event/memory attribution
// that cannot say which Sam acted, and, when two of them talked,
// "Sam and Sam talked at Central Park" in the event log with
// "Relationship with Sam improved" recorded on Sam himself. Reject a
// duplicate name like a duplicate id, before anything is mutated.
describe('restore() rejects duplicate agent names', () => {
  const snapWith = (mutate: (snap: any) => void) => {
    const src = new SimEngine(42)
    drive(src, 100)
    const snap: any = src.snapshot()
    mutate(snap)
    return snap
  }

  it('refuses an exact duplicate name', () => {
    const e = new SimEngine(7)
    expect(() => e.restore(snapWith(s => { s.agents[1].name = s.agents[18].name }))).toThrow('duplicate agent name')
  })

  it('refuses case and padding variants of an existing name', () => {
    for (const name of ['sam', ' SAM ', 'sAm']) {
      const e = new SimEngine(7)
      expect(() => e.restore(snapWith(s => { s.agents[2].name = name }))).toThrow('duplicate agent name')
    }
  })

  it('the refused load leaves the live world untouched and running', () => {
    const e = new SimEngine(7)
    const before = e.agents.map(a => a.name)
    const completedBefore = e.completed
    expect(() => e.restore(snapWith(s => { s.agents[1].name = s.agents[18].name }))).toThrow('duplicate agent name')
    expect(e.agents.map(a => a.name)).toEqual(before)
    drive(e, 100)
    expect(e.completed).toBeGreaterThan(completedBefore)
  })

  it('a genuine save still loads, and no conversation names the same agent twice', () => {
    const e = new SimEngine(7)
    e.restore(snapWith(() => {}))
    expect(e.agents.length).toBe(24)
    expect(new Set(e.agents.map(a => a.name.toLowerCase())).size).toBe(24)
    drive(e, 3000)
    expect(e.memories.filter(m => /^(\w+) and \1 talked/.test(m.summary))).toEqual([])
  })
})
