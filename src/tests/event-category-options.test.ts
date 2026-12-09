import { describe, it, expect } from 'vitest'
import { SimEngine, EVENT_CATEGORIES } from '../simulation/engine'

// NOTE: App.tsx cannot be rendered in node (no DOM test env installed),
// so this checks the actual console-category select source in that
// file, as state-filter-options.test.ts does for the state select,
// plus the live coverage of the list it renders.
describe('event category options', () => {
  it('the console category select renders EVENT_CATEGORIES, not a hardcoded list', async () => {
    // Regression: the select hardcoded MOVEMENT/SOCIAL/GOAL/MEMORY/
    // STATE/SYSTEM, but log() only ever emits MOVEMENT, SOCIAL, GOAL
    // and SYSTEM — MEMORY and STATE were leftovers in the SimEvent
    // union with no emitter, so picking either emptied the event
    // console permanently in a city with hundreds of events.
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    expect(src).toMatch(/import \{ engine, AGENT_STATES, EVENT_CATEGORIES \} from '\.\/simulation\/engine'/)
    const select = src.slice(src.indexOf('value={ui.consoleCategory}'), src.indexOf('</select>', src.indexOf('value={ui.consoleCategory}')))
    expect(select).toContain('EVENT_CATEGORIES.map')
    expect(select).not.toContain('<option>MEMORY</option>')
    expect(select).not.toContain('<option>STATE</option>')
  })

  it('EVENT_CATEGORIES is exactly the categories live operation emits', () => {
    expect([...EVENT_CATEGORIES]).toEqual(['MOVEMENT', 'SOCIAL', 'GOAL', 'SYSTEM'])
    const e = new SimEngine(42); const acc = { v: 0 }
    const seen = new Set<string>()
    for (let i = 0; i < 20000; i++) {
      e.step(1, acc)
      for (const ev of e.events) seen.add(ev.category)
    }
    // SYSTEM only fires when an agent joins.
    e.addAgent({ name: 'Probe', role: 'Student', personality: { sociability: 50, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'park', energy: 80, mood: 70 })
    for (const ev of e.events) seen.add(ev.category)
    // No emitted category lacks a filter option, and no option is dead.
    for (const c of seen) expect(EVENT_CATEGORIES).toContain(c)
    for (const c of EVENT_CATEGORIES) expect(seen.has(c)).toBe(true)
  }, 120000)

  it('restore drops an event whose category live operation never emits', () => {
    const e = new SimEngine(42); const acc = { v: 0 }
    for (let i = 0; i < 2000; i++) e.step(1, acc)
    const snap = JSON.parse(JSON.stringify(e.snapshot()))
    const forged = { ...snap.events[0], id: 'ev-forged', category: 'MEMORY', message: 'Forged memory event.' }
    snap.events.unshift(forged)
    const e2 = new SimEngine(1)
    e2.restore(snap)
    expect(e2.events.some(ev => ev.id === 'ev-forged')).toBe(false)
    expect(e2.events.length).toBeGreaterThan(0)
    for (const ev of e2.events) expect(EVENT_CATEGORIES).toContain(ev.category)
  })
})
