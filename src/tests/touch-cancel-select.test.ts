import { describe, it, expect } from 'vitest'

// NOTE: PhaserScene.ts cannot be imported in node (Phaser needs window),
// so this checks the actual scene source, as pointer-primary-button.test.ts
// does, and verifies the release logic numerically. The browser probe
// behind it: at 1400x900 with Alice selected, a touchstart on Bob's name
// label followed by touchcancel selected Bob, exactly as a touchend did.
describe('canceled touch', () => {
  it('a touchcancel selects nobody but still ends the press', async () => {
    // Regression: Phaser routes touchcancel (the browser or OS taking
    // the gesture over) through the same pointerup as a real release,
    // flagging it wasCanceled, and the handler ignored the flag — so an
    // interrupted tap on a sprite or label selected that agent anyway.
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'city', 'PhaserScene.ts'), 'utf8')
    const drag = src.slice(src.indexOf('let dragging'), src.indexOf("this.scale.on('resize'"))
    // Selection is gated on the release not being canceled, while
    // endDrag still runs for it (clearing the candidate and drag state).
    expect(drag).toMatch(/this\.input\.on\('pointerup', \(p: Phaser\.Input\.Pointer\) => \{ if \(p\.button !== 0\) return; if \(!dragging && !p\.wasCanceled && this\.pendingSelect && engine\.agents\.some\(a => a\.id === this\.pendingSelect\)\) useUI\.getState\(\)\.select\(this\.pendingSelect\); endDrag\(\) \}\)/)

    // Release logic, mirroring the handler: only an uncanceled,
    // non-drag release selects, and every primary release clears state.
    const release = (dragging: boolean, wasCanceled: boolean) => {
      let selected = 'alice'; let pendingSelect: string | null = 'bob'; let dragState = dragging
      if (!dragState && !wasCanceled && pendingSelect) selected = pendingSelect
      dragState = false; pendingSelect = null
      return { selected, pendingSelect, dragging: dragState }
    }
    expect(release(false, true)).toEqual({ selected: 'alice', pendingSelect: null, dragging: false })
    expect(release(false, false).selected).toBe('bob')
    expect(release(true, true)).toEqual({ selected: 'alice', pendingSelect: null, dragging: false })
  })
})
