import { describe, it, expect } from 'vitest'

// NOTE: PhaserScene.ts cannot be imported in node (Phaser needs window),
// so this checks the actual scene source, as sprite-drag-select.test.ts
// does, and verifies the button gating numerically. The browser probe
// behind it: at 1400x900 with Alice selected, a right-click on Bob's
// name label selected Bob, and right- and middle-button drags panned
// the camera exactly like a left drag.
describe('primary pointer button', () => {
  it('only the primary button selects an agent or pans the camera', async () => {
    // Regression: every pointer handler ignored which button was
    // pressed, so a right-click on a sprite or its label recorded the
    // same pendingSelect a left-click does and the release selected
    // that agent (behind the context menu the right-click opens),
    // and a right- or middle-button drag started the same pan —
    // clearing a follow — as grabbing the map with the left button.
    // Touch and pen report button 0, so gating on it keeps them
    // working; the release handlers gate too, so releasing a second
    // button mid-left-drag neither selects early nor ends the pan.
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'city', 'PhaserScene.ts'), 'utf8')
    // Presses: the drag origin and both selection candidates are
    // recorded only for the primary button.
    expect(src).toMatch(/this\.input\.on\('pointerdown', \(p: Phaser\.Input\.Pointer\) => \{ if \(p\.button === 0\) downAt = \{ x: p\.x, y: p\.y \} \}\)/)
    expect(src).toMatch(/sprite\.on\('pointerdown', \(p: Phaser\.Input\.Pointer\) => \{ if \(p\.button === 0\) this\.pendingSelect = a\.id \}\)/)
    expect(src).toMatch(/label\.on\('pointerdown', \(p: Phaser\.Input\.Pointer\) => \{ if \(p\.button === 0\) this\.pendingSelect = a\.id \}\)/)
    // Releases: a non-primary release settles nothing and ends no drag.
    const drag = src.slice(src.indexOf('let dragging'), src.indexOf("this.scale.on('resize'"))
    expect(drag).toMatch(/this\.input\.on\('pointerup', \(p: Phaser\.Input\.Pointer\) => \{ if \(p\.button !== 0\) return; if \(!dragging && !p\.wasCanceled && this\.pendingSelect/)
    expect(drag).toMatch(/this\.input\.on\('pointerupoutside', \(p: Phaser\.Input\.Pointer\) => \{ if \(p\.button === 0\) endDrag\(\) \}\)/)
    // The ungated forms must be gone, not shadowed.
    expect(src).not.toMatch(/sprite\.on\('pointerdown', \(\) =>/)
    expect(src).not.toMatch(/label\.on\('pointerdown', \(\) =>/)
    expect(drag).not.toMatch(/this\.input\.on\('pointerupoutside', endDrag\)/)

    // State machine, mirroring the handlers: a press records the
    // candidate and drag origin only when primary, travel past the
    // 4px threshold pans, and only a primary release selects/ends.
    const run = (events: Array<[string, number, number, number]>) => {
      let dragging = false, pendingSelect: string | null = null, selected = 'alice', followId: string | null = 'alice'
      let downAt: { x: number; y: number } | null = null, scrollX = 0
      let last: { x: number; y: number } | null = null
      for (const [kind, button, x, y] of events) {
        if (kind === 'down') { if (button === 0) { downAt = { x, y }; pendingSelect = 'bob' } }
        else if (kind === 'move') {
          if (!downAt) continue
          if (!dragging) { if (Math.hypot(x - downAt.x, y - downAt.y) <= 4) continue; dragging = true; followId = null; last = { x, y }; continue }
          if (last) { scrollX -= x - last.x; last = { x, y } }
        } else if (kind === 'up') {
          if (button !== 0) continue
          if (!dragging && pendingSelect) selected = pendingSelect
          dragging = false; downAt = null; last = null; pendingSelect = null
        }
      }
      return { selected, dragging, pendingSelect, followId, scrollX }
    }
    // Left-click still selects; right- and middle-clicks select nobody.
    expect(run([['down', 0, 400, 300], ['up', 0, 400, 300]]).selected).toBe('bob')
    expect(run([['down', 2, 400, 300], ['up', 2, 400, 300]]).selected).toBe('alice')
    expect(run([['down', 1, 400, 300], ['up', 1, 400, 300]]).selected).toBe('alice')
    // Right- and middle-drags neither pan nor drop the follow.
    for (const button of [1, 2]) {
      const r = run([['down', button, 400, 300], ['move', button, 460, 330], ['move', button, 520, 360], ['up', button, 520, 360]])
      expect(r.scrollX).toBe(0); expect(r.followId).toBe('alice'); expect(r.selected).toBe('alice')
    }
    // Releasing a second button mid-left-press selects nothing early
    // and leaves the candidate for the primary release.
    const chord = run([['down', 0, 400, 300], ['down', 2, 400, 300], ['up', 2, 400, 300]])
    expect(chord.selected).toBe('alice'); expect(chord.pendingSelect).toBe('bob')
    expect(run([['down', 0, 400, 300], ['down', 2, 400, 300], ['up', 2, 400, 300], ['up', 0, 400, 300]]).selected).toBe('bob')
  })
})
