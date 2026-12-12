import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

// Synthetic rows are built as genuine conversation history — a
// SOCIAL source event at the park with tryPair's message text,
// the other participant in agentIds, a mirrored relationship
// entry, and the episodic summary tryPair writes — because
// restore() drops memory rows that do not cohere with their
// source event and re-derives summaries; these tests exercise
// the bounds, not the coherence drop.
const timeForTick = (tick: number) => { const m = 480 + tick; return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` }
const pairUp = (snap: any) => { const [a, b] = snap.agents; a.relationships[b.id] = 58; b.relationships[a.id] = 58 }
const summary = (snap: any) => `${snap.agents[0].name} and ${snap.agents[1].name} talked at Central Park about their day.`
const mem = (snap: any, over: Record<string, unknown>) => ({ id: 'mem-x', ownerId: snap.agents[0].id, type: 'episodic', tick: snap.tick, agentIds: [snap.agents[1].id], locationId: 'park', summary: summary(snap), importance: 7, valence: 1, sourceEventId: 'ev-x', tags: ['social', 'park'], ...over })

// The other three rows of the main row's conversation quartet:
// restore() drops an incomplete conversation whole below the
// memory cap, so a synthetic row needs its whole quartet alive.
const quartet = (snap: any, main: any) => {
  const [a, b] = snap.agents
  const row = (owner: any, other: any, type: string) => mem(snap, {
    id: `${main.id}-${owner.id === a.id ? 'a' : 'b'}-${type}`, ownerId: owner.id, type,
    tick: main.tick, agentIds: [other.id], sourceEventId: main.sourceEventId,
    ...(type === 'relationship'
      ? { summary: `Relationship with ${other.name} improved after talking at Central Park.`, importance: 5, tags: ['relationship'] }
      : {}),
  })
  return [main, ...[row(a, b, 'episodic'), row(a, b, 'relationship'), row(b, a, 'episodic'), row(b, a, 'relationship')]
    .filter(r => !(r.ownerId === main.ownerId && r.type === main.type))]
}
const ev = (snap: any, over: Record<string, unknown>) => ({ id: 'ev-x', tick: snap.tick, time: timeForTick(snap.tick), category: 'SOCIAL', agentId: snap.agents[0].id, agentName: snap.agents[0].name, locationId: 'park', message: summary(snap), ...over })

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
    pairUp(snap)
    // The ev-dup flood sits a tick earlier than ev-real: restore()
    // also dedupes content-identical rows, and this test exercises
    // the id/count bounds, so the real row must be content-distinct
    // from the duplicates to survive as its own history — and the
    // newest, so it tops relevance on recency at the genuine
    // episodic importance both rows carry.
    snap.memories = [
      mem(snap, { id: 'mem-future', ownerId: owner, tick: 999999, importance: 1 }),
      mem(snap, { id: 'mem-orphan', ownerId: 'agent-ghost', tick: snap.tick }),
      ...quartet(snap, mem(snap, { id: 'mem-real', ownerId: owner, tick: snap.tick, sourceEventId: 'ev-real' })),
      ...quartet(snap, mem(snap, { id: 'mem-dup', ownerId: owner, tick: snap.tick - 1, sourceEventId: 'ev-dup' })),
      ...Array.from({ length: 3000 }, () => mem(snap, { id: 'mem-dup', ownerId: owner, tick: snap.tick - 1, sourceEventId: 'ev-dup' })),
    ]
    snap.events = [
      ...Array.from({ length: 5000 }, () => ev(snap, { id: 'ev-dup', tick: snap.tick - 1 })),
      ev(snap, { id: 'ev-real', tick: snap.tick }),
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
    expect(e.relevantMemories(owner)[0].id).toBe('mem-real')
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
    pairUp(snap)
    snap.memories = quartet(snap, mem(snap, { id: 'mem-old', ownerId: owner, tick: 0, sourceEventId: 'ev-old' }))
    // The 600 filler events are content-distinct MOVEMENT rows
    // (24 agents x 25 ticks, each naming its arrival the way
    // arrive() writes it): restore() dedupes content-identical
    // rows, and this test needs 600 distinct rows to exercise the
    // 500-event bound. They are not SOCIAL rows — a SOCIAL event
    // without its four memories is an incomplete conversation
    // restore() drops whole below the memory cap.
    snap.events = [
      ...Array.from({ length: 600 }, (_, i) => { const a = snap.agents[i % 24]; return ev(snap, { id: `ev-${i}`, tick: Math.floor(i / 24) + 1, category: 'MOVEMENT', agentId: a.id, agentName: a.name, message: `${a.name} arrived at Central Park to socialize.` }) }),
      ev(snap, { id: 'ev-old', tick: 0, time: timeForTick(0) }),
    ]
    const e = new SimEngine(7)
    e.restore(snap)
    expect(e.events.some(x => x.id === 'ev-old')).toBe(true)
    // Unreferenced events past the newest 500 are dropped: ev-599
    // carries the newest tick (25) and survives, ev-0 an oldest one
    // (tick 1) and does not — retention follows tick order, not the
    // ascending array order this fixture builds.
    expect(e.events.some(x => x.id === 'ev-599')).toBe(true)
    expect(e.events.some(x => x.id === 'ev-0')).toBe(false)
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
