import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { WorldSchema } from '../persistence/db'

// Regression: Clear -> Save -> Load brought every cleared conversation
// back. clearEvents() must keep the events live memories link to in
// engine.events (100 SOCIAL rows after 6,000 minutes), snapshot()
// retains them for the same reason, and only ui.clearedEvents hid
// them — a UI-only set that doLoad reset to empty. So the log the
// user cleared before saving was full again after loading that save,
// in the console and the Event Log alike. The cleared ids now travel
// with the save (declared in WorldSchema, or zod would strip them)
// and doLoad restores exactly the saved set, intersected with the
// events restore() actually kept.
// NOTE: App.tsx cannot be rendered in node (no DOM test env), so the
// save/load wiring is checked in source, as clear-events-display does.
describe('cleared events stay cleared across save/load', () => {
  it('the saved cleared ids hide the retained events after restore, later events show', () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    for (let i = 0; i < 6000; i++) e.step(1, acc)
    e.clearEvents()
    expect(e.events.length).toBeGreaterThan(0)
    const cleared = new Set(e.events.map(ev => ev.id))
    expect(e.events.filter(ev => !cleared.has(ev.id))).toEqual([])

    // What doSave hands saveWorld, through the schema saveWorld and
    // loadWorld both parse with: the ids must survive it, not be
    // stripped as an unknown key.
    const saved = WorldSchema.parse({ ...e.snapshot(), clearedEventIds: [...cleared] })
    expect(new Set(saved.clearedEventIds)).toEqual(cleared)

    const restored = new SimEngine(7)
    restored.restore(JSON.parse(JSON.stringify(saved)))
    // The retained events are really back in the engine (memories
    // still link to them)...
    expect(restored.events.length).toBe(e.events.length)
    const restoredIds = new Set(restored.events.map(ev => ev.id))
    for (const m of restored.memories) expect(restoredIds.has(m.sourceEventId)).toBe(true)
    // ...but the restored cleared set hides every one of them, the
    // way the log looked when the save was made.
    const restoredCleared = new Set((saved.clearedEventIds ?? []).filter(id => restoredIds.has(id)))
    expect(restored.events.filter(ev => !restoredCleared.has(ev.id))).toEqual([])
    // Events logged after the load are not in the set and show.
    const acc2 = { v: 0 }
    for (let i = 0; i < 60; i++) restored.step(1, acc2)
    const visible = restored.events.filter(ev => !restoredCleared.has(ev.id))
    expect(visible.length).toBeGreaterThan(0)
    expect(visible.every(ev => ev.tick > 6000)).toBe(true)
  }, 60000)

  it('a save from before the field still loads, with nothing cleared', () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    for (let i = 0; i < 120; i++) e.step(1, acc)
    const saved = WorldSchema.parse(e.snapshot())
    expect(saved.clearedEventIds).toBeUndefined()
    const restored = new SimEngine(7)
    restored.restore(JSON.parse(JSON.stringify(saved)))
    // snapshot() keeps the newest 200 events plus memory-referenced
    // ones, so the restored count is the snapshot's, not the live one.
    expect(restored.events.length).toBe(saved.events.length)
    expect(restored.events.length).toBeGreaterThan(0)
  }, 60000)

  it('doSave records the cleared ids and doLoad restores the saved set', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const db = fs.readFileSync(path.join(process.cwd(), 'src', 'persistence', 'db.ts'), 'utf8')
    expect(db).toMatch(/clearedEventIds: z\.array\(z\.string\(\)\)\.optional\(\)/)
    expect(app).toMatch(/saveWorld\(\{ \.\.\.engine\.snapshot\(\), clearedEventIds: \[\.\.\.ui\.clearedEvents\] \}\)/)
    // Restored from the save and intersected with the loaded events —
    // neither reset to empty (resurrects the clear) nor kept from the
    // replaced world (hides events a pre-clear save should show).
    expect(app).toMatch(/clearedEvents: new Set\(\(s\.clearedEventIds \?\? \[\]\)\.filter\(id => liveEventIds\.has\(id\)\)\)/)
  })
})
