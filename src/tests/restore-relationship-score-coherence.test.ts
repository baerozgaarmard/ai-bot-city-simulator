import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

// A pair's surviving memories of one type (either direction) — each
// conversation writes exactly one episodic and one relationship
// memory per participant, so this lower-bounds its conversation
// count even after pruning at the 1000-memory cap.
const pairCount = (memories: any[], aId: string, bId: string) =>
  Math.max(...['episodic', 'relationship'].flatMap(t => [
    memories.filter(m => m.type === t && m.ownerId === aId && m.agentIds[0] === bId).length,
    memories.filter(m => m.type === t && m.ownerId === bId && m.agentIds[0] === aId).length,
  ]))
// Any pair that has talked at least twice in the snapshot. The pair
// used to be hard-coded (Yusuf–Leo by tick 3000 on seed 42), but
// pickGoal utility changes legitimately reshuffle who meets whom;
// the forged-score assertions only need a genuine pair with a
// history floor above the one-conversation 58.
const findPair = (snap: any) => {
  for (const a of snap.agents) for (const id of Object.keys(a.relationships)) {
    if (pairCount(snap.memories, a.id, id) >= 2) return { owner: a, otherId: id }
  }
  return { owner: undefined, otherId: '' }
}
const floorFor = (c: number) => Math.min(100, 50 + 8 * Math.max(c, 1))

// tryPair is the only writer of relationship scores: each
// conversation adds +8 from the 50 default, capped at 100, to both
// participants, so a pair's score is min(100, 50 + 8 * C) for its
// conversation count C — never below the floor its surviving
// memories prove, and always a whole number. restore() checked the
// entries' keys and mirror equality and clamped them to [0, 100],
// but never compared a value against the history: a hand-edited
// save loaded a pair at 0/0 beside two surviving "Relationship
// with Leo improved" memories (genuine score 66) — the inspector
// showed "Leo: 0/100" against Recent Memories saying the
// relationship had improved twice, and the next conversation only
// reached 8 — and a mirrored 58.5 persisted as "58.5/100".
// restore() now raises each score to its history floor and rounds
// it; a real save already satisfies both (a 30k-minute probe on
// two seeds at the memory cap held the floor for every entry), so
// it is never touched.
describe('restore() keeps relationship scores coherent with the surviving history', () => {
  it('scores forged to zero are raised to the floor their memories prove', () => {
    const src = new SimEngine(42)
    drive(src, 3000)
    const snap: any = src.snapshot()
    const { owner, otherId } = findPair(snap)
    expect(owner).toBeDefined()
    const other = snap.agents.find((a: any) => a.id === otherId)
    const c = pairCount(snap.memories, owner.id, otherId)
    expect(owner.relationships[otherId]).toBe(floorFor(c))
    owner.relationships[otherId] = 0
    other.relationships[owner.id] = 0
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    const o2 = e.agents.find(a => a.id === owner.id)!
    const t2 = e.agents.find(a => a.id === otherId)!
    expect(o2.relationships[otherId]).toBe(floorFor(c))
    expect(t2.relationships[owner.id]).toBe(floorFor(c))
    // The raised scores stay coherent as the world runs on: every
    // entry remains a whole number at or above its history floor.
    drive(e, 600)
    for (const a of e.agents) {
      for (const [id, v] of Object.entries(a.relationships)) {
        expect(Number.isInteger(v)).toBe(true)
        expect(v).toBeGreaterThanOrEqual(floorFor(pairCount(e.memories, a.id, id)))
        expect(e.agents.find(x => x.id === id)!.relationships[a.id]).toBe(v)
      }
    }
  })

  it('an entry whose memories were pruned still cannot sit below 58', () => {
    const src = new SimEngine(42)
    drive(src, 20000)
    const snap: any = src.snapshot()
    expect(snap.memories.length).toBe(1000)
    // A pair the 1000-memory cap has pruned every memory of: the
    // entry survives at the cap (below it, a history-less entry is
    // dropped — restore-relationship-no-history.test.ts), but a
    // forged score live operation cannot produce still rises to
    // 58, the value the first conversation already set.
    let owner: any, otherId = ''
    for (const a of snap.agents) for (const id of Object.keys(a.relationships)) {
      if (pairCount(snap.memories, a.id, id) === 0) { owner = a; otherId = id }
    }
    expect(owner).toBeDefined()
    const other = snap.agents.find((a: any) => a.id === otherId)
    owner.relationships[otherId] = 51
    other.relationships[owner.id] = 51
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    expect(e.agents.find(a => a.id === owner.id)!.relationships[otherId]).toBe(58)
    expect(e.agents.find(a => a.id === otherId)!.relationships[owner.id]).toBe(58)
  }, 120000)

  it('a fractional mirrored score is rounded to a whole live score', () => {
    const src = new SimEngine(42)
    drive(src, 3000)
    const snap: any = src.snapshot()
    const { owner, otherId } = findPair(snap)
    expect(owner).toBeDefined()
    const other = snap.agents.find((a: any) => a.id === otherId)
    owner.relationships[otherId] = 58.5
    other.relationships[owner.id] = 58.5
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    const v = e.agents.find(a => a.id === owner.id)!.relationships[otherId]
    expect(Number.isInteger(v)).toBe(true)
    expect(v).toBe(floorFor(pairCount(e.memories, owner.id, otherId)))
    expect(e.agents.find(a => a.id === otherId)!.relationships[owner.id]).toBe(v)
  })

  it('a genuine save round-trips with its scores untouched, at the memory cap too', () => {
    for (const seed of [42, 777]) {
      const src = new SimEngine(seed)
      drive(src, 20000)
      const snap: any = src.snapshot()
      expect(snap.memories.length).toBe(1000)
      const before = snap.agents.map((a: any) => ({ ...a.relationships }))
      expect(before.some((r: any) => Object.keys(r).length > 0)).toBe(true)
      // The floor the repair enforces already holds live.
      for (const a of snap.agents) {
        for (const [id, v] of Object.entries(a.relationships) as Array<[string, number]>) {
          expect(Number.isInteger(v)).toBe(true)
          expect(v).toBeGreaterThanOrEqual(floorFor(pairCount(snap.memories, a.id, id)))
        }
      }
      const e = new SimEngine(7)
      e.restore(JSON.parse(JSON.stringify(snap)))
      expect(e.agents.map(a => a.relationships)).toEqual(before)
    }
  }, 120000)
})
