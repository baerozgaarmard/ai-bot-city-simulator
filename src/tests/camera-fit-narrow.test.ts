import { describe, it, expect } from 'vitest'

// NOTE: PhaserScene.ts cannot be imported in node (Phaser needs window),
// so this checks the actual scene source, as camera-zoom.test.ts does,
// and verifies the fit arithmetic numerically. The e2e suite covers
// Phaser at runtime.
describe('camera fit on narrow panes', () => {
  it('fitView can actually fit the district on a phone pane', async () => {
    // Regression: fitView clamped the fitted zoom to a 0.4 floor, but
    // fitting the 1180px-wide district into a narrow pane needs less
    // than that — a fresh 390px phone (panels collapsed) leaves a
    // ~264px city pane, needing zoom 264/1180 = 0.22, and both panels
    // open on a 1024px window leaves ~360px, needing 0.31. At the 0.4
    // floor the visible world was only pane/0.4 wide (660px on the
    // phone, centred on 576), so the shop and residential district in
    // the west and the restaurant in the east were cropped off screen
    // at load — and the wheel clamp shared the 0.4 floor, so the user
    // could not zoom out to the fitted view either: on a phone the
    // whole district was unreachable at any zoom. The floor must sit
    // below the zoom these panes need, in fitView and the wheel alike.
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'city', 'PhaserScene.ts'), 'utf8')
    const fit = src.match(/const z = Math\.min\(this\.scale\.width \/ (\d+), this\.scale\.height \/ (\d+)\)\s+this\.cameras\.main\.setZoom\(Math\.max\(([\d.]+), Math\.min\(([\d.]+), z\)\)\)/)
    const wheel = src.match(/this\.input\.on\('wheel'[\s\S]*?Phaser\.Math\.Clamp\((?:cam\.zoom|z0) - dy \* 0\.001, ([\d.]+), ([\d.]+)\)/)
    expect(fit).not.toBeNull(); expect(wheel).not.toBeNull()
    const worldW = Number(fit![1]), floor = Number(fit![3]), ceil = Number(fit![4])
    expect(Number(wheel![1])).toBe(floor)
    // Phone pane (390px window, panels collapsed) and laptop pane
    // (1024px window, both panels open): the fitted zoom must be the
    // fit itself, not the floor, and the whole district width must be
    // visible at that zoom.
    for (const paneW of [264, 360]) {
      const needed = paneW / worldW
      const fitted = Math.max(floor, Math.min(ceil, needed))
      expect(fitted).toBeCloseTo(needed, 9)
      expect(paneW / fitted).toBeGreaterThanOrEqual(worldW)
    }
  })
})
