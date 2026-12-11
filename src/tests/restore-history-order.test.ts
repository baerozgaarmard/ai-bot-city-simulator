import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

const nonIncreasing = (rows: Array<{ tick: number }>) => rows.every((r, i) => i === 0 || r.tick <= rows[i - 1].tick)

// History order is a live invariant every consumer assumes: log()
// and addMemory() unshift, so events and memories are newest-first
// (ticks non-increasing) — the retention rules keep the first 500
// events / 1000 memories by index, the id dedupe keeps the first
// copy as the newest, and the console, Event Log, Memories view
// and inspector's Recent Memories all slice from the head.
// restore() checked each row's tick but never the rows' order, so
// a hand-edited save with its history reversed loaded
// oldest-first: the console showed the city's oldest events as
// its latest, Recent Memories listed an agent's earliest
// conversations, and the index-based caps dropped the newest
// history instead of the oldest (a 600-event ascending save kept
// ticks 0-499 and discarded 500-599; the first log() prune after
// the load did the same). restore() now re-sorts both histories
// newest-first (stable within a tick) before the dedupes and caps
// run; a real save is already newest-first, so it is untouched.
describe('restore() keeps history newest-first', () => {
  it('a reversed genuine history restores in live order', () => {
    const src = new SimEngine(42)
    drive(src, 5000)
    expect(nonIncreasing(src.events)).toBe(true)
    expect(nonIncreasing(src.memories)).toBe(true)
    const snap: any = src.snapshot()
    snap.events = [...snap.events].reverse()
    snap.memories = [...snap.memories].reverse()
    const e = new SimEngine(7)
    e.restore(snap)
    expect(nonIncreasing(e.events)).toBe(true)
    expect(nonIncreasing(e.memories)).toBe(true)
    // The head the console and inspector slice from is the newest row.
    expect(e.events[0].tick).toBe(Math.max(...e.events.map(ev => ev.tick)))
    expect(e.memories[0].tick).toBe(Math.max(...e.memories.map(m => m.tick)))
    // No row is gained or lost by the re-sort.
    expect(new Set(e.events.map(ev => ev.id))).toEqual(new Set(snap.events.map((ev: any) => ev.id)))
    expect(new Set(e.memories.map(m => m.id))).toEqual(new Set(snap.memories.map((m: any) => m.id)))
  })

  it('an ascending 600-event history keeps its newest 500, not its oldest', () => {
    const snap: any = new SimEngine(42).snapshot()
    const alice = snap.agents[0]
    snap.simMinutes = 480 + 599
    snap.events = Array.from({ length: 600 }, (_, i) => ({
      id: `ev-${i}`, tick: i, time: '08:00', category: 'MOVEMENT',
      agentId: alice.id, agentName: alice.name, locationId: 'office',
      message: `${alice.name} arrived at Office Building to work.`,
    }))
    snap.memories = []
    const e = new SimEngine(7)
    e.restore(snap)
    expect(e.events).toHaveLength(500)
    expect(e.events[0].tick).toBe(599)
    expect(e.events[e.events.length - 1].tick).toBe(100)
    expect(nonIncreasing(e.events)).toBe(true)
  })

  it('an ascending over-cap memory history keeps its newest 1000', () => {
    const snap: any = new SimEngine(42).snapshot()
    const [alice, bob] = snap.agents
    alice.relationships = { [bob.id]: 58 }
    bob.relationships = { [alice.id]: 58 }
    snap.simMinutes = 480 + 299
    snap.events = []
    snap.memories = []
    for (let i = 0; i < 300; i++) {
      const ev = {
        id: `ev-${i}`, tick: i, time: '08:00', category: 'SOCIAL',
        agentId: alice.id, agentName: alice.name, locationId: 'park',
        message: `${alice.name} and ${bob.name} talked at Central Park about their day.`,
      }
      snap.events.push(ev)
      for (const [owner, other] of [[alice, bob], [bob, alice]] as const) {
        snap.memories.push({ id: `mem-${i}-${owner.id}-ep`, ownerId: owner.id, type: 'episodic', tick: i, agentIds: [other.id], locationId: 'park', summary: ev.message, importance: 7, valence: 1, sourceEventId: ev.id, tags: ['social', 'park'] })
        snap.memories.push({ id: `mem-${i}-${owner.id}-rel`, ownerId: owner.id, type: 'relationship', tick: i, agentIds: [other.id], locationId: 'park', summary: `Relationship with ${other.name} improved after talking at Central Park.`, importance: 5, valence: 1, sourceEventId: ev.id, tags: ['relationship'] })
      }
    }
    expect(snap.memories).toHaveLength(1200)
    const e = new SimEngine(7)
    e.restore(snap)
    expect(e.memories).toHaveLength(1000)
    expect(e.memories[0].tick).toBe(299)
    expect(e.memories.some(m => m.tick === 0)).toBe(false)
    expect(nonIncreasing(e.memories)).toBe(true)
    expect(nonIncreasing(e.events)).toBe(true)
  })

  it('a genuine save round-trips with its history order untouched', () => {
    for (const seed of [42, 777]) {
      const src = new SimEngine(seed)
      drive(src, 5000)
      const snap: any = src.snapshot()
      const e = new SimEngine(7)
      e.restore(JSON.parse(JSON.stringify(snap)))
      expect(e.events.map(ev => ev.id)).toEqual(snap.events.map((ev: any) => ev.id))
      expect(e.memories.map(m => m.id)).toEqual(snap.memories.map((m: any) => m.id))
    }
  })
})
