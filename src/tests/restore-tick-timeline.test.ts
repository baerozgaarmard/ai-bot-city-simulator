import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

// restore() validated tick and simMinutes as independent counters
// (whole numbers >= 0), but live operation advances them together
// from (0, 480) — step() increments both in the same decision tick
// and nothing else writes either — so every genuine save satisfies
// simMinutes - tick === 480. A hand-edited tick broke that pairing
// and loaded anyway: tick 999999 against simMinutes 3480 showed
// "Tick: 1000119 · Time: 12:00" in the header, and because
// relevantMemories scores recency as tick - memory.tick, every
// pre-load memory's age ballooned to ~997,000 ticks, so any memory
// formed after the load permanently outranked the agent's whole
// pre-load history. A tick edited down to 0 failed the other way:
// the memory filter keeps only memories with tick <= s.tick, so the
// load silently dropped every memory the world had lived while
// still reporting success. simMinutes is the timeline every timer,
// window and goal clock validates against, so tick is re-derived
// from it (tick = simMinutes - 480); a simMinutes below 480 can
// only come from a hand-edited save — live operation starts at 480
// and only climbs — and is refused like the other malformed
// counters. A real save is never touched: it already satisfies the
// pairing.
describe('restore() keeps tick on the simMinutes timeline', () => {
  it('a tick edited far into the future is re-derived from simMinutes', () => {
    const src = new SimEngine(42)
    drive(src, 3000)
    const snap: any = src.snapshot()
    expect(snap.memories.length).toBeGreaterThan(0)
    snap.tick = 999999
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    expect(e.simMinutes).toBe(snap.simMinutes)
    expect(e.tick).toBe(snap.simMinutes - 480)
    expect(e.simMinutes - e.tick).toBe(480)
    // Pre-load memories keep their real age, so post-load memories do
    // not permanently bury the agent's history in relevance.
    const kept = e.memories[0]
    expect(kept).toBeDefined()
    expect(e.tick - kept.tick).toBeLessThan(10000)
    drive(e, 120)
    expect(e.simMinutes - e.tick).toBe(480)
    expect(e.timeStr()).toMatch(/^\d{2}:\d{2}$/)
  })
  it('a tick edited down to 0 does not silently wipe every memory', () => {
    const src = new SimEngine(42)
    drive(src, 3000)
    const snap: any = src.snapshot()
    expect(snap.memories.length).toBeGreaterThan(0)
    const genuineTick = snap.tick
    snap.tick = 0
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    expect(e.tick).toBe(genuineTick)
    expect(e.memories.length).toBe(snap.memories.length)
  })
  it('a simMinutes before the 08:00 start is refused as malformed counters', () => {
    const src = new SimEngine(42)
    drive(src, 200)
    const snap: any = src.snapshot()
    snap.simMinutes = 280
    snap.tick = 0
    const e = new SimEngine(7)
    const before = e.agents.map(a => a.id)
    expect(() => e.restore(JSON.parse(JSON.stringify(snap)))).toThrow('malformed counters')
    expect(e.agents.map(a => a.id)).toEqual(before)
  })
  it('a real save round-trips its counters untouched', () => {
    const src = new SimEngine(42)
    drive(src, 3000)
    const snap: any = src.snapshot()
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    expect(e.tick).toBe(snap.tick)
    expect(e.simMinutes).toBe(snap.simMinutes)
    expect(e.memories.length).toBe(snap.memories.length)
    const snap2: any = e.snapshot()
    expect(snap2.tick).toBe(snap.tick)
    expect(snap2.simMinutes).toBe(snap.simMinutes)
  })
})
