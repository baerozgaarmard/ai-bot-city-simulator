import { describe, it, expect } from 'vitest'

// NOTE: PhaserScene.ts cannot be imported in node (Phaser needs window),
// so this checks the actual scene source, as frame-delta.test.ts does
// for the delta clamp. The e2e suite covers Phaser at runtime.
describe('follow camera', () => {
  it('dragging the map ends follow mode instead of fighting it', async () => {
    // Regression: update() re-centred the camera on the followed agent
    // every frame while followId was set, and nothing in the city view
    // cleared it — so after "Follow in City" a drag adjusted the
    // scroll and the next frame centred it away again. Panning was
    // dead input; the only escapes were Reset Camera in Settings or
    // focusing a location. Grabbing the map now takes the camera
    // back: the drag start clears followId. A plain click never
    // starts a drag (the drag starts only past a 4px travel
    // threshold — see camera-drag-threshold.test.ts), so clicking a
    // sprite to select it keeps the follow.
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'city', 'PhaserScene.ts'), 'utf8')
    const drag = src.slice(src.indexOf("this.input.on('pointermove'"))
    expect(drag).toMatch(/dragging = true; this\.followId = null; last = \{ x: p\.x, y: p\.y \}; this\.input\.setDefaultCursor\('grabbing'\)/)
  })
  it('a followed agent that leaves the world drops the follow', async () => {
    // Regression: loading a save replaces engine.agents wholesale, so
    // the followed id could name nobody. The follow block only
    // centred when the agent existed and kept the stale id otherwise,
    // so a later load bringing the id back silently resumed following
    // — the camera moved with no user action. A missing follow target
    // now clears followId; an existing one still centres every frame.
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'city', 'PhaserScene.ts'), 'utf8')
    const update = src.slice(src.indexOf('update(_time'))
    // Centres on the slot-offset sprite geometry (geomById), not the
    // bare tile centre — see follow-slot-offset.test.ts.
    expect(update).toMatch(/const g = geomById\.get\(this\.followId\); if \(!g\) this\.followId = null; else this\.cameras\.main\.centerOn\(g\.gx, g\.gy\)/)
  })
})
