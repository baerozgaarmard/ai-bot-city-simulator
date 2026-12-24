import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

// Regression: every list surface except the registry and Relationships
// rendered a blank pane when it had nothing to show, measured in a
// browser probe at 1400x900. A fresh world has 0 memories, so the
// Memories view was a heading and a search box over empty space, and
// a search matching nothing looked exactly the same; the Event
// Console after Clear (or a no-match search) was its toolbar over an
// empty list, and the Event Log after Clear was a bare heading; the
// inspector's Recent Memories and Recent Actions were headings with
// nothing under them until the agent first talked or acted. The
// registry already says "No agents match this search/filter." and
// Relationships says "No relationships yet …" — the other lists now
// say so too instead of looking broken or still loading.
// NOTE: App.tsx cannot be rendered in node (no DOM test env), so the
// display wiring is checked in source, as clear-events-display does.
describe('empty lists say they are empty', () => {
  it('a fresh world really has no memories or recent actions to show', () => {
    const e = new SimEngine(42)
    expect(e.memories).toEqual([])
    expect(e.agents[0].recentActions).toEqual([])
    expect(e.agents[0].relationships).toEqual({})
  })

  it('Memories, Event Log, console and inspector render an empty message', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    // The rows are computed before the JSX so their length is known.
    expect(app).toMatch(/const memoryMatches = useMemo/)
    expect(app).toMatch(/const logEvents = useMemo/)
    expect(app).toContain("{memoryRows.length === 0 && <p className=\"text-sm text-gray-400 py-1\">{ui.memorySearch || ui.memoryOwnerId ? 'No memories match this search.' : 'No memories yet — agents form memories by talking in the park or cafe.'}</p>}")
    expect(app).toContain("{logEvents.length === 0 && <p className=\"text-sm text-gray-400 py-1\">No events to show.</p>}")
    expect(app).toContain("{consoleEvents.length === 0 && <p className=\"text-gray-400\">{ui.consoleSearch || ui.consoleCategory !== 'All' ? 'No events match this search/filter.' : 'No events to show.'}</p>}")
    expect(app).toContain("{recentMemories.length === 0 && <p className=\"text-sm text-gray-400\">No memories yet.</p>}")
    expect(app).toContain("{sel.recentActions.length === 0 && <p className=\"text-sm text-gray-400\">No actions yet.</p>}")
  })
})
