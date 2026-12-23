import { describe, it, expect } from 'vitest'

// NOTE: App.tsx layout cannot be rendered in node, so this checks the
// actual App source, as the camera tests do, and verifies the fit
// arithmetic numerically. A browser probe at 1920x800 (panels
// collapsed) measured the geometry below.
describe('Reset Camera fits the city pane, not the hidden overlay', () => {
  it('the city pane keeps one geometry across views', async () => {
    // Regression: the city div was the flex-1 slot in City view but
    // `absolute inset-0` over the whole <main> in every other view,
    // so hiding it grew it by the event console's height (563 ->
    // 739px at 1920x800, panels collapsed) and Phaser's RESIZE mode
    // resized the canvas to match. Reset Camera lives in Settings,
    // so it always ran fitView against that taller hidden geometry:
    // zoom 0.9 (the cap) instead of the city pane's 563/700 = 0.804.
    // Back in City view the visible world was 563/0.9 = 626px tall
    // against the 700px district, cropping its north and south
    // corners — the one button meant to restore the fitted view
    // produced a cropped one on any wide, short window. The city
    // and the alternate views now share one relative flex-1 slot
    // above the console, both absolutely filling it, so the pane
    // Phaser measures is the city slot in every view.
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    // One relative slot above the console holds both layers.
    expect(src).toMatch(/<div className="relative flex-1 min-h-0">/)
    // The city layer fills that slot in both branches of the ternary:
    // no flex-1 city slot that becomes a full-main overlay when hidden.
    const city = src.match(/className=\{ui\.view === 'City' \? '([^']+)' : '([^']+)'\}><CityView \/>/)
    expect(city).not.toBeNull()
    expect(city![1]).toContain('absolute inset-0')
    expect(city![2]).toContain('absolute inset-0')
    expect(city![2]).toContain('invisible')
    // The alternate views fill the same slot instead of taking the
    // flex-1 space and pushing the city into an overlay.
    expect(src).toMatch(/ui\.view !== 'City' && \(\s*<div className="absolute inset-0 overflow-auto p-4" tabIndex=\{listView \? 0 : undefined\} role=\{listView \? 'region' : undefined\} aria-label=\{listView \? ui\.view : undefined\}>/)
    // Fit arithmetic for the probed window: the zoom Reset Camera
    // picks in Settings must show the whole 700px district height
    // in the 563px city pane it returns to.
    const cityH = 563, districtH = 700
    const fitted = Math.max(0.1, Math.min(0.9, Math.min(1715 / 1180, cityH / districtH)))
    expect(cityH / fitted).toBeGreaterThanOrEqual(districtH)
  })
})
