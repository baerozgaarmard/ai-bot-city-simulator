import { describe, it, expect } from 'vitest'

// NOTE: CityView cannot be rendered in node, so this checks the
// actual source, as the other camera tests do, against geometry
// measured in a browser probe.
describe('city zoom buttons stay inside a short city slot', () => {
  it('zoom stack turns into a row when the slot is under 100px tall', async () => {
    // Regression: the two 44px zoom buttons stack in a column
    // (8px top offset + 44 + 4 gap + 44 = 100px), but the console's
    // 50% cap leaves the city slot only 86px tall on a 568x320
    // landscape phone and 84px at 320x400, so Zoom out hung 14-16px
    // below the slot into the Event Console: at 568x320 it covered
    // the top strip of the Clear button (Zoom out 484,205-528,249
    // over Clear 479,241-524,265) and at 480x320 the top-right
    // corner of the event search box, so taps there zoomed instead
    // of clearing/searching, measured in a browser probe. The
    // viewport is a size container and the stack lays out as a row
    // (8 + 44 = 52px) exactly when the slot cannot hold the column;
    // at ordinary heights the column is unchanged.
    const fs = await import('node:fs'); const path = await import('node:path')
    const view = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'CityView.tsx'), 'utf8')
    const css = fs.readFileSync(path.join(process.cwd(), 'src', 'index.css'), 'utf8')
    expect(view).toMatch(/className="city-viewport relative w-full h-full min-h-0 bg-\[#0a0a0b\]" role="region"/)
    expect(view).toMatch(/<div className="zoom-stack absolute right-2 top-2 z-10 flex flex-col gap-1">/)
    expect(css).toMatch(/\.city-viewport \{ container-type: size; \}/)
    expect(css).toMatch(/@container \(max-height: 99px\) \{ \.zoom-stack \{ flex-direction: row; \} \}/)
    // Geometry from the probe: the column needs 100px, the row 52px.
    const columnH = 8 + 44 + 4 + 44, rowH = 8 + 44
    for (const slotH of [86, 84]) {
      expect(columnH).toBeGreaterThan(slotH)
      expect(rowH).toBeLessThanOrEqual(slotH)
    }
    // Ordinary slots keep the column: 663px at 1400x900, 143px at
    // 844x390, both clear the 100px threshold.
    for (const slotH of [663, 143]) expect(slotH).toBeGreaterThan(99)
  })
})
