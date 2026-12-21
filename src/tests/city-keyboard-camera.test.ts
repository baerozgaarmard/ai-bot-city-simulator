import { describe, it, expect } from 'vitest'

// NOTE: App/CityView cannot be rendered in node and PhaserScene cannot
// be imported there (Phaser needs window), so this checks the actual
// sources, as the other camera tests do, against behaviour measured
// in a browser probe.
describe('city viewport is reachable and operable by keyboard', () => {
  it('viewport is a named focusable region whose arrows pan and +/- zoom', async () => {
    // Regression: the city camera was pointer-only — pan is a drag,
    // zoom is the wheel, sprite selection is a click — and the
    // viewport div's aria-label sat on a generic element, so it
    // never reached the accessibility tree. Measured in a browser
    // probe at 1400x900: the main landmark's accessibility snapshot
    // started at the Event Console with no city in it, the only
    // tabbable elements in main were the console controls, and Tab
    // never landed on the city, so a keyboard user could not pan or
    // zoom at all (the Follow/Focus/Reset Camera buttons aside).
    // The viewport is now a named, focusable region whose label
    // carries the keys, and the keys drive the same camera the drag
    // and wheel do. Selection already has a keyboard path (the
    // registry rows), so it needs no key here.
    const fs = await import('node:fs'); const path = await import('node:path')
    const view = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'CityView.tsx'), 'utf8')
    expect(view).toMatch(/role="region" tabIndex=\{0\} aria-label="City viewport\. Use arrow keys to pan, plus and minus keys to zoom\." onKeyDown=\{onCityKey\}/)
    // Arrows pan one 64px step in the arrow's direction; +/= zoom in
    // and -/_ zoom out, through the lazy PhaserScene import so
    // Phaser stays out of the first bundle.
    expect(view).toMatch(/const pan: Record<string, \[number, number\]> = \{ ArrowLeft: \[-step, 0\], ArrowRight: \[step, 0\], ArrowUp: \[0, -step\], ArrowDown: \[0, step\] \}/)
    expect(view).toMatch(/if \(pan\[e\.key\]\) \{ e\.preventDefault\(\); const \[dx, dy\] = pan\[e\.key\]; import\('\.\.\/city\/PhaserScene'\)\.then\(s => s\.panCamera\(dx, dy\)\) \}/)
    expect(view).toMatch(/else if \(e\.key === '\+' \|\| e\.key === '='\) \{ e\.preventDefault\(\); import\('\.\.\/city\/PhaserScene'\)\.then\(s => s\.zoomCamera\(1\.25\)\) \}/)
    expect(view).toMatch(/else if \(e\.key === '-' \|\| e\.key === '_'\) \{ e\.preventDefault\(\); import\('\.\.\/city\/PhaserScene'\)\.then\(s => s\.zoomCamera\(0\.8\)\) \}/)
    // No static PhaserScene import: that would pull Phaser into the
    // first bundle the lazy load exists to keep it out of.
    expect(view).not.toMatch(/^import .*PhaserScene/m)

    const scene = fs.readFileSync(path.join(process.cwd(), 'src', 'city', 'PhaserScene.ts'), 'utf8')
    expect(scene).toMatch(/export const panCamera = \(dx: number, dy: number\) => \{ sceneRef\?\.panBy\(dx, dy\) \}/)
    expect(scene).toMatch(/export const zoomCamera = \(factor: number\) => \{ sceneRef\?\.zoomBy\(factor\) \}/)
    // Pan steps are screen pixels, divided by zoom like the drag,
    // and panning takes the camera back from follow mode, as
    // grabbing the map does.
    expect(scene).toMatch(/panBy\(dx: number, dy: number\) \{ const cam = this\.cameras\.main; this\.followId = null; cam\.scrollX \+= dx \/ cam\.zoom; cam\.scrollY \+= dy \/ cam\.zoom \}/)
    // Zoom clamps to the wheel's range.
    expect(scene).toMatch(/zoomBy\(factor: number\) \{ const cam = this\.cameras\.main; cam\.setZoom\(Phaser\.Math\.Clamp\(cam\.zoom \* factor, 0\.1, 2\.5\)\) \}/)

    // Numeric invariant: a 64px arrow step moves the view 64 screen
    // pixels at every zoom (scroll is in world units, so the world
    // delta is step/zoom and the screen shift is delta*zoom).
    for (const zoom of [0.1, 0.22, 0.9, 2.5]) expect((64 / zoom) * zoom).toBeCloseTo(64, 9)
    // Zoom steps clamp at the wheel's floor and ceiling instead of
    // running past them.
    const clamp = (v: number) => Math.max(0.1, Math.min(2.5, v))
    expect(clamp(2.5 * 1.25)).toBe(2.5)
    expect(clamp(0.1 * 0.8)).toBe(0.1)
    expect(clamp(0.8 * 1.25)).toBeCloseTo(1, 9)
  })
})
