import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

const add = (e: SimEngine, name: string, role: string, locationId: string) =>
  e.addAgent({ name, role, personality: { sociability: 60, energyNeed: 60, curiosity: 60, routine: 50 }, locationId, energy: 80, mood: 70 })

// addAgent is the only writer of SYSTEM events and an agent joins
// exactly once, so no agent ever holds two SYSTEM rows. restore()'s
// content dedupe keyed events by category, agent, location, tick and
// message, so it only collapsed copies sharing a tick and location:
// a hand-edited save re-issuing one agent's join at 600 distinct
// ticks loaded 295 of them (the retention cut kept the newest 500
// rows, most of them forged joins crowding genuine history out),
// the Event Log showed the agent joining hundreds of times, and
// the duplicates persisted across every later save. restore() now
// keys SYSTEM rows by agent alone; a real save, whose agents hold
// at most one each (none for the seeded 24, one per added agent,
// fewer once pruning or Clear drops it), is never touched.
describe('restore() keeps at most one SYSTEM join per agent', () => {
  it('joins re-issued at distinct ticks and locations collapse to the genuine one', () => {
    const src = new SimEngine(42)
    drive(src, 3000)
    const zed = add(src, 'Zed', 'Chef', 'cafe')
    const snap: any = src.snapshot()
    const genuine = snap.events.find((ev: any) => ev.category === 'SYSTEM')
    expect(genuine.agentId).toBe(zed.id)
    const locs = ['cafe', 'park', 'shop', 'office', 'restaurant', 'residential', 'townhall', 'bus']
    for (let i = 1; i <= 600; i++) {
      snap.events.unshift({ id: `ev-forge-${i}`, tick: snap.tick - i, time: '08:00', category: 'SYSTEM', agentId: zed.id, agentName: 'Zed', locationId: locs[i % locs.length], message: 'Zed joined Smallville as Chef.' })
    }
    // A seeded agent never joins at all, and forged joins issued
    // after her genuine history drop entirely: a join has no
    // older row (see restore-event-sequence).
    const alice = snap.agents[0]
    for (let i = 1; i <= 5; i++) {
      snap.events.unshift({ id: `ev-alice-${i}`, tick: snap.tick - i * 10, time: '08:00', category: 'SYSTEM', agentId: alice.id, agentName: alice.name, locationId: locs[i], message: `${alice.name} joined Smallville as ${alice.role}.` })
    }
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    const zedJoins = e.events.filter(ev => ev.category === 'SYSTEM' && ev.agentId === zed.id)
    expect(zedJoins).toHaveLength(1)
    expect(zedJoins[0].id).toBe(genuine.id)
    expect(e.events.filter(ev => ev.category === 'SYSTEM' && ev.agentId === alice.id)).toHaveLength(0)
    // The forged rows crowded nothing genuine out of retention.
    expect(e.events.filter(ev => ev.category === 'GOAL')).toHaveLength(
      snap.events.filter((ev: any) => ev.category === 'GOAL').length)
    // No resurrection through a re-save.
    const e2 = new SimEngine(9)
    e2.restore(e.snapshot())
    expect(e2.events.filter(ev => ev.category === 'SYSTEM' && ev.agentId === zed.id)).toHaveLength(1)
  })

  it('two added agents each keep their own join', () => {
    const src = new SimEngine(42)
    drive(src, 500)
    const zed = add(src, 'Zed', 'Chef', 'cafe')
    drive(src, 100)
    const yara = add(src, 'Yara', 'Barista', 'park')
    const snap: any = src.snapshot()
    expect(snap.events.filter((ev: any) => ev.category === 'SYSTEM')).toHaveLength(2)
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    expect(e.events.filter(ev => ev.category === 'SYSTEM' && ev.agentId === zed.id)).toHaveLength(1)
    expect(e.events.filter(ev => ev.category === 'SYSTEM' && ev.agentId === yara.id)).toHaveLength(1)
  })

  it('a genuine save round-trips untouched, cleared joins included', () => {
    const src = new SimEngine(777)
    drive(src, 2000)
    add(src, 'Zed', 'Chef', 'cafe')
    drive(src, 500)
    const snap: any = src.snapshot()
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    expect(e.events.map(ev => ev.id)).toEqual(snap.events.map((ev: any) => ev.id))
    // Clear drops the unreferenced join; the cleared save holds
    // none and restore() invents none.
    src.clearEvents()
    const cleared: any = src.snapshot()
    expect(cleared.events.some((ev: any) => ev.category === 'SYSTEM')).toBe(false)
    const e2 = new SimEngine(9)
    e2.restore(JSON.parse(JSON.stringify(cleared)))
    expect(e2.events.some(ev => ev.category === 'SYSTEM')).toBe(false)
  })
})
