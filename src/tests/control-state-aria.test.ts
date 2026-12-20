import { describe, it, expect } from 'vitest'

// NOTE: App.tsx cannot be rendered in node, so this checks the actual
// App source, as the other dialog tests do, against behaviour measured
// in a browser probe.
describe('pause, speed and current view expose their state to assistive tech', () => {
  it('state is not conveyed by icon and colour alone', async () => {
    // Regression: the three stateful control groups in the shell
    // showed their state only visually — the pause button swapped
    // its icon under a static "Pause or resume" label, the active
    // speed was the emerald one, and the current view was the
    // emerald nav icon — so a screen-reader user could not tell
    // whether the sim was paused, which speed was running, or
    // which view was open. Measured in a browser probe: after
    // pausing, picking 4x and switching to Agents, the
    // accessibility tree still read button "Pause or resume",
    // plain buttons "1x".."8x" with no pressed state, and nav
    // buttons with no current marker; only the classes and the
    // icon had changed. The pause label now names the action it
    // will take, the speed buttons carry aria-pressed, and the
    // nav button for the open view carries aria-current (with an
    // explicit aria-label, since the icon button's name otherwise
    // rests on the title tooltip alone).
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    expect(app).toMatch(/aria-label=\{ui\.paused \? 'Resume simulation' : 'Pause simulation'\}/)
    expect(app).not.toMatch(/aria-label="Pause or resume"/)
    expect(app).toMatch(/aria-pressed=\{ui\.speed === s\}/)
    expect(app).toMatch(/title=\{v\.label\} aria-label=\{v\.label\} aria-current=\{ui\.view === v\.id \? 'page' : undefined\}/)
  })
})
