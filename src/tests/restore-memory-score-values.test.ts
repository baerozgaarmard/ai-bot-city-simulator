import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

// Synthetic rows are built as genuine conversation history — a
// SOCIAL source event at the park at the memory's own tick with
// tryPair's message text, the other participant in agentIds, and a
// mirrored relationship entry — because restore() drops memory
// rows that do not cohere with their source event; these tests
// exercise the scoring fields, not the coherence drop.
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
const withSourceEvent = (snap: any, id: string, tick: number) => { snap.events.unshift({ id, tick, time: timeForTick(tick), category: 'SOCIAL', agentId: snap.agents[0].id, agentName: snap.agents[0].name, locationId: 'park', message: summary(snap) }); return snap }

// tryPair is the only memory writer, and it writes fixed scores:
// an episodic memory at importance 7, a relationship memory at
// importance 5, both at valence 1. restore() re-derives a memory's
// tags and summary the way tryPair builds them, but its scores
// only got the generic clamp to [0, 10] / [-1, 1] — so a
// hand-edited save loaded scores tryPair cannot produce: an
// episodic memory at importance 0 (buried under every real
// memory in relevantMemories), a relationship memory at
// importance 10 (outranking the episodic memory of a newer
// conversation), fractional scores the Memories view displayed
// verbatim ("importance 3.5"), and valence -1 on a memory whose
// summary says the relationship improved. The scores are derived
// fields like the tags: restore() now writes the values tryPair
// writes, per type. A real save is never touched: its scores
// already are 7/5 at valence 1.
describe('restore() re-derives memory scores', () => {
  it('forged scores load as the values tryPair writes', () => {
    const src = new SimEngine(42)
    drive(src, 500)
    const snap: any = src.snapshot()
    const owner = snap.agents[0].id
    pairUp(snap)
    // The synthetic quartets below stand alone as the save's whole
    // history: snapshot() carries the full live log, whose genuine
    // early rows are impossible predecessors for a tick-10 park
    // conversation between these agents, so restore()'s sequence
    // check would rightly drop the forged source events (and their
    // memories) before the score re-derivation this test exercises.
    snap.events = []
    snap.memories = [
      ...quartet(snap, mem(snap, { id: 'mem-ep-zero', tick: 10, importance: 0, valence: -1, sourceEventId: 'ev-10' })),
      ...quartet(snap, mem(snap, { id: 'mem-ep-frac', tick: 20, importance: 3.5, valence: 0, sourceEventId: 'ev-20' })),
      ...quartet(snap, mem(snap, { id: 'mem-rel-max', type: 'relationship', tick: 30, importance: 10, valence: 999, sourceEventId: 'ev-30', summary: `Relationship with ${snap.agents[1].name} improved after talking at Central Park.`, tags: ['relationship'] })),
      ...quartet(snap, mem(snap, { id: 'mem-ep-real', tick: 40, importance: 7, valence: 1, sourceEventId: 'ev-40' })),
    ]
    for (const t of [10, 20, 30, 40]) withSourceEvent(snap, `ev-${t}`, t)
    const e = new SimEngine(7)
    e.restore(snap)
    const byId = new Map(e.memories.map(m => [m.id, m]))
    expect(byId.get('mem-ep-zero')!.importance).toBe(7)
    expect(byId.get('mem-ep-zero')!.valence).toBe(1)
    expect(byId.get('mem-ep-frac')!.importance).toBe(7)
    expect(byId.get('mem-ep-frac')!.valence).toBe(1)
    expect(byId.get('mem-rel-max')!.importance).toBe(5)
    expect(byId.get('mem-rel-max')!.valence).toBe(1)
    expect(byId.get('mem-ep-real')!.importance).toBe(7)
    // Relevance follows the re-derived scores: at equal age an
    // episodic memory (7) outranks a relationship one (5), so the
    // forged importance-10 relationship memory no longer tops the
    // owner's most relevant memories over a newer episodic one.
    expect(e.relevantMemories(owner)[0].id).toBe('mem-ep-real')
    // No resurrection through a re-save.
    const e2 = new SimEngine(9)
    e2.restore(e.snapshot())
    for (const m of e2.memories) {
      expect(m.importance).toBe(m.type === 'episodic' ? 7 : 5)
      expect(m.valence).toBe(1)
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
