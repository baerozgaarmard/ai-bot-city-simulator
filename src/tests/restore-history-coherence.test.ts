import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}
const timeForTick = (tick: number) => { const m = 480 + tick; return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` }

// tryPair is the only memory writer, and it writes each memory in
// the same call that logs its SOCIAL event: the memory's tick and
// location are that event's, its one participant is the other
// conversationalist, the event's agent is exactly one of the
// pair, and both relationship scores increment in the same call.
// restore()'s history filters checked a memory's shape, owner,
// tick bounds and that its source event exists — never that the
// row coheres with that event — so a hand-edited save loaded a
// memory naming its owner as its own participant, one naming a
// ghost, and one naming a real agent who was never in the
// conversation (hijacking relevantMemories' +50 participant
// bonus and relevanceWhy's "Shares a participant"), a '[banana]'
// memory type, a memory sourced from a MOVEMENT event stamped
// five ticks before it at a location the conversation never
// visited, and a "Relationship with X improved" memory whose
// relationship entries the same save deleted. Events got the
// same trust: a forged '99:99' clock and an 'Alice' attribution
// on Noah's event displayed verbatim, at tick 999999, with a
// ghost agentId and an object locationId. A 20k-minute probe on
// two seeds held every coherence invariant at the 1000-memory
// cap, so a genuine save is never touched.
describe('restore() drops history rows that do not cohere', () => {
  const genuineSave = () => {
    const e = new SimEngine(42)
    drive(e, 2500)
    const s = e.snapshot()
    expect(s.memories.length).toBeGreaterThan(4)
    return s
  }
  const load = (base: any, mutate: (s: any) => void) => {
    const s = JSON.parse(JSON.stringify(base))
    mutate(s)
    const e = new SimEngine(7)
    e.restore(s)
    return e
  }

  it('drops memories whose participant is the owner, a ghost, or a bystander', () => {
    const base = genuineSave()
    const victim = base.memories[0]
    const bystander = base.agents.find((a: any) => a.id !== victim.ownerId && a.id !== victim.agentIds[0])
    for (const agentIds of [[victim.ownerId], ['agent-ghost'], [bystander.id], [], [victim.agentIds[0], victim.agentIds[0]]]) {
      const e = load(base, s => { s.memories[0].agentIds = agentIds })
      expect(e.memories.some(m => m.id === victim.id)).toBe(false)
    }
    // The bystander forgery no longer hijacks relevance.
    const e = load(base, s => { s.memories[0].agentIds = [bystander.id] })
    expect(e.relevantMemories(victim.ownerId, bystander.id).some(m => m.id === victim.id)).toBe(false)
  })

  it('drops memories with a type live operation never writes', () => {
    const base = genuineSave()
    const victim = base.memories[0]
    for (const type of ['banana', 'semantic', 'short-term']) {
      const e = load(base, s => { s.memories[0].type = type })
      expect(e.memories.some(m => m.id === victim.id)).toBe(false)
    }
  })

  it('drops memories that disagree with their source event', () => {
    const base = genuineSave()
    const victim = base.memories[0]
    const movement = base.events.find((x: any) => x.category === 'MOVEMENT')
    const e1 = load(base, s => { s.memories[0].sourceEventId = movement.id })
    expect(e1.memories.some(m => m.id === victim.id)).toBe(false)
    const e2 = load(base, s => { s.memories[0].tick = Math.max(0, s.memories[0].tick - 5) })
    expect(e2.memories.some(m => m.id === victim.id)).toBe(false)
    const e3 = load(base, s => { s.memories[0].locationId = 'office' })
    expect(e3.memories.some(m => m.id === victim.id)).toBe(false)
  })

  it('drops a memory whose pair holds no relationship entry', () => {
    const base = genuineSave()
    const victim = base.memories.find((m: any) => m.type === 'relationship')
    const e = load(base, s => {
      const o = s.agents.find((a: any) => a.id === victim.ownerId)
      const p = s.agents.find((a: any) => a.id === victim.agentIds[0])
      delete o.relationships[p.id]; delete p.relationships[o.id]
    })
    expect(e.memories.some(m => m.id === victim.id)).toBe(false)
    // Memories of other pairs survive.
    expect(e.memories.length).toBeGreaterThan(0)
  })

  it('re-derives a forged event clock and attribution instead of displaying them', () => {
    const base = genuineSave()
    const victim = base.memories[0]
    const ev = base.events.find((x: any) => x.id === victim.sourceEventId)
    const otherName = base.agents.find((a: any) => a.id !== ev.agentId).name
    const e = load(base, s => {
      const row = s.events.find((x: any) => x.id === ev.id)
      row.time = '99:99'; row.agentName = otherName
    })
    const kept = e.events.find(x => x.id === ev.id)!
    expect(kept.time).toBe(timeForTick(ev.tick))
    expect(kept.agentName).toBe(base.agents.find((a: any) => a.id === ev.agentId).name)
  })

  it('drops events log() could not have written', () => {
    const base = genuineSave()
    const ev = base.events[0]
    for (const mutate of [
      (s: any) => { s.events[0].tick = 999999 },
      (s: any) => { s.events[0].agentId = 'agent-ghost' },
      (s: any) => { s.events[0].locationId = { x: 1 } },
      (s: any) => { const row = s.events.find((x: any) => x.category === 'SOCIAL'); row.locationId = 'office' },
    ]) {
      const e = load(base, mutate)
      expect(e.events.some(x => x.id === ev.id && x.tick === 999999)).toBe(false)
      expect(e.events.every(x => Number.isInteger(x.tick) && x.tick <= e.tick)).toBe(true)
      expect(e.events.every(x => x.agentId === null || e.agents.some(a => a.id === x.agentId))).toBe(true)
      expect(e.events.every(x => x.locationId === null || typeof x.locationId === 'string')).toBe(true)
      expect(e.events.filter(x => x.category === 'SOCIAL').every(x => x.locationId === 'park' || x.locationId === 'cafe')).toBe(true)
    }
  })

  it('re-derives garbage memory tags', () => {
    const base = genuineSave()
    const victim = base.memories[0]
    const e = load(base, s => { s.memories[0].tags = { nope: true } })
    const kept = e.memories.find(m => m.id === victim.id)!
    expect(kept.tags).toEqual(victim.type === 'relationship' ? ['relationship'] : ['social', victim.locationId])
  })

  it('leaves a genuine save untouched', () => {
    const base = genuineSave()
    const before = JSON.parse(JSON.stringify(base))
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(base)))
    expect(e.memories).toEqual(before.memories)
    expect(e.events).toEqual(before.events)
    expect(() => drive(e, 2000)).not.toThrow()
  })
})
