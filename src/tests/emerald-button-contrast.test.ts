import { describe, it, expect } from 'vitest'

// NOTE: App.tsx cannot be rendered in node, so this checks the actual
// App source, as the other shell tests do, against colours measured
// in a browser probe.
describe('emerald header buttons meet text contrast', () => {
  it('active speed and Add Agent hover are not emerald-600', async () => {
    // Regression: the active speed button sat on bg-emerald-600 and
    // Add Agent lightened to it on hover. Measured in a browser
    // probe at 1400x900, both put the shell's gray-100 text
    // (rgb(243, 244, 246), 16px regular on the speed buttons) on
    // emerald-600 (rgb(0, 153, 102)): 3.32:1, below the 4.5:1
    // WCAG AA minimum for normal text — so the one speed button
    // that is always active was always the hardest header button
    // to read, and Add Agent got harder to read exactly while the
    // pointer was on it. Emerald-700 (rgb(0, 122, 85), the Add
    // Agent / Create Agent resting colour) measures 4.87:1 and
    // emerald-800 (rgb(0, 96, 69)) higher still, so the active
    // speed uses 700 and the hover darkens to 800 instead of
    // lightening to 600.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const lum = (rgb: number[]) => rgb.reduce((s, v, i) => { const c = v / 255; return s + [0.2126, 0.7152, 0.0722][i] * (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4) }, 0)
    const contrast = (a: number[], b: number[]) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05) }
    const gray100 = [243, 244, 246]
    expect(contrast(gray100, [0, 153, 102])).toBeLessThan(4.5) // emerald-600, the bug
    expect(contrast(gray100, [0, 122, 85])).toBeGreaterThanOrEqual(4.5) // emerald-700
    expect(contrast(gray100, [0, 96, 69])).toBeGreaterThanOrEqual(4.5) // emerald-800
    expect(app).toMatch(/ui\.speed === s \? 'bg-emerald-700' : 'bg-gray-800'/)
    expect(app).toMatch(/bg-emerald-700 hover:bg-emerald-800 flex items-center gap-1/)
    expect(app).not.toMatch(/(?:hover:)?bg-emerald-600/)
  })
})
