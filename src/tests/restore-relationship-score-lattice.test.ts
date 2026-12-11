import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

const pairCount = (memories: any[], aId: string, bId: string) =>
  Math.max(...['episodic', 'relationship'].flatMap(t => [
    memories.filter(m => m.type === t && m.ownerId === aId && m.agentIds[0] === bId).length,
    memories.filter(m => m.type === t && m.ownerId === bId && m.agentIds[0] === aId).length,
  ]))
const scoreFor = (c: number) => Math.min(100, 50 + 8 * Math.max(c, 1))
// The only scores tryPair can produce: +8 per conversation from 50, capped.
const LATTICE = [58, 66, 74, 82, 90, 98, 100]

const findPair = (snap: any, pred: (c: number) => boolean) => {
  for (const a of snap.agents) for (const id of Object.keys(a.relationships)) {
    const c = pairCount(snap.memories, a.id, id)
    if (pred(c)) return { owner: a, otherId: id, c }
  }
  throw new Error('no pair matched')
}
const forge = (snap: any, ownerId: string, otherId: string, v: number) => {
  const s = JSON.parse(JSON.stringify(snap))
  s.agents.find((a: any) => a.id === ownerId).relationships[otherId] = v
  s.agents.find((a: any) => a.id === otherId).relationships[ownerId] = v
  const e = new SimEngine(7)
  e.restore(s)
  return e
}

// tryPair is the only writer of relationship scores and it adds
// exactly +8 from the 50 default (capped at 100), so a live score
// is min(100, 50 + 8 * C) — one of 58, 66, 74, 82, 90, 98, 100.
// The floor repair raised a score to what its surviving memories
// prove and rounded fractions, but a mirrored 59 beside one
// surviving conversation loaded as 59 (58.5 even rounded to 59):
// an impossible "59/100" in the inspector that every later
// conversation carried forward (59 -> 67 -> 75). And while the
// memory history is complete (under the 1000 cap, so nothing was
// ever pruned) the conversation count is exact, yet a forged 100
// beside a single surviving talk loaded as a maxed-out
// relationship. restore() now takes the exact score when the
// history is complete and snaps to the lattice (never below the
// floor) at the cap. A real save is never touched: genuine scores
// already sit on the lattice, exactly when uncapped.
describe('restore() keeps relationship scores on the values tryPair can produce', () => {
  it('non-lattice scores beside one conversation snap to 58', () => {
    const src = new SimEngine(42)
    drive(src, 1500)
    const snap: any = src.snapshot()
    expect(snap.memories.length).toBeLessThan(1000)
    const { owner, otherId } = findPair(snap, c => c === 1)
    expect(owner.relationships[otherId]).toBe(58)
    for (const forged of [59, 58.5, 60, 97, 100]) {
      const e = forge(snap, owner.id, otherId, forged)
      expect(e.agents.find(a => a.id === owner.id)!.relationships[otherId]).toBe(58)
      expect(e.agents.find(a => a.id === otherId)!.relationships[owner.id]).toBe(58)
    }
  })

  it('an uncapped score takes the exact value its history proves', () => {
    const src = new SimEngine(42)
    drive(src, 3000)
    const snap: any = src.snapshot()
    expect(snap.memories.length).toBeLessThan(1000)
    const { owner, otherId, c } = findPair(snap, c => c >= 2)
    expect(owner.relationships[otherId]).toBe(scoreFor(c))
    // Forged down, forged up, and forged between lattice values:
    // the complete history settles the score exactly.
    for (const forged of [58, 62, 100]) {
      const e = forge(snap, owner.id, otherId, forged)
      expect(e.agents.find(a => a.id === owner.id)!.relationships[otherId]).toBe(scoreFor(c))
    }
  })

  it('at the memory cap a score snaps to the lattice but never below its floor', () => {
    const src = new SimEngine(42)
    drive(src, 20000)
    const snap: any = src.snapshot()
    expect(snap.memories.length).toBe(1000)
    const { owner, otherId, c } = findPair(snap, () => true)
    // 97 is not a value tryPair produces; the nearest lattice
    // value is 98, and the floor from surviving memories stands.
    const e1 = forge(snap, owner.id, otherId, 97)
    const v1 = e1.agents.find(a => a.id === owner.id)!.relationships[otherId]
    expect(LATTICE).toContain(v1)
    expect(v1).toBeGreaterThanOrEqual(scoreFor(c))
    expect(v1).toBe(Math.max(98, scoreFor(c)))
    // A capped 100 keeps its meaning (seven or more talks), even
    // when pruning left few surviving memories of the pair.
    const e2 = forge(snap, owner.id, otherId, 100)
    expect(e2.agents.find(a => a.id === owner.id)!.relationships[otherId]).toBe(100)
    // A non-lattice value below the floor rises to the floor.
    const e3 = forge(snap, owner.id, otherId, 59)
    expect(e3.agents.find(a => a.id === owner.id)!.relationships[otherId]).toBe(scoreFor(c))
  }, 120000)

  it('a genuine save round-trips untouched and stays on the lattice as it runs', () => {
    const src = new SimEngine(777)
    drive(src, 4000)
    const snap: any = src.snapshot()
    const before = snap.agents.map((a: any) => ({ ...a.relationships }))
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    expect(e.agents.map(a => a.relationships)).toEqual(before)
    drive(e, 600)
    for (const a of e.agents) {
      for (const [id, v] of Object.entries(a.relationships)) {
        expect(LATTICE).toContain(v)
        expect(e.agents.find(x => x.id === id)!.relationships[a.id]).toBe(v)
      }
    }
  }, 120000)
})
