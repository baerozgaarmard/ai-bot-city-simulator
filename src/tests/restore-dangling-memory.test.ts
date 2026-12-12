import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

// Live operation maintains the memory -> source event link everywhere:
// tryPair links each memory to the event log() just created, and
// log(), clearEvents() and snapshot() all spare referenced events, so
// a memory outlives its source only by being pruned itself.
// restore()'s history filters checked a memory's shape, owner and
// tick but never its link, so a hand-edited save — or one written
// before snapshot() kept referenced events — loaded memories whose
// sourceEventId named no event in the world, and an event dropped
// for a forged category orphaned its memories the same way. The
// dangling rows persisted forever, counted in the Memories metric as
// history whose source event nobody can inspect. restore() now
// drops memories whose source event does not survive its filters,
// with the other rows live operation cannot produce. Found by a
// mutation fuzz over genuine snapshots (400 mutated saves: dangling
// memories were the only invariant break).
describe('restore() drops memories whose source event does not survive', () => {
  const genuineSave = () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    for (let i = 0; i < 2500; i++) e.step(1, acc)
    const s = e.snapshot()
    expect(s.memories.length).toBeGreaterThan(0)
    return s
  }

  it('drops a memory forged to point at a nonexistent event', () => {
    const s = genuineSave()
    const victim = s.memories[0]
    // A memory from a different conversation: below the memory cap
    // the victim's own quartet is incomplete once its row drops,
    // so the whole conversation goes with it (see
    // restore-conversation-quartet).
    const keep = s.memories.find((m: any) => m.sourceEventId !== victim.sourceEventId)
    expect(keep).toBeDefined()
    victim.sourceEventId = 'ev-ghost'
    const e = new SimEngine(7)
    e.restore(s)
    expect(e.memories.some(m => m.id === victim.id)).toBe(false)
    expect(e.memories.some(m => m.id === keep.id)).toBe(true)
    const evIds = new Set(e.events.map(ev => ev.id))
    for (const m of e.memories) expect(evIds.has(m.sourceEventId)).toBe(true)
  })

  it('drops memories orphaned when their event is dropped for a forged category', () => {
    const s = genuineSave()
    const victim = s.memories[0]
    const ev = s.events.find((x: any) => x.id === victim.sourceEventId)
    expect(ev).toBeDefined()
    ev.category = 'MEMORY'
    const e = new SimEngine(7)
    e.restore(s)
    expect(e.events.some(x => x.id === ev.id)).toBe(false)
    expect(e.memories.some(m => m.id === victim.id)).toBe(false)
    const evIds = new Set(e.events.map(x => x.id))
    for (const m of e.memories) expect(evIds.has(m.sourceEventId)).toBe(true)
  })

  it('keeps a memory whose referenced event sits beyond the newest-500 retention', () => {
    const s = genuineSave()
    const victim = s.memories[0]
    const evIdx = s.events.findIndex((x: any) => x.id === victim.sourceEventId)
    const [ev] = s.events.splice(evIdx, 1)
    // Pad the log so the referenced event falls past the retention
    // cut. The pads are genuine SYSTEM rows (addAgent's template):
    // restore() drops events log() could not have written, and
    // these tests exercise retention, not that drop.
    const padAgent = s.agents[0]
    for (let i = 0; i < 600; i++) s.events.unshift({ id: `ev-pad-${i}`, tick: s.tick, time: '08:00', category: 'SYSTEM', agentId: padAgent.id, agentName: padAgent.name, locationId: 'cafe', message: `${padAgent.name} joined Smallville as ${padAgent.role}.` })
    s.events.push(ev)
    const e = new SimEngine(7)
    e.restore(s)
    expect(e.memories.some(m => m.id === victim.id)).toBe(true)
    expect(e.events.some(x => x.id === ev.id)).toBe(true)
  })

  it('leaves a genuine save untouched', () => {
    const s = genuineSave()
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(s)))
    expect(e.memories.map(m => m.id)).toEqual(s.memories.map((m: any) => m.id))
    expect(e.events.map(ev => ev.id)).toEqual(s.events.map((ev: any) => ev.id))
  })
})
