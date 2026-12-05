import { describe, it, expect } from 'vitest'

// NOTE: PhaserScene.ts cannot be imported in node (Phaser needs window),
// so this checks the actual scene source, as follow-camera.test.ts does
// for the follow fix. The e2e suite covers Phaser at runtime.
describe('camera pan', () => {
  it('drag panning divides the pointer delta by zoom so the map tracks the cursor', async () => {
    // Regression: camera scroll is in world units while pointer
    // movement is in screen pixels, but the drag handler subtracted
    // the raw pixel delta from scrollX/scrollY. The map therefore
    // moved delta * zoom screen pixels per drag — and fitView's zoom
    // is never 1 (0.4-0.9 to fit the district, up to 2.5 on the
    // wheel), so at the default view the city lagged the cursor by
    // 10-60% (a 200px drag moved it 85-180px) and at full zoom it
    // raced 2.5x ahead. The grabbed tile slid out from under the
    // pointer on every pan. Dividing by the camera zoom converts the
    // screen delta to world units and keeps the map glued to the
    // cursor.
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'city', 'PhaserScene.ts'), 'utf8')
    const drag = src.slice(src.indexOf("this.input.on('pointermove'"))
    expect(drag).toMatch(/const zoom = this\.cameras\.main\.zoom; this\.cameras\.main\.scrollX -= \(p\.x - last\.x\) \/ zoom; this\.cameras\.main\.scrollY -= \(p\.y - last\.y\) \/ zoom;/)
    // The un-divided form must be gone, not just shadowed by a second update.
    expect(drag).not.toMatch(/scrollX -= \(p\.x - last\.x\);/)
    expect(drag).not.toMatch(/scrollY -= \(p\.y - last\.y\);/)
  })
})
