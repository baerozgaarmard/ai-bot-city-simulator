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

// tryPair writes a relationship entry and the conversation's four
// memories in the same call, so while fewer than 1000 memories
// survive — the cap never pruned one — every relationship entry is
// backed by surviving memories of the pair's conversations. The
// score repair treated an entry alone as proof of one talk
// (max(c, 1)), so a hand-edited save loaded a mirrored 58/100
// between agents who had never talked, beside zero memories and an
// interactions count of 0; stripping a pair's only conversation of
// its memories left the same orphaned score behind after the
// quartet repair dropped the conversation whole. restore() now
// drops a history-less entry while the history is complete; at the
// 1000-memory cap pruning legitimately leaves entries whose
// memories are gone, so those stay. A real save is never touched.
describe('restore() drops relationship entries with no history in a complete history', () => {
  it('a mirrored entry beside zero memories does not load', () => {
    const src = new SimEngine(42)
    const snap: any = src.snapshot()
    const [a, b] = snap.agents
    a.relationships = { [b.id]: 100 }
    b.relationships = { [a.id]: 100 }
    expect(snap.memories.length).toBe(0)
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    expect(e.interactions).toBe(0)
    expect(e.agents[0].relationships).toEqual({})
    expect(e.agents[1].relationships).toEqual({})
    // No resurrection through a re-save.
    const e2 = new SimEngine(9)
    e2.restore(e.snapshot())
    expect(e2.agents[0].relationships).toEqual({})
    expect(e2.agents[1].relationships).toEqual({})
  })

  it('stripping a pair\'s only conversation drops its entry with the quartet', () => {
    const src = new SimEngine(42)
    drive(src, 1500)
    const snap: any = src.snapshot()
    expect(snap.memories.length).toBeLessThan(1000)
    let owner: any, otherId = ''
    for (const a of snap.agents) for (const id of Object.keys(a.relationships)) {
      if (pairCount(snap.memories, a.id, id) === 1) { owner = a; otherId = id }
    }
    expect(owner).toBeDefined()
    const quartet = snap.memories.filter((m: any) =>
      (m.ownerId === owner.id && m.agentIds[0] === otherId) ||
      (m.ownerId === otherId && m.agentIds[0] === owner.id))
    expect(quartet.length).toBe(4)
    // All four memories deleted, and three of four: either way the
    // conversation is dropped whole, and its score goes with it.
    for (const keep of [0, 1]) {
      const s = JSON.parse(JSON.stringify(snap))
      const dropIds = new Set(quartet.slice(keep).map((m: any) => m.id))
      s.memories = s.memories.filter((m: any) => !dropIds.has(m.id))
      const e = new SimEngine(7)
      e.restore(s)
      expect(e.agents.find(a => a.id === owner.id)!.relationships[otherId]).toBeUndefined()
      expect(e.agents.find(a => a.id === otherId)!.relationships[owner.id]).toBeUndefined()
      expect(e.interactions).toBe(snap.interactions - 1)
    }
  })

  it('at the memory cap, an entry whose memories were pruned is kept', () => {
    const src = new SimEngine(42)
    drive(src, 20000)
    const snap: any = src.snapshot()
    expect(snap.memories.length).toBe(1000)
    let owner: any, otherId = ''
    for (const a of snap.agents) for (const id of Object.keys(a.relationships)) {
      if (pairCount(snap.memories, a.id, id) === 0) { owner = a; otherId = id }
    }
    expect(owner).toBeDefined()
    const score = owner.relationships[otherId]
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    expect(e.agents.find(a => a.id === owner.id)!.relationships[otherId]).toBe(score)
    expect(e.agents.find(a => a.id === otherId)!.relationships[owner.id]).toBe(score)
  }, 120000)

  it('a genuine save round-trips untouched', () => {
    const src = new SimEngine(777)
    drive(src, 3000)
    const snap: any = src.snapshot()
    expect(snap.memories.length).toBeLessThan(1000)
    const before = snap.agents.map((a: any) => ({ ...a.relationships }))
    expect(before.some((r: any) => Object.keys(r).length > 0)).toBe(true)
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    expect(e.agents.map(a => a.relationships)).toEqual(before)
  })
})
