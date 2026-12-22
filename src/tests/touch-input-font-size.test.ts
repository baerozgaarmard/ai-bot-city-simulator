import { describe, it, expect } from 'vitest'

// NOTE: the zoom is triggered by the mobile browser, so this checks
// the stylesheet rule that decides the computed size, against font
// sizes measured in a browser probe.
describe('form fields do not trigger mobile focus zoom', () => {
  it('raises input/select font-size to 16px on coarse pointers', async () => {
    // Regression: every form field computed to 14px on a 390x844
    // touch probe — the agent/event searches and the role/state/
    // category selects carry text-sm, and the Add Agent fields
    // inherit it from their text-sm labels (only the Memories
    // search, with no text-sm anywhere above it, was 16px). iOS
    // Safari auto-zooms the page when a focused field's font-size
    // is under 16px, so tapping any search, filter or dialog field
    // on a phone zoomed the whole simulator in and left the user
    // to pinch back out. 16px on coarse pointers stops the zoom;
    // fine-pointer layouts keep their 14px fields untouched. The
    // #root prefix is load-bearing: a bare `input` selector loses
    // to the .text-sm class on specificity, media query or not.
    const fs = await import('node:fs'); const path = await import('node:path')
    const css = fs.readFileSync(path.join(process.cwd(), 'src', 'index.css'), 'utf8')
    const rule = css.match(/@media\s*\(pointer:\s*coarse\)\s*\{([^}]*)\}/)
    expect(rule).not.toBeNull()
    expect(rule![1]).toMatch(/#root\s+input/)
    expect(rule![1]).toMatch(/#root\s+select/)
    expect(rule![1]).toMatch(/font-size:\s*16px/)
  })
})
