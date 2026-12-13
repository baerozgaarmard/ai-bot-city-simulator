import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

// Synthetic rows are built as genuine conversation history — a
// SOCIAL source event at the park at the memory's own tick with
// tryPair's message text, the other participant in agentIds, a
// mirrored relationship entry, and the episodic summary tryPair
// writes — because restore() drops memory rows that do not
// cohere with their source event and re-derives summaries; these
// tests exercise the score bounds, not the coherence drop.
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
// Each forged memory needs its own source event at its own tick:
// restore() drops memories whose source event does not survive or
// does not agree with the memory, and these tests need the rows
// alive to check their scores.
// The pair's genuine rows go too: a forged conversation must not
// hold a predecessor row live operation cannot precede a
// conversation with (see restore-event-sequence).
const stripPairEvents = (snap: any) => { snap.events = snap.events.filter((ev: any) => ev.agentId !== snap.agents[0].id && ev.agentId !== snap.agents[1].id) }
const withSourceEvent = (snap: any, id: string, tick: number) => { snap.events.unshift({ id, tick, time: timeForTick(tick), category: 'SOCIAL', agentId: snap.agents[0].id, agentName: snap.agents[0].name, locationId: 'park', message: summary(snap) }); return snap }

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
    stripPairEvents(snap)
    pairUp(snap)
    // Each memory's source event sits at its own tick: restore()
    // dedupes content-identical rows, and this test needs all
    // three rows alive to check their scores.
    snap.memories = [
      ...quartet(snap, mem(snap, { id: 'mem-hijack', ownerId: owner, tick: 0, importance: 1_000_000, sourceEventId: 'ev-hijack' })),
      ...quartet(snap, mem(snap, { id: 'mem-buried', ownerId: owner, tick: snap.tick - 1, importance: -1000, sourceEventId: 'ev-buried' })),
      ...quartet(snap, mem(snap, { id: 'mem-real', ownerId: owner, tick: snap.tick, importance: 7, sourceEventId: 'ev-real' })),
    ]
    withSourceEvent(snap, 'ev-hijack', 0)
    withSourceEvent(snap, 'ev-buried', snap.tick - 1)
    withSourceEvent(snap, 'ev-real', snap.tick)
    const e = new SimEngine(7)
    e.restore(snap)
    const byId = new Map(e.memories.map(m => [m.id, m]))
    // The forged scores load as the episodic value tryPair writes.
    expect(byId.get('mem-hijack')!.importance).toBe(7)
    expect(byId.get('mem-buried')!.importance).toBe(7)
    expect(byId.get('mem-real')!.importance).toBe(7)
    // The real recent memory wins now, and the forged one still does
    // not top relevance after the sim runs on: the re-derived
    // importance decays like every live memory.
    expect(e.relevantMemories(owner)[0].id).toBe('mem-real')
    drive(e, 2000)
    expect(e.relevantMemories(owner)[0].id).not.toBe('mem-hijack')
  })

  it('a memory with a non-finite valence does not load, and valence is bounded', () => {
    const src = new SimEngine(42)
    drive(src, 100)
    const snap: any = src.snapshot()
    const owner = snap.agents[0].id
    stripPairEvents(snap)
    pairUp(snap)
    // mem-real gets its own source event a tick earlier: restore()
    // dedupes memories sharing (owner, type, source event), and
    // this test needs both surviving rows alive to check valence.
    snap.memories = [
      mem(snap, { id: 'mem-str-valence', ownerId: owner, tick: snap.tick, valence: 'x' }),
      mem(snap, { id: 'mem-no-valence', ownerId: owner, tick: snap.tick, valence: undefined }),
      ...quartet(snap, mem(snap, { id: 'mem-big-valence', ownerId: owner, tick: snap.tick, valence: 999 })),
      ...quartet(snap, mem(snap, { id: 'mem-real', ownerId: owner, tick: snap.tick - 1, valence: 1, sourceEventId: 'ev-real' })),
    ]
    withSourceEvent(snap, 'ev-x', snap.tick)
    withSourceEvent(snap, 'ev-real', snap.tick - 1)
    const e = new SimEngine(7)
    e.restore(snap)
    const byId = new Map(e.memories.map(m => [m.id, m]))
    expect(byId.has('mem-str-valence')).toBe(false)
    expect(byId.has('mem-no-valence')).toBe(false)
    expect(byId.get('mem-big-valence')!.valence).toBe(1)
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
