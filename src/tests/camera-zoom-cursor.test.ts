import { describe, it, expect } from 'vitest'

// NOTE: PhaserScene.ts cannot be imported in node (Phaser needs window),
// so this checks the actual scene source, as camera-pan.test.ts does
// for the pan fix, and verifies the zoom-around-pointer invariant
// numerically with Phaser's camera math. The e2e suite covers Phaser
// at runtime.
describe('camera zoom to cursor', () => {
  it('wheel zoom keeps the world point under the pointer under the pointer', async () => {
    // Regression: Phaser zooms around the viewport centre (midPoint
    // is scroll + half viewport, zoom-independent), but the wheel
    // handler only called setZoom, leaving scroll unchanged — so
    // only the centre tile stayed fixed and every off-centre tile
    // slid away from the cursor. Zooming in on the cafe from the
    // fitted view (960x560, zoom 0.8, cafe entrance at screen
    // (480,152)) slid it 16px up per notch, and at full zoom it sat
    // at screen y -120 — off the top of the screen entirely, with
    // the cursor still at 152: the building the user was zooming
    // into vanished. The world point under the pointer is
    // scroll + half viewport + (pointer - centre) / zoom, so the
    // handler must shift scroll by (pointer - centre) *
    // (1/z0 - 1/z1) alongside setZoom, the same glue the drag-pan
    // fix gives the grabbed tile.
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'city', 'PhaserScene.ts'), 'utf8')
    const wheel = src.slice(src.indexOf("this.input.on('wheel'"), src.indexOf("this.input.on('pointermove'"))
    expect(wheel).toMatch(/const z0 = cam\.zoom, z1 = Phaser\.Math\.Clamp\(z0 - dy \* 0\.001, 0\.4, 2\.5\); cam\.scrollX \+= \(p\.x - cam\.x - cam\.width \/ 2\) \* \(1 \/ z0 - 1 \/ z1\); cam\.scrollY \+= \(p\.y - cam\.y - cam\.height \/ 2\) \* \(1 \/ z0 - 1 \/ z1\); cam\.setZoom\(z1\)/)
    // The setZoom-only form must be gone, not just shadowed by a second handler.
    expect(wheel).not.toMatch(/cam\.setZoom\(Phaser\.Math\.Clamp/)
    // Numeric invariant with Phaser's camera math (rotation 0):
    // world = scroll + halfViewport + (pointer - centre) / zoom.
    const W = 960, H = 560
    const clamp = (v: number) => Math.max(0.4, Math.min(2.5, v))
    const run = (px: number, py: number, dys: number[]) => {
      let scrollX = 576 - W / 2, scrollY = 384 - H / 2, zoom = 0.8
      const worldAt = () => ({ x: scrollX + W / 2 + (px - W / 2) / zoom, y: scrollY + H / 2 + (py - H / 2) / zoom })
      const before = worldAt()
      for (const dy of dys) {
        const z0 = zoom, z1 = clamp(z0 - dy * 0.001)
        scrollX += (px - W / 2) * (1 / z0 - 1 / z1); scrollY += (py - H / 2) * (1 / z0 - 1 / z1); zoom = z1
        const after = worldAt()
        expect(after.x).toBeCloseTo(before.x, 9); expect(after.y).toBeCloseTo(before.y, 9)
      }
      return { scrollX, scrollY, zoom }
    }
    // Cafe entrance under the cursor stays under it through zoom-in
    // to the ceiling and back out to the floor.
    run(480, 152, [-100, -500, -1700, 300, 2000, -50])
    // Corner pointer, mixed directions.
    run(40, 520, [-900, 400, -2000, 5000])
    // Pointer at the centre: zoom is centre-fixed, scroll untouched.
    const centred = run(W / 2, H / 2, [-500, 200])
    expect(centred.scrollX).toBe(576 - W / 2); expect(centred.scrollY).toBe(384 - H / 2)
    // Zooming out at the floor changes neither zoom nor scroll.
    const floored = run(480, 152, [5000])
    expect(floored.zoom).toBe(0.4)
    const atFloor = run(480, 152, [5000, 500])
    expect(atFloor.scrollX).toBeCloseTo(floored.scrollX, 9); expect(atFloor.scrollY).toBeCloseTo(floored.scrollY, 9)
  })
})
