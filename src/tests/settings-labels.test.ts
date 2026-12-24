import { describe, it, expect } from 'vitest'

// Regression: two Settings labels named surfaces they do not control.
// "Thought labels" toggled the second line of the canvas name label,
// which prints the agent's state ("Alice\nWalking") — the thought is
// only ever in the inspector, so unchecking it hid the state while
// the thought stayed exactly where it was. "Event-log density"
// sliced the Event Console's rows (50/150/300 in a browser probe at
// 1400x900) while the Event Log view kept listing every event (204
// rows at both low and high), so the setting looked broken from the
// view it named. Both labels (and the state fields behind them) now
// name what they actually control: state labels and console density.
// NOTE: App.tsx cannot be rendered in node (no DOM test env
// installed), so the wiring is checked in source, as
// empty-list-states does.
describe('Settings labels name what they control', () => {
  it('the label toggle is state, not thought, and density is the console, not the Event Log', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const read = (f: string) => fs.readFileSync(path.join(process.cwd(), 'src', f), 'utf8')
    const app = read('App.tsx'); const scene = read('city/PhaserScene.ts'); const store = read('stores/store.ts')
    // Premise: the canvas label's second line is the state, never the thought.
    expect(scene).toContain('ui.showStateLabels ? `${labelName(a.name)}\\n${a.state}')
    expect(scene).not.toContain('a.thought')
    expect(app).toContain('checked={ui.showStateLabels}')
    expect(app).toContain('State labels</label>')
    expect(app).not.toContain('> Thought labels<')
    // Premise: the density slice caps the console rows; the Event Log
    // view's rows are the full filtered log with no slice.
    expect(app).toMatch(/const consoleEvents = useMemo\(\(\) => engine\.events\.filter\(.*\.slice\(0, ui\.consoleDensity === 'low' \? 50 : ui\.consoleDensity === 'high' \? 300 : 150\)/)
    expect(app).toContain('const logEvents = useMemo(() => engine.events.filter(e => !ui.clearedEvents.has(e.id)), [ui.tick, ui.rev, ui.clearedEvents])')
    expect(app).toContain('Event console density <select')
    expect(app).not.toContain('>Event-log density <')
    // The old field names are gone everywhere, so the mislabels cannot creep back.
    for (const src of [app, scene, store]) {
      expect(src).not.toContain('showThoughts')
      expect(src).not.toContain('logDensity')
    }
  })
})
