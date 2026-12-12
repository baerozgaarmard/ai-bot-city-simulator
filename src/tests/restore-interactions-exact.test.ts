import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

// tryPair is the only writer of the interactions counter, and it
// writes the conversation's history in the same call: one SOCIAL
// event and four memories linking to it. log(), clearEvents() and
// snapshot() all spare referenced events, so while fewer than 1000
// memories survive — the cap never pruned one — every conversation
// that ever happened still has its SOCIAL event in the save, and
// the surviving SOCIAL count is the exact interaction count.
// restore() only clamped the counter into [surviving SOCIAL count,
// floor(agents / 2) * tick], so a hand-edited save loaded
// interactions 100 beside zero memories and zero SOCIAL events at
// tick 500: the Metrics panel showed 100 interactions for a city
// where nobody had ever talked, and every later save carried the
// forged count forward. restore() now takes the exact count while
// the history is complete; at the 1000-memory cap pruned
// conversations are uncountable, so the bounds clamp stands there.
// A real save is never touched: its counter already equals its
// SOCIAL count while its history is complete.
describe('restore() takes the exact interactions count from a complete history', () => {
  it('a forged count beside no history loads as zero', () => {
    const src = new SimEngine(42)
    drive(src, 500)
    const snap: any = src.snapshot()
    expect(snap.memories.length).toBe(0)
    expect(snap.events.filter((ev: any) => ev.category === 'SOCIAL').length).toBe(0)
    snap.interactions = 100
    const e = new SimEngine(7)
    e.restore(snap)
    expect(e.interactions).toBe(0)
    // No resurrection through a re-save.
    const e2 = new SimEngine(9)
    e2.restore(e.snapshot())
    expect(e2.interactions).toBe(0)
  })

  it('a forged count above the surviving conversations loads as their count', () => {
    const src = new SimEngine(42)
    drive(src, 3000)
    const snap: any = src.snapshot()
    const socialEvents = snap.events.filter((ev: any) => ev.category === 'SOCIAL').length
    expect(snap.memories.length).toBeLessThan(1000)
    expect(socialEvents).toBeGreaterThan(0)
    expect(snap.interactions).toBe(socialEvents)
    snap.interactions = socialEvents + 100
    const e = new SimEngine(7)
    e.restore(snap)
    expect(e.interactions).toBe(socialEvents)
    const e2 = new SimEngine(9)
    e2.restore(e.snapshot())
    expect(e2.interactions).toBe(socialEvents)
  })

  it('at the memory cap the count above the surviving history is kept', () => {
    const src = new SimEngine(42)
    drive(src, 30000)
    const snap: any = src.snapshot()
    expect(snap.memories.length).toBe(1000)
    const socialEvents = snap.events.filter((ev: any) => ev.category === 'SOCIAL').length
    // Pruned conversations leave no trace, so a count above the
    // surviving SOCIAL events is genuine at the cap and must not
    // be clamped down to it.
    expect(snap.interactions).toBeGreaterThan(socialEvents)
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    expect(e.interactions).toBe(snap.interactions)
  })

  it('a genuine save round-trips with its count untouched', () => {
    for (const seed of [42, 777]) {
      const src = new SimEngine(seed)
      drive(src, 3000)
      src.clearEvents()
      drive(src, 500)
      const snap: any = src.snapshot()
      expect(snap.memories.length).toBeLessThan(1000)
      const e = new SimEngine(7)
      e.restore(JSON.parse(JSON.stringify(snap)))
      expect(e.interactions).toBe(snap.interactions)
    }
  })
})
