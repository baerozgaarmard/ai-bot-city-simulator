import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

// Regression: the Memories view silently showed only the newest 200
// matching memories. The engine keeps up to 1000 (addMemory's cap)
// and passes 200 after ~4,000 sim-minutes on every seed probed
// (42/777/default: sim-minutes 4044/4087/3954), so from then on the
// view listed 200 rows with nothing saying the rest existed — while
// the registry Metrics read "Memories: 1000" — and a broad search
// (episodic alone matches 500 of a full store) looked complete when
// 300+ matches were hidden, with no fuller list anywhere to open
// (unlike the console, whose density slice has the Event Log view
// behind it). The view now keeps the 200-row render cap but says
// how many matches it is showing out of how many there are.
// NOTE: App.tsx cannot be rendered in node (no DOM test env
// installed), so the display wiring is checked in source, as
// empty-list-states does; the engine check pins the premise that
// the store outgrows the row cap in ordinary play.
describe('Memories view discloses its 200-row cap', () => {
  it('the memory store outgrows 200 in ordinary play', () => {
    const e = new SimEngine(42); const acc = { v: 0 }
    for (let i = 0; i < 20000; i++) e.step(1, acc)
    expect(e.memories.length).toBeGreaterThan(200)
    // Even one type alone overflows the cap, so a type search hides rows too.
    expect(e.memories.filter(m => m.type === 'episodic').length).toBeGreaterThan(200)
  }, 120000)

  it('the view counts matches before slicing and renders the count', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    // Matches are computed whole; the 200 cap applies to the rows only.
    expect(app).toMatch(/const memoryMatches = useMemo\(\(\) => engine\.memories\.filter/)
    expect(app).toContain('const memoryRows = memoryMatches.slice(0, 200)')
    // The disclosure renders exactly when rows were hidden, naming both counts.
    expect(app).toContain('{memoryMatches.length > memoryRows.length && <p className="text-sm text-gray-400 py-1">Showing the newest {memoryRows.length} of {memoryMatches.length} memories — search to narrow the list.</p>}')
  })
})
