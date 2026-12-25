import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

// Regression: clicking Clear in the event console left the log full
// of old conversation events. clearEvents() deliberately keeps the
// events live memories link to in engine.events (dropping them
// dangles every memory's sourceEventId), but both log displays
// rendered engine.events unfiltered — after 6,000 minutes Clear went
// from 591 events to 100 retained SOCIAL rows, all inside the
// console's 150-row slice, so the console looked exactly as if Clear
// had done nothing. The Clear button now records the retained ids
// in ui.clearedEvents and the console and Event Log view hide them;
// events logged after the clear are not in the set and show.
// NOTE: App.tsx cannot be rendered in node (no DOM test env), so the
// display wiring is checked in source, as paused-agent-visible does.
describe('Clear actually clears the displayed log', () => {
  it('retained memory-linked events are hidden, later events show', async () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    for (let i = 0; i < 6000; i++) e.step(1, acc)
    expect(e.events.length).toBeGreaterThan(150)
    e.clearEvents()
    // The residue is real: memory-linked SOCIAL events stay in the
    // engine so no memory dangles.
    expect(e.events.length).toBeGreaterThan(0)
    expect(e.events.every(ev => ev.category === 'SOCIAL')).toBe(true)
    const evIds = new Set(e.events.map(ev => ev.id))
    for (const m of e.memories) expect(evIds.has(m.sourceEventId)).toBe(true)
    // Hiding exactly the retained ids (what the Clear button records)
    // empties the displayed log...
    const cleared = new Set(e.events.map(ev => ev.id))
    expect(e.events.filter(ev => !cleared.has(ev.id))).toEqual([])
    // ...and events logged after the clear are not hidden.
    for (let i = 0; i < 60; i++) e.step(1, acc)
    const visible = e.events.filter(ev => !cleared.has(ev.id))
    expect(visible.length).toBeGreaterThan(0)
    expect(visible.every(ev => ev.tick > 6000)).toBe(true)
  }, 60000)

  it('console, Event Log view and Clear button are wired to clearedEvents', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const store = fs.readFileSync(path.join(process.cwd(), 'src', 'stores', 'store.ts'), 'utf8')
    expect(store).toMatch(/clearedEvents: Set<string>/)
    // Clear records the retained ids after clearEvents() runs.
    expect(app).toMatch(/engine\.clearEvents\(\); ui\.set\(\{ clearedEvents: new Set\(engine\.events\.map\(e => e\.id\)\) \}\)/)
    // Both log displays filter them out.
    expect(app).toMatch(/consoleMatches = useMemo\(\(\) => engine\.events\.filter\(e => !ui\.clearedEvents\.has\(e\.id\)/)
    expect(app).toMatch(/const logEvents = useMemo\(\(\) => engine\.events\.filter\(e => !ui\.clearedEvents\.has\(e\.id\)\)/)
    expect(app).toMatch(/Event Log<\/h2>.*\{logEvents\.map/)
    // A load replaces the world, so the cleared set comes from the
    // save (see clear-events-persist) instead of the replaced world:
    // resetting it to empty resurrected the events cleared before
    // saving, keeping it would hide a pre-clear save's events.
    expect(app).toMatch(/clearedEvents: new Set\(\(s\.clearedEventIds \?\? \[\]\)\.filter\(id => liveEventIds\.has\(id\)\)\)/)
  })
})
