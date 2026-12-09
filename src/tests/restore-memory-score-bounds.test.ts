import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

const mem = (over: Record<string, unknown>) => ({ id: 'mem-x', ownerId: '', type: 'episodic', tick: 0, agentIds: [], locationId: null, summary: 'x', importance: 5, valence: 0, sourceEventId: 'ev-x', tags: [], ...over })
// The forged memories point at 'ev-x', so the save must carry that
// event: restore() drops memories whose source event does not
// survive, and these tests need the rows alive to check their scores.
const withSourceEvent = (snap: any) => { snap.events.unshift({ id: 'ev-x', tick: snap.tick, time: '08:00', category: 'SYSTEM', agentId: null, agentName: 'System', locationId: null, message: 'x' }); return snap }

// restore() normalized history ids, ticks, owners and counts to the
// live bounds, but trusted a memory's scoring fields as long as
// importance was finite — and never checked valence at all. Live
// operation only ever writes importance 5 or 7 and valence 1, and
// relevantMemories scores importance * 10 - age * 0.2, so a
// hand-edited save with importance 1,000,000 outscored every real
// memory permanently: 10,000,000 points decays by 0.2 a tick, so it
// still topped relevance after 8,000 ticks, and the agent's "most
// relevant" memory was a forged row forever. A negative importance
// buried a memory the same way, and a string or missing valence
// loaded a Memory that violates its own type.
describe('restore() bounds memory scoring fields', () => {
  it('a forged importance cannot hijack relevance forever', () => {
    const src = new SimEngine(42)
    drive(src, 500)
    const snap: any = src.snapshot()
    const owner = snap.agents[0].id
    snap.memories = [
      mem({ id: 'mem-hijack', ownerId: owner, tick: 0, summary: 'forged ancient', importance: 1_000_000 }),
      mem({ id: 'mem-buried', ownerId: owner, tick: snap.tick, summary: 'buried recent', importance: -1000 }),
      mem({ id: 'mem-real', ownerId: owner, tick: snap.tick, summary: 'real recent', importance: 10 }),
    ]
    withSourceEvent(snap)
    const e = new SimEngine(7)
    e.restore(snap)
    const byId = new Map(e.memories.map(m => [m.id, m]))
    expect(byId.get('mem-hijack')!.importance).toBeLessThanOrEqual(10)
    expect(byId.get('mem-buried')!.importance).toBeGreaterThanOrEqual(0)
    expect(byId.get('mem-real')!.importance).toBe(10)
    // The real recent memory wins now, and still wins after the sim
    // runs on: a bounded importance decays like every live memory.
    expect(e.relevantMemories(owner)[0].summary).toBe('real recent')
    drive(e, 2000)
    expect(e.relevantMemories(owner)[0].summary).not.toBe('forged ancient')
  })

  it('a memory with a non-finite valence does not load, and valence is bounded', () => {
    const src = new SimEngine(42)
    drive(src, 100)
    const snap: any = src.snapshot()
    const owner = snap.agents[0].id
    snap.memories = [
      mem({ id: 'mem-str-valence', ownerId: owner, tick: snap.tick, valence: 'x' }),
      mem({ id: 'mem-no-valence', ownerId: owner, tick: snap.tick, valence: undefined }),
      mem({ id: 'mem-big-valence', ownerId: owner, tick: snap.tick, valence: 999 }),
      mem({ id: 'mem-real', ownerId: owner, tick: snap.tick, valence: 1 }),
    ]
    withSourceEvent(snap)
    const e = new SimEngine(7)
    e.restore(snap)
    const byId = new Map(e.memories.map(m => [m.id, m]))
    expect(byId.has('mem-str-valence')).toBe(false)
    expect(byId.has('mem-no-valence')).toBe(false)
    expect(byId.get('mem-big-valence')!.valence).toBeLessThanOrEqual(1)
    expect(byId.get('mem-real')!.valence).toBe(1)
    for (const m of e.memories) {
      expect(Number.isFinite(m.importance)).toBe(true)
      expect(Number.isFinite(m.valence)).toBe(true)
    }
  })

  it('a well-formed save keeps its memory scores intact', () => {
    const src = new SimEngine(42)
    drive(src, 3000)
    const snap: any = src.snapshot()
    const scores = snap.memories.map((m: any) => [m.id, m.importance, m.valence])
    expect(scores.length).toBeGreaterThan(0)
    const e = new SimEngine(7)
    e.restore(snap)
    expect(e.memories.map(m => [m.id, m.importance, m.valence])).toEqual(scores)
  })
})
