import { describe, it, expect } from 'vitest'

// NOTE: PhaserScene.ts cannot be imported in node (Phaser needs window),
// so this checks the actual scene source, as camera-pan.test.ts does
// for the pan fix, and verifies the drag-start invariant numerically.
// The e2e suite covers Phaser at runtime.
describe('camera drag threshold', () => {
  it('click drift does not start a drag, drop follow, or leave the cursor grabbing', async () => {
    // Regression: the drag started on the first pointermove with the
    // button down, so the 1-3px of drift in an ordinary click started
    // a "drag" — followId cleared and the camera nudged by the drift,
    // so clicking a sprite to select it silently dropped the follow
    // the user was watching. The cursor had the same lifecycle bug:
    // pointerdown set 'grabbing' and nothing ever reset it, so after
    // the first click anywhere the canvas cursor stayed a closed
    // hand forever. The press point is now recorded on pointerdown,
    // the drag starts only once the pointer travels more than 4px
    // from it (with `last` at the crossing point, so the map does not
    // jump by the threshold), 'grabbing' shows only while a drag is
    // moving the map, and pointerup / pointerupoutside end the drag
    // and restore 'grab'.
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'city', 'PhaserScene.ts'), 'utf8')
    const drag = src.slice(src.indexOf('let dragging'), src.indexOf("this.scale.on('resize'"))
    // Press records the origin; it must not claim a drag (or the
    // grabbing cursor) by itself.
    expect(drag).toMatch(/this\.input\.on\('pointerdown', \(p: Phaser\.Input\.Pointer\) => \{ if \(p\.button === 0\) downAt = \{ x: p\.x, y: p\.y \} \}\)/)
    // The threshold guard stands before the drag start that clears
    // follow — drift under it returns without touching followId.
    const guard = drag.indexOf('Math.hypot(p.x - downAt.x, p.y - downAt.y) <= 4')
    const start = drag.indexOf('dragging = true; this.followId = null;')
    expect(guard).toBeGreaterThan(-1); expect(start).toBeGreaterThan(guard)
    // 'grabbing' is set only at drag start; releasing ends the drag
    // and restores 'grab', on- and off-canvas.
    expect(drag).toMatch(/last = \{ x: p\.x, y: p\.y \}; this\.input\.setDefaultCursor\('grabbing'\)/)
    expect(drag).toMatch(/const endDrag = \(\) => \{ dragging = false; downAt = null; last = null; this\.pendingSelect = null; this\.input\.setDefaultCursor\('grab'\) \}/)
    // pointerup also settles a pending sprite selection (only when
    // no drag started — see sprite-drag-select.test.ts), then ends
    // the drag exactly as before.
    expect(drag).toMatch(/this\.input\.on\('pointerup', \(p: Phaser\.Input\.Pointer\) => \{ if \(p\.button !== 0\) return; if \(!dragging && !p\.wasCanceled && this\.pendingSelect && engine\.agents\.some\(a => a\.id === this\.pendingSelect\)\) useUI\.getState\(\)\.select\(this\.pendingSelect\); endDrag\(\) \}\)/)
    expect(drag).toMatch(/this\.input\.on\('pointerupoutside', \(p: Phaser\.Input\.Pointer\) => \{ if \(p\.button === 0\) endDrag\(\) \}\)/)
    expect(drag).toMatch(/this\.input\.setDefaultCursor\('grab'\)/)
    // The old unconditional forms must be gone, not shadowed.
    expect(src).not.toMatch(/if \(p\.button === 0\) this\.input\.setDefaultCursor\('grabbing'\)/)
    expect(drag).not.toMatch(/if \(!dragging\) \{ dragging = true;/)
    // Numeric invariant, simulating the handler's state machine with
    // the threshold parsed from the source above.
    const threshold = Number(drag.match(/Math\.hypot\(p\.x - downAt\.x, p\.y - downAt\.y\) <= (\d+)/)![1])
    const zoom = 0.8
    const run = (moves: [number, number][]) => {
      let dragging = false, followId: string | null = 'mia', cursor = 'grab'
      let scrollX = 0, scrollY = 0
      let last: { x: number; y: number } | null = null
      const downAt = { x: 400, y: 300 }
      for (const [x, y] of moves) {
        if (!dragging) {
          if (Math.hypot(x - downAt.x, y - downAt.y) <= threshold) continue
          dragging = true; followId = null; last = { x, y }; cursor = 'grabbing'; continue
        }
        if (last) { scrollX -= (x - last.x) / zoom; scrollY -= (y - last.y) / zoom; last = { x, y } }
      }
      return { dragging, followId, cursor, scrollX, scrollY }
    }
    // A click with 3px of drift: no drag, follow kept, camera still.
    const click = run([[401, 300], [402, 301], [403, 301]])
    expect(click.dragging).toBe(false); expect(click.followId).toBe('mia')
    expect(click.scrollX).toBe(0); expect(click.scrollY).toBe(0); expect(click.cursor).toBe('grab')
    // Exactly at the threshold is still a click; 1px past it drags.
    expect(run([[404, 300]]).dragging).toBe(false)
    expect(run([[405, 300]]).dragging).toBe(true)
    // A real drag: follow drops at the crossing, the map does not
    // jump by the threshold distance, then tracks the pointer.
    const dragRun = run([[402, 301], [410, 300], [430, 310]])
    expect(dragRun.dragging).toBe(true); expect(dragRun.followId).toBeNull(); expect(dragRun.cursor).toBe('grabbing')
    expect(dragRun.scrollX).toBeCloseTo(-20 / zoom, 9); expect(dragRun.scrollY).toBeCloseTo(-10 / zoom, 9)
    // Crossing alone moves nothing: `last` starts at the crossing.
    const crossing = run([[410, 300]])
    expect(crossing.scrollX).toBe(0); expect(crossing.scrollY).toBe(0)
  })
})
