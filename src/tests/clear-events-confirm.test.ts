import { describe, it, expect } from 'vitest'

// Regression: Clear discarded the whole event log with no
// confirmation, so clicking it by mistake — it sits beside
// Collapse, the button a user reaches for to hide the console —
// silently destroyed the log, with no dialog at all and no way
// back. Reset, Load and Save-overwrite, the other actions that
// discard something irreversibly, already ask first. Measured in
// a browser probe at 1400x900: with 60 events in the console,
// clicking Clear and dismissing every dialog it showed produced
// no dialog and left "No events to show."
describe('clear event log confirmation', () => {
  it('Clear confirms before discarding a non-empty log', async () => {
    // App.tsx cannot be rendered in node, so pin the Clear button
    // source the way the save-overwrite-confirm test does; the
    // browser probe verifies the behaviour end to end (dismissing
    // the confirm keeps the log, accepting it clears, and clearing
    // an already-empty log asks nothing).
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const clear = app.slice(app.indexOf('>Clear</button>') - 400, app.indexOf('>Clear</button>'))
    // The confirm names the loss, and a dismissed confirm returns
    // before clearEvents can discard anything.
    expect(clear).toMatch(/if \(logEvents\.length && !window\.confirm\('Clear the event log\? The cleared events will be discarded\.'\)\) return;/)
    // It asks only once a visible log is known to exist (no
    // pointless confirm on an empty log), and before the clear.
    expect(clear.indexOf('window.confirm')).toBeLessThan(clear.indexOf('engine.clearEvents()'))
  })
})
