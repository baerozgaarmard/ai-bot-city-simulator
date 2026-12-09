import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

const mem = (over: Record<string, unknown>) => ({ id: 'mem-x', ownerId: '', type: 'episodic', tick: 0, agentIds: [], locationId: null, summary: 'x', importance: 5, valence: 0, sourceEventId: 'ev-x', tags: [], ...over })
const ev = (over: Record<string, unknown>) => ({ id: 'ev-x', tick: 0, time: '08:00', category: 'SYSTEM', agentId: null, agentName: 'System', locationId: null, message: 'x', ...over })

// restore() dropped malformed history rows (null entries) but trusted
// every well-shaped one, so a hand-edited save could break the live
// history bounds outright: 5,000 events sharing one id were all kept
// forever by log()'s pruning (every copy was "referenced" by 3,000
// memories sharing another id), a memory stamped at tick 999999
// outscored every real memory in relevantMemories permanently, and
// memories owned by nonexistent agents inflated the counts. Live
// operation only ever produces unique ids, at most 1000 memories
// owned by live agents at ticks up to the engine's own, and an event
// log bounded at the newest 500 plus memory-referenced events.
describe('restore() normalizes history to the live bounds', () => {
  it('duplicate ids, future ticks and orphan owners do not survive a load', () => {
    const src = new SimEngine(42)
    drive(src, 500)
    const snap: any = src.snapshot()
    const owner = snap.agents[0].id
    snap.memories = [
      mem({ id: 'mem-future', ownerId: owner, tick: 999999, summary: 'future mine', importance: 1 }),
      mem({ id: 'mem-orphan', ownerId: 'agent-ghost', tick: snap.tick, summary: 'orphan' }),
      mem({ id: 'mem-real', ownerId: owner, tick: snap.tick, summary: 'real recent', importance: 10, sourceEventId: 'ev-real' }),
      ...Array.from({ length: 3000 }, () => mem({ id: 'mem-dup', ownerId: owner, tick: snap.tick, summary: 'dup', sourceEventId: 'ev-dup' })),
    ]
    snap.events = [
      ...Array.from({ length: 5000 }, () => ev({ id: 'ev-dup', tick: snap.tick, message: 'dup' })),
      ev({ id: 'ev-real', tick: snap.tick, message: 'real' }),
    ]
    const e = new SimEngine(7)
    expect(() => e.restore(snap)).not.toThrow()
    const memIds = e.memories.map(m => m.id)
    expect(new Set(memIds).size).toBe(memIds.length)
    expect(e.memories.length).toBeLessThanOrEqual(1000)
    expect(e.memories.some(m => m.id === 'mem-future')).toBe(false)
    expect(e.memories.some(m => m.id === 'mem-orphan')).toBe(false)
    const evIds = e.events.map(x => x.id)
    expect(new Set(evIds).size).toBe(evIds.length)
    expect(e.events.length).toBeLessThanOrEqual(502)
    // The future memory no longer hijacks relevance: the real recent
    // memory is the most relevant one for its owner.
    expect(e.relevantMemories(owner)[0].summary).toBe('real recent')
    // The bounds hold while the sim runs on: log()'s pruning can
    // shrink the log again instead of keeping every duplicate copy.
    drive(e, 3000)
    expect(e.events.length).toBeLessThanOrEqual(500 + e.memories.length)
    expect(e.memories.length).toBeLessThanOrEqual(1000)
  })

  it('an old event a kept memory references survives the 500-event bound', () => {
    const src = new SimEngine(42)
    drive(src, 100)
    const snap: any = src.snapshot()
    const owner = snap.agents[0].id
    snap.memories = [mem({ id: 'mem-old', ownerId: owner, tick: snap.tick, summary: 'old', sourceEventId: 'ev-old' })]
    snap.events = [
      ...Array.from({ length: 600 }, (_, i) => ev({ id: `ev-${i}`, tick: snap.tick })),
      ev({ id: 'ev-old', tick: 0, message: 'referenced' }),
    ]
    const e = new SimEngine(7)
    e.restore(snap)
    expect(e.events.some(x => x.id === 'ev-old')).toBe(true)
    // Unreferenced events past the newest 500 are dropped.
    expect(e.events.some(x => x.id === 'ev-599')).toBe(false)
    expect(e.events.length).toBe(501)
  })

  it('a well-formed save keeps its history intact', () => {
    const src = new SimEngine(42)
    drive(src, 3000)
    const snap: any = src.snapshot()
    const memIds = snap.memories.map((m: any) => m.id)
    const evIds = snap.events.map((x: any) => x.id)
    const e = new SimEngine(7)
    e.restore(snap)
    expect(e.memories.map(m => m.id)).toEqual(memIds)
    expect(e.events.map(x => x.id)).toEqual(evIds)
  })
})
