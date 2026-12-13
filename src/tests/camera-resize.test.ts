import { describe, it, expect } from 'vitest'

// NOTE: PhaserScene.ts cannot be imported in node (Phaser needs window),
// so this checks the actual scene source, as camera-zoom.test.ts does
// for the wheel handler. The e2e suite covers Phaser at runtime.
describe('camera resize', () => {
  it('resize re-centres on the world point that was centred before it', async () => {
    // Regression: the resize handler only called setViewport, which
    // preserves scroll — the view stayed anchored to the pane's
    // top-left corner. Collapsing the registry panel widened the city
    // pane (736 -> 957px in a 1400px window) and left the fitted city
    // ~70px left of centre with all the extra space on the right;
    // shrinking the window cropped the city from the right and bottom
    // instead of around the point being looked at. The handler must
    // capture the centre (scroll + half the OLD viewport) and
    // centerOn it after setViewport. The old size must come from the
    // event's previousWidth/previousHeight: Phaser's CameraManager
    // resize listener runs before the scene's and has already
    // setSize'd the camera to the new size, so cam.width at handler
    // time is the NEW width and capturing from it is a no-op.
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'city', 'PhaserScene.ts'), 'utf8')
    const handler = src.slice(src.indexOf("this.scale.on('resize'"))
    const capture = handler.indexOf('cam.scrollX + previousWidth / 2')
    const viewport = handler.indexOf('cam.setViewport(0, 0, this.scale.width, this.scale.height)')
    const recentre = handler.indexOf('cam.centerOn(cx, cy)')
    expect(capture).toBeGreaterThanOrEqual(0)
    expect(handler).toContain('cam.scrollY + previousHeight / 2')
    expect(handler).not.toContain('cam.scrollX + cam.width / 2')
    // Order matters: capturing after setViewport would read the new
    // size and preserve the top-left anchor instead of the centre,
    // and centerOn before setViewport would centre for the old size.
    expect(capture).toBeLessThan(viewport)
    expect(viewport).toBeLessThan(recentre)
    // The arithmetic the handler performs, on the measured pane sizes:
    // fitted centre 576 in a 736px pane, pane widens to 957px.
    const scroll = 576 - 736 / 2
    const cx = scroll + 736 / 2
    const newScroll = cx - 957 / 2
    expect(newScroll + 957 / 2).toBe(576)
    // The old handler kept scroll, moving the centred world point to
    // 576 + (957 - 736) / 2 — off centre by half the size change.
    expect(scroll + 957 / 2).not.toBe(576)
  })
})
