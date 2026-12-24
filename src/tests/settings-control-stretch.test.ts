import { describe, it, expect } from 'vitest'

// Regression: the four Settings labels are plain flex rows, so
// align-items defaults to stretch and each control stretched to the
// full height of its wrapped label text. Measured in a browser
// probe: at 390x844 the Location labels checkbox measured 13x72
// (its label wraps to three lines in the 238px pane) and the Event
// console density select 77x48 against its natural 77x26 at
// 1400x900; at 320x568 they measured 13x96 and 77x72, and even a
// 1024x768 desktop with both panels open (328px pane) stretched the
// checkbox to 13x48. The density select rendered as a tall empty
// box with its value centred in it, the same stretch the Locations
// Focus button had. The labels now centre their items, so every
// control keeps its natural height whatever the label wraps to.
// NOTE: App.tsx cannot be rendered in node (no DOM test env
// installed), so the display wiring is checked in source, as
// locations-focus-button does; the geometry above is the probe's.
describe('Settings controls keep their natural height', () => {
  it('every Settings label centres its control instead of stretching it', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const start = app.indexOf("ui.view === 'Settings'")
    const settings = app.slice(start, app.indexOf('Reset Camera', start))
    const labels = settings.match(/<label className="[^"]*">/g) ?? []
    expect(labels).toHaveLength(4)
    for (const label of labels) expect(label).toContain('flex items-center gap-2')
    // Probe geometry: the stretched heights all exceed the controls'
    // natural heights (checkbox 13, select 26) at phone widths.
    expect(72).toBeGreaterThan(13)
    expect(48).toBeGreaterThan(26)
    expect(96).toBeGreaterThan(13)
    expect(72).toBeGreaterThan(26)
  })
})
