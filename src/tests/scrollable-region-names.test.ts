import { describe, it, expect } from 'vitest'

// Regression: the two scrollable lists with no focusable descendant —
// the Event Console's event list and the alternate-view pane in the
// Agents and Event Log views (plain rows, unlike Locations' Focus
// buttons, Memories' search box and Settings' controls) — were plain
// overflow-auto divs. Chrome makes an overflowing scroll region with
// no focusable descendant a Tab stop so keyboard users can scroll it,
// but as generic divs they had no role and no accessible name and did
// not appear in the accessibility tree at all: tabbing at 1400x900
// landed on an unnamed box around the console list, and in the Event
// Log view (pane scrollHeight 2972 against 663 visible with a full
// log) on a second unnamed box around the whole pane, so a
// screen-reader user heard nothing naming what they were about to
// scroll. Both are now named, explicitly focusable regions — the
// pane only in the two list views, so Locations/Memories/Settings
// gain no extra Tab stop or landmark, and its label mirrors the
// view's heading the way the panels' landmark names mirror theirs.
// NOTE: App.tsx cannot be rendered in node (no DOM test env), so the
// wiring is checked in source, as the other layout tests do.
describe('scrollable lists are named regions', () => {
  it('the console event list is a named, focusable region', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    expect(app).toContain('<div className="flex-1 min-h-16 overflow-auto px-3 py-1 font-mono text-xs" tabIndex={0} role="region" aria-label="Event list">')
  })

  it('the alternate-view pane is a named region only in the list views', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    expect(app).toContain("const listView = ['Agents', 'Event Log'].includes(ui.view)")
    expect(app).toContain('<div className="absolute inset-0 overflow-auto p-4" tabIndex={listView ? 0 : undefined} role={listView ? \'region\' : undefined} aria-label={listView ? ui.view : undefined}>')
  })
})
