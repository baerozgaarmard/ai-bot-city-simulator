import { describe, it, expect } from 'vitest'

// NOTE: PhaserScene.ts cannot be imported in node (Phaser needs window),
// so this checks the actual scene source, as camera-drag-threshold.test.ts
// does, and verifies the press/drag/release state machine numerically.
// The e2e suite covers Phaser at runtime.
describe('sprite drag select', () => {
  it('a pan drag starting on a sprite does not select it; only a click does', async () => {
    // Regression: the sprite's pointerdown selected the agent
    // immediately, so grabbing the map to pan it — starting the drag
    // on an agent, as most grabs in a crowded district do — also
    // switched the inspector to that agent. Measured in a browser
    // probe: with Alice selected, a drag starting on Ian's sprite
    // panned the camera (scroll 268,125 -> -61,-2) and left Ian
    // selected, exactly as a plain click on him did. The drag
    // threshold already distinguishes a click from a drag for the
    // follow camera; selection now uses the same distinction: the
    // press only records the candidate, and pointerup selects it
    // only when no drag started. Releasing off-canvas selects
    // nothing, and a candidate whose agent left the world mid-press
    // (a load) is dropped instead of selecting a stale id.
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'city', 'PhaserScene.ts'), 'utf8')
    // The press records the candidate; it must not select by itself.
    expect(src).toMatch(/sprite\.on\('pointerdown', \(p: Phaser\.Input\.Pointer\) => \{ if \(p\.button === 0\) this\.pendingSelect = a\.id \}\)/)
    expect(src).not.toMatch(/sprite\.on\('pointerdown', \(\) => useUI\.getState\(\)\.select\(a\.id\)\)/)
    // Selection happens on pointerup, gated on no drag having
    // started and the agent still existing; endDrag clears the
    // candidate on every release path, off-canvas included.
    const drag = src.slice(src.indexOf('let dragging'), src.indexOf("this.scale.on('resize'"))
    expect(drag).toMatch(/const endDrag = \(\) => \{ dragging = false; downAt = null; last = null; this\.pendingSelect = null; this\.input\.setDefaultCursor\('grab'\) \}/)
    expect(drag).toMatch(/this\.input\.on\('pointerup', \(p: Phaser\.Input\.Pointer\) => \{ if \(p\.button !== 0\) return; if \(!dragging && !p\.wasCanceled && this\.pendingSelect && engine\.agents\.some\(a => a\.id === this\.pendingSelect\)\) useUI\.getState\(\)\.select\(this\.pendingSelect\); endDrag\(\) \}\)/)
    expect(drag).toMatch(/this\.input\.on\('pointerupoutside', \(p: Phaser\.Input\.Pointer\) => \{ if \(p\.button === 0\) endDrag\(\) \}\)/)
    // State machine, mirroring the handlers: press sets the
    // candidate, travel past the 4px threshold starts the drag,
    // release selects only a candidate no drag claimed.
    const run = (press: string | null, moves: [number, number][], release: 'up' | 'outside', live = ['alice', 'ian']) => {
      let dragging = false, pendingSelect = press, selected = 'alice'
      const downAt = { x: 400, y: 300 }
      for (const [x, y] of moves) {
        if (!dragging && Math.hypot(x - downAt.x, y - downAt.y) > 4) dragging = true
      }
      if (release === 'up' && !dragging && pendingSelect && live.includes(pendingSelect)) selected = pendingSelect
      pendingSelect = null
      return { selected, dragging, pendingSelect }
    }
    // A plain click on Ian, drift included, still selects him.
    expect(run('ian', [[402, 301]], 'up').selected).toBe('ian')
    // A pan drag starting on Ian pans and leaves Alice selected.
    const pan = run('ian', [[410, 300], [500, 360]], 'up')
    expect(pan.dragging).toBe(true); expect(pan.selected).toBe('alice')
    // Pressing empty ground and releasing over the city selects nobody.
    expect(run(null, [[401, 300]], 'up').selected).toBe('alice')
    // Releasing off-canvas never selects, click or drag.
    expect(run('ian', [[401, 300]], 'outside').selected).toBe('alice')
    expect(run('ian', [[500, 360]], 'outside').selected).toBe('alice')
    // A candidate removed by a load mid-press is not selected stale.
    expect(run('ian', [[401, 300]], 'up', ['alice']).selected).toBe('alice')
  })
})
