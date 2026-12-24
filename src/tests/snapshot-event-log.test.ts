import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

// Regression: snapshot() kept only the newest 200 events (plus the
// ones live memories link to), while the live log cap is 500 plus
// referenced — so a Save/Load round-trip silently discarded about
// half the event log. After 6,000 sim-minutes on seed 42 the live
// log held 591 events and the restored world 298: 293 rows lost
// (147 GOAL, 146 MOVEMENT; the SOCIAL rows survived only because
// memories reference them), Metrics "Events" dropped by the same
// count, and console/Event Log searches could no longer find the
// lost rows — with nothing telling the user the save had truncated
// the log they were looking at. The snapshot now carries the whole
// live log; restore() already caps a forged save at the same
// 500-plus-referenced bound log() maintains live, so the saved log
// stays bounded exactly as the live one is.
describe('snapshot keeps the whole event log', () => {
  it('a save/load round-trip loses no events', () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    for (let i = 0; i < 6000; i++) e.step(1, acc)
    // Premise: the live log is well past the old 200-row snapshot cap.
    expect(e.events.length).toBeGreaterThan(500)
    const snap = e.snapshot()
    expect(snap.events.length).toBe(e.events.length)
    const restored = new SimEngine(7)
    restored.restore(JSON.parse(JSON.stringify(snap)))
    expect(restored.events.map((x: any) => x.id)).toEqual(e.events.map(x => x.id))
  }, 60000)
})
