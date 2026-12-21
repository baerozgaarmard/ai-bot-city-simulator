import { describe, it, expect } from 'vitest'

// NOTE: the focus ring is drawn by the browser, so this checks the
// stylesheet that decides its colour, against behaviour measured in
// a browser probe.
describe('keyboard focus ring is visible on the dark UI', () => {
  it('declares color-scheme: dark so the UA focus outline is light', async () => {
    // Regression: the app is dark-only (body background #0a0a0b) but
    // never declared a color scheme, so Chromium drew its
    // light-scheme focus outline — measured in a browser probe at
    // 1400x900 as `auto 1px rgb(16, 16, 16)` on the Pause button,
    // the search box, the nav buttons and the city viewport alike,
    // i.e. a near-black ring on a near-black background (~1:1
    // contrast). Keyboard focus was invisible everywhere, including
    // where the panel-toggle and view-switch focus rescues land it.
    // Declaring color-scheme: dark flips the same UA outline to
    // rgb(238, 238, 238) in the probe (and renders native
    // scrollbars and form controls dark to match).
    const fs = await import('node:fs'); const path = await import('node:path')
    const css = fs.readFileSync(path.join(process.cwd(), 'src', 'index.css'), 'utf8')
    expect(css).toMatch(/:root\s*\{[^}]*color-scheme:\s*dark/)
    // Nothing may remove the ring the declaration makes visible.
    expect(css).not.toMatch(/outline:\s*(none|0)\b/)
  })
})
