import { describe, it, expect } from 'vitest'

// NOTE: PhaserScene.ts cannot be imported in node (Phaser needs window),
// so this checks the actual scene source, as camera-pan.test.ts does
// for the pan fix. The e2e suite covers Phaser at runtime.
describe('camera zoom', () => {
  it('wheel zoom floor matches the fitView floor, so zooming out never zooms in', async () => {
    // Regression: fitView clamps the fitted zoom to [0.4, 0.9], and
    // the fitted zoom sits at the 0.4 floor whenever the city pane is
    // narrow (both panels open on a 1024x768 window leaves a ~360px
    // pane). The wheel handler clamped to [0.5, 2.5], so from the
    // fitted 0.4 view the first zoom-out notch computed 0.4 - 0.1 =
    // 0.3 and the clamp forced it UP to 0.5 — scrolling to zoom out
    // zoomed in by 25%, and a small zoom-in notch jumped straight to
    // 0.5 instead of easing to 0.45. The wheel floor must be the
    // fitView floor so the fitted view is inside the wheel's range.
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'city', 'PhaserScene.ts'), 'utf8')
    const fit = src.match(/setZoom\(Math\.max\(([\d.]+), Math\.min\(([\d.]+), z\)\)\)/)
    const wheel = src.match(/this\.input\.on\('wheel'[\s\S]*?Phaser\.Math\.Clamp\((?:cam\.zoom|z0) - dy \* 0\.001, ([\d.]+), ([\d.]+)\)/)
    expect(fit).not.toBeNull(); expect(wheel).not.toBeNull()
    const fitFloor = Number(fit![1]), wheelFloor = Number(wheel![1]), wheelCeil = Number(wheel![2])
    expect(wheelFloor).toBe(fitFloor)
    // A zoom-out notch (dy > 0) from the fitted floor must not raise
    // the zoom, and the wheel must still zoom in past the fit ceiling.
    const clamp = (v: number) => Math.max(wheelFloor, Math.min(wheelCeil, v))
    expect(clamp(fitFloor - 100 * 0.001)).toBeLessThanOrEqual(fitFloor)
    expect(clamp(fitFloor + 50 * 0.001)).toBeCloseTo(fitFloor + 0.05)
    expect(wheelCeil).toBeGreaterThan(Number(fit![2]))
  })
})
