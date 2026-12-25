import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

// Regression: the Event Console silently showed only the newest
// 50/150/300 matching events (its density slice) with nothing saying
// more matched. After 6,000 sim-minutes on seed 42 the log holds 591
// events and a MOVEMENT category filter alone matches 247 of them, so
// at the default density 97 matching rows were hidden and the list
// looked complete; even at high density the unfiltered console hid
// 291 of 591. The Event Log view behind the console lists every
// event but has no search or category filter, so the hidden matches
// of a filtered console were not reachable as a list anywhere. The
// console now counts matches before slicing and says how many of how
// many it is showing, the way the Memories view discloses its cap.
// NOTE: App.tsx cannot be rendered in node (no DOM test env
// installed), so the display wiring is checked in source, as
// memory-list-truncation does; the engine check pins the premise
// that matches outgrow every density slice in ordinary play.
describe('Event Console discloses its density slice', () => {
  it('event matches outgrow the density slices in ordinary play', () => {
    const e = new SimEngine(42); const acc = { v: 0 }
    for (let i = 0; i < 6000; i++) e.step(1, acc)
    // Even the high-density slice (300) hides rows unfiltered...
    expect(e.events.length).toBeGreaterThan(300)
    // ...and one category alone overflows the default slice (150),
    // so a filtered console hides matches too.
    expect(e.events.filter(ev => ev.category === 'MOVEMENT').length).toBeGreaterThan(150)
  }, 120000)

  it('the console counts matches before slicing and renders the count', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    // Matches are computed whole; the density cap applies to rows only.
    expect(app).toMatch(/const consoleMatches = useMemo\(\(\) => engine\.events\.filter/)
    expect(app).toContain("const consoleEvents = consoleMatches.slice(0, ui.consoleDensity === 'low' ? 50 : ui.consoleDensity === 'high' ? 300 : 150)")
    // The disclosure renders exactly when rows were hidden, naming both counts.
    expect(app).toContain('{consoleMatches.length > consoleEvents.length && <p className="text-gray-400">Showing the newest {consoleEvents.length} of {consoleMatches.length} events — narrow the search/filter to see older ones.</p>}')
  })
})
