import { describe, it, expect } from 'vitest'

// Regression: Save overwrote the single saved world with no
// confirmation, so clicking Save by mistake — it sits beside Load,
// the button a user reaches for to restore that save — silently
// destroyed the previous save, and the only dialog was the "World
// saved" alert after the fact. Load, the mirror action that discards
// the live world, already asks first. Measured in a browser probe at
// 1400x900: saved the 24-agent baseline, added a 25th agent, clicked
// Save again and dismissed every dialog it showed; the sole dialog
// was the after-the-fact alert and Load then brought back 25 agents
// — the baseline save was gone.
describe('save overwrite confirmation', () => {
  it('doSave confirms before overwriting an existing save', async () => {
    // App.tsx cannot be rendered in node, so pin the doSave source
    // the way the load-confirm test does; the browser probe verifies
    // the behaviour end to end (dismissing the confirm keeps the
    // previous save, accepting it overwrites).
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const save = app.slice(app.indexOf('const doSave'), app.indexOf('// Load must reset'))
    // The confirm names the loss, and a dismissed confirm returns
    // before saveWorld can overwrite anything.
    expect(save).toMatch(/if \(existing && !window\.confirm\('Overwrite the saved world\? The previous save will be discarded\.'\)\) return/)
    // It asks only once a readable save is known to exist (no
    // pointless confirm on a first save), and before the write.
    expect(save.indexOf('loadWorld()')).toBeLessThan(save.indexOf('window.confirm'))
    expect(save.indexOf('window.confirm')).toBeLessThan(save.indexOf('saveWorld('))
  })
})
