import { describe, it, expect } from 'vitest'

// NOTE: PhaserScene.ts cannot be imported in node (Phaser needs window),
// so this checks the actual scene source, as camera-zoom.test.ts does,
// against behaviour measured in a browser probe at 1400x900: from zoom
// 0.5, a pixel-mode notch (deltaY -100, deltaMode 0, what Chrome sends)
// zoomed to 0.600, but a line-mode notch (deltaY -3, deltaMode 1, what
// Firefox sends for the same physical notch) reached only 0.503, and a
// page-mode notch (deltaY -1, deltaMode 2) only 0.501.
describe('wheel zoom delta modes', () => {
  it('normalizes line- and page-mode wheel deltas to pixels before zooming', async () => {
    // Regression: the wheel handler fed Phaser's raw deltaY into
    // zoom - dy * 0.001, and Phaser passes the DOM deltaY through
    // unnormalized, so the zoom step depended on the browser's
    // deltaMode unit instead of the notch: Chrome's 100px notch
    // stepped 0.1 of zoom while Firefox's 3-line notch stepped
    // 0.003 — wheel zoom was ~33x slower in Firefox, effectively
    // dead (33 notches to match one Chrome notch). Line deltas now
    // scale by 33 (a 3-line notch ≈ the 100px notch) and page deltas
    // by the pane height (one page), so a notch zooms the same in
    // every browser; pixel deltas are untouched.
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'city', 'PhaserScene.ts'), 'utf8')
    const wheel = src.slice(src.indexOf("this.input.on('wheel'"), src.indexOf("this.input.on('pointermove'"))
    expect(wheel).toMatch(/const mode = \(p\.event as WheelEvent\)\.deltaMode; if \(mode === 1\) dy \*= 33; else if \(mode === 2\) dy \*= cam\.height;/)
    // Normalization happens before the zoom clamp consumes dy.
    expect(wheel.indexOf('deltaMode')).toBeLessThan(wheel.indexOf('Phaser.Math.Clamp(z0 - dy'))

    // Numeric mirror of the handler: one notch in, from zoom 0.5.
    const zoomAfter = (dy: number, mode: number, height = 663) => {
      if (mode === 1) dy *= 33; else if (mode === 2) dy *= height
      return Math.max(0.1, Math.min(2.5, 0.5 - dy * 0.001))
    }
    expect(zoomAfter(-100, 0)).toBeCloseTo(0.6) // Chrome pixel notch, unchanged
    expect(zoomAfter(-3, 1)).toBeCloseTo(0.599) // Firefox line notch ≈ same step
    expect(zoomAfter(3, 1)).toBeCloseTo(0.401) // and zooming out matches too
    expect(zoomAfter(-1, 2)).toBeCloseTo(0.5 + 663 * 0.001) // one page = pane height
    // Small trackpad deltas stay proportional in both units.
    expect(zoomAfter(-1, 1) - 0.5).toBeCloseTo((zoomAfter(-33, 0) - 0.5))
  })
})
