import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

const relationshipEntries = (agents: Array<{ relationships: Record<string, number> }>) =>
  agents.reduce((n, a) => n + Object.keys(a.relationships).length, 0)

// Relationships are a plain object keyed by agent id in live
// operation, but restore()'s agent check only required
// typeof relationships === 'object' — which an array satisfies. A
// hand-edited save with relationships: [] loaded with the array in
// place: tryPair's writes (a.relationships[other.id] = ...) landed
// as named properties on the array, so conversations formed
// relationships and the inspector showed them, but snapshot()'s
// JSON round-trip drops named properties on arrays — the next save
// wrote [] and every relationship formed since the load silently
// vanished (90 live entries after 3,000 minutes, 0 after a
// save/reload cycle). Normalize an array to the empty plain object
// live operation starts from; a real save is never touched.
describe('restore() normalizes array-shaped relationships', () => {
  it('relationships formed after loading an array-shaped save survive the next save', () => {
    const src = new SimEngine(42)
    drive(src, 500)
    const snap: any = src.snapshot()
    for (const a of snap.agents) a.relationships = []
    const e = new SimEngine(7)
    expect(() => e.restore(snap)).not.toThrow()
    for (const a of e.agents) expect(Array.isArray(a.relationships)).toBe(false)
    drive(e, 3000)
    const live = relationshipEntries(e.agents)
    expect(live).toBeGreaterThan(0)
    const e2 = new SimEngine(9)
    e2.restore(e.snapshot())
    expect(relationshipEntries(e2.agents)).toBe(live)
  })

  it('an array entry cannot name an agent and does not survive as a ghost', () => {
    const src = new SimEngine(42)
    const snap: any = src.snapshot()
    snap.agents[0].relationships = [58]
    const e = new SimEngine(7)
    expect(() => e.restore(snap)).not.toThrow()
    expect(e.agents[0].relationships).toEqual({})
    // The snapshot writes the plain object, not a [null] array husk.
    expect((e.snapshot() as any).agents[0].relationships).toEqual({})
  })

  it('leaves a real save untouched: relationships round-trip exactly', () => {
    const e = new SimEngine(42)
    drive(e, 3000)
    const s = e.snapshot()
    const before = s.agents.map((a: any) => ({ ...a.relationships }))
    expect(before.some((r: any) => Object.keys(r).length > 0)).toBe(true)
    const e2 = new SimEngine(7)
    e2.restore(s)
    expect(e2.agents.map(a => a.relationships)).toEqual(before)
    expect((e2.snapshot() as any).agents.map((a: any) => a.relationships)).toEqual(before)
  })
})
