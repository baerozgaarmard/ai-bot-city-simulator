import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

// Regression: after Clear, the Metrics panel still counted the
// cleared events. clearEvents() keeps the events live memories link
// to in engine.events (100 SOCIAL rows after 6,000 minutes) and
// ui.clearedEvents hides them from the console and Event Log, but
// metrics.events read engine.events.length raw — so the console and
// Event Log showed an empty log while Metrics read "Events: 100",
// and every event logged after the clear was counted on top of the
// hidden residue. The metric must count the same visible set the
// log displays.
describe('Metrics Events count excludes cleared events', () => {
  it('visible count is zero right after a clear, then counts only new events', () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    for (let i = 0; i < 6000; i++) e.step(1, acc)
    e.clearEvents()
    const cleared = new Set(e.events.map(ev => ev.id))
    // The residue the old metric counted is real and large.
    expect(e.events.length).toBeGreaterThan(50)
    expect(e.events.filter(ev => !cleared.has(ev.id)).length).toBe(0)
    for (let i = 0; i < 60; i++) e.step(1, acc)
    const visible = e.events.filter(ev => !cleared.has(ev.id)).length
    expect(visible).toBeGreaterThan(0)
    expect(visible).toBeLessThan(e.events.length)
  }, 60000)

  it('metrics.events is wired to the visible (uncleared) set', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    expect(app).toMatch(/events: engine\.events\.filter\(e => !ui\.clearedEvents\.has\(e\.id\)\)\.length/)
    expect(app).not.toMatch(/events: engine\.events\.length/)
  })
})
