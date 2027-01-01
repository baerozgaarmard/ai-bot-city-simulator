import { describe, it, expect } from 'vitest'

// Regression: Load replaced the live world with no confirmation, so
// clicking Load by mistake — it sits beside Save, the button a user
// reaches for to protect unsaved progress — silently discarded that
// progress, and the only dialog was the "World loaded." alert after
// the fact. Reset, the other header action that discards unsaved
// progress, asks first. Measured in a browser probe at 1400x900:
// saved the 24-agent baseline, added a 25th agent, clicked Load and
// dismissed every dialog it showed; the sole dialog was the
// after-the-fact alert and the added agent was gone (25 -> 24).
describe('load confirmation', () => {
  it('doLoad confirms before restore replaces the world', async () => {
    // App.tsx cannot be rendered in node, so pin the doLoad source
    // the way the other dialog tests do; the browser probe verifies
    // the behaviour end to end (dismissing the confirm keeps the
    // current world, accepting it loads the save).
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const load = app.slice(app.indexOf('const doLoad'), app.indexOf('const doReset'))
    // The confirm names the same loss Reset warns about, and a
    // dismissed confirm returns before restore() can run.
    expect(load).toMatch(/if \(!window\.confirm\('Load the saved world\? Unsaved progress will be discarded\.'\)\) return/)
    // It asks only once a save is known to exist (no pointless
    // confirm before the "No saved world found." alert) and before
    // the world is replaced.
    expect(load.indexOf("alert('No saved world found.')")).toBeLessThan(load.indexOf('window.confirm'))
    expect(load.indexOf('window.confirm')).toBeLessThan(load.indexOf('engine.restore(s)'))
  })
})
