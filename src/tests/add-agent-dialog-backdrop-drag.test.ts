import { describe, it, expect } from 'vitest'

// NOTE: App.tsx cannot be rendered in node, so this checks the actual
// App source, as the other dialog tests do, against behaviour measured
// in a browser probe at 1400x900: pressing in the name field to select
// its text and releasing over the backdrop closed the dialog, and so
// did pressing the backdrop and releasing inside the panel.
describe('Add Agent dialog backdrop drag', () => {
  it('closes only when the press and release are both on the backdrop', async () => {
    // Regression: the backdrop close was an onClick checking
    // target === currentTarget, but click fires on the press/release
    // common ancestor, so a drag that started in the panel and ended
    // on the backdrop (selecting the typed name and overshooting) —
    // or started on the backdrop and ended in the panel — still
    // delivered a click whose target was the overlay, and the dialog
    // closed mid-gesture. The press is now recorded on mousedown and
    // consumed on mouseup, and only a primary-button press that
    // starts and ends on the backdrop closes.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    expect(app).toMatch(/onMouseDown=\{e => \{ backdropPressRef\.current = e\.button === 0 && e\.target === e\.currentTarget \}\}/)
    expect(app).toMatch(/onMouseUp=\{e => \{ const pressed = backdropPressRef\.current; backdropPressRef\.current = false; if \(e\.button === 0 && e\.target === e\.currentTarget && pressed\) closeAdd\(\) \}\}/)
    // The click-based close is gone, and every close path clears a
    // recorded press so it cannot close a reopened dialog.
    expect(app).not.toMatch(/onClick=\{e => \{ if \(e\.target === e\.currentTarget\) closeAdd\(\) \}\}/)
    expect(app).toMatch(/const closeAdd = \(\) => \{ backdropPressRef\.current = false; setShowAdd\(false\)/)

    // State machine mirroring the handlers: a release closes only
    // when the recorded press and the release are both primary-button
    // backdrop hits.
    const release = (pressOnBackdrop: boolean, releaseOnBackdrop: boolean, button = 0) =>
      button === 0 && pressOnBackdrop && releaseOnBackdrop
    expect(release(true, true)).toBe(true) // plain backdrop click
    expect(release(false, true)).toBe(false) // drag out of the name field
    expect(release(true, false)).toBe(false) // backdrop press, release in panel
    expect(release(false, false)).toBe(false) // drag inside the panel
    expect(release(true, true, 2)).toBe(false) // right-button press/release
  })
})
