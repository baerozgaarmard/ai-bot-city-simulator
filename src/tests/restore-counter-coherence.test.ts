import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

// restore() validated the world counters' shape (finite integers >= 0)
// and re-derived tick from simMinutes, but completed and interactions
// were assigned verbatim. Live operation bounds both counters:
// complete() runs at most once per agent per decision tick (an
// exhaustion or conversation-release completion sets a cooldown, so
// the decision branch cannot complete the same agent again that
// tick), so completed <= agents * tick; tryPair pairs disjoint
// agents, so interactions <= floor(agents / 2) * tick. The other
// direction is fixed too: every completion logs exactly one GOAL
// event and every interaction exactly one SOCIAL event, so neither
// counter can sit below its surviving event count. A hand-edited
// save loaded completed/interactions of 999999 at tick 300 (bounds
// 7,200 / 3,600 for 24 agents), and a save zeroing both counters
// loaded with 97 GOAL events against "Completed: 0" in the Metrics
// panel — counters contradicting the timeline and the Event Log on
// the same screen, persisting across every later save. restore()
// now clamps both counters into their bounds; a real save already
// satisfies them, so it is never touched.
describe('restore() keeps completed/interactions coherent with the timeline and history', () => {
  it('counters forged above the per-tick bounds are clamped down', () => {
    const src = new SimEngine(42)
    drive(src, 300)
    const snap: any = src.snapshot()
    snap.completed = 999999
    snap.interactions = 999999
    const e = new SimEngine(7)
    e.restore(snap)
    expect(e.completed).toBe(snap.agents.length * snap.tick)
    // Interactions take the exact surviving SOCIAL count while the
    // memory history is complete (see restore-interactions-exact),
    // which at tick 300 is still zero — tighter than the tick bound.
    expect(e.interactions).toBe(snap.events.filter((ev: any) => ev.category === 'SOCIAL').length)
  })

  it('counters forged below the surviving history are raised to it', () => {
    const src = new SimEngine(42)
    drive(src, 3000)
    const snap: any = src.snapshot()
    const goalEvents = snap.events.filter((ev: any) => ev.category === 'GOAL').length
    const socialEvents = snap.events.filter((ev: any) => ev.category === 'SOCIAL').length
    expect(goalEvents).toBeGreaterThan(0)
    expect(socialEvents).toBeGreaterThan(0)
    snap.completed = 0
    snap.interactions = 0
    const e = new SimEngine(7)
    e.restore(snap)
    expect(e.completed).toBe(goalEvents)
    expect(e.interactions).toBe(socialEvents)
    // The clamped counters stay coherent as the world runs on.
    drive(e, 200)
    expect(e.completed).toBeGreaterThanOrEqual(e.events.filter(ev => ev.category === 'GOAL').length)
    expect(e.interactions).toBeGreaterThanOrEqual(e.events.filter(ev => ev.category === 'SOCIAL').length)
  })

  it('a tick-0 save cannot carry completions or interactions', () => {
    const snap: any = new SimEngine(42).snapshot()
    expect(snap.tick).toBe(0)
    snap.completed = 5
    snap.interactions = 5
    const e = new SimEngine(7)
    e.restore(snap)
    expect(e.completed).toBe(0)
    expect(e.interactions).toBe(0)
  })

  it('a one-agent world cannot carry interactions', () => {
    const snap: any = new SimEngine(42).snapshot()
    snap.agents = snap.agents.slice(0, 1)
    snap.memories = []
    snap.events = []
    snap.simMinutes = 600
    snap.completed = 999999
    snap.interactions = 10
    const e = new SimEngine(7)
    e.restore(snap)
    expect(e.tick).toBe(120)
    expect(e.completed).toBe(120)
    expect(e.interactions).toBe(0)
  })

  it('a genuine save round-trips with its counters untouched', () => {
    for (const seed of [42, 777]) {
      const src = new SimEngine(seed)
      drive(src, 5000)
      src.clearEvents()
      drive(src, 500)
      const snap: any = src.snapshot()
      const e = new SimEngine(7)
      e.restore(JSON.parse(JSON.stringify(snap)))
      expect(e.completed).toBe(snap.completed)
      expect(e.interactions).toBe(snap.interactions)
      // And the bounds the clamp enforces hold for the live world.
      expect(snap.completed).toBeLessThanOrEqual(snap.agents.length * snap.tick)
      expect(snap.interactions).toBeLessThanOrEqual(Math.floor(snap.agents.length / 2) * snap.tick)
      expect(snap.completed).toBeGreaterThanOrEqual(snap.events.filter((ev: any) => ev.category === 'GOAL').length)
      expect(snap.interactions).toBeGreaterThanOrEqual(snap.events.filter((ev: any) => ev.category === 'SOCIAL').length)
    }
  })
})
