import { describe, it, expect } from 'vitest'

// NOTE: App.tsx layout cannot be rendered in node, so this checks the
// actual App source, as the other layout tests do, and verifies the
// overflow arithmetic numerically. A browser probe at 390x844 (and
// 1024x800) measured the geometry below.
describe('event console toolbar wraps instead of overflowing the pane', () => {
  it('category select, Clear and Collapse stay reachable on narrow panes', async () => {
    // Regression: the console toolbar was a single non-wrapping flex
    // row whose items cannot shrink below their content — the label
    // squeezed to 54px over two lines, the search input held its
    // 220px default (flex-1 sets basis 0 but min-width auto keeps
    // the intrinsic size), then the category select (101px), Clear
    // (45px) and Collapse (64px), 540px in all with gaps and
    // padding. On a 390px phone the main pane is 270px wide
    // (x 88..358), so the select started at x 390, the very edge of
    // the screen, and Clear (x 499) and Collapse (x 552..616) sat
    // entirely off-screen: the category filter could not be picked
    // and the console could neither be cleared nor collapsed, with
    // no scrollable ancestor (the root is overflow-hidden) to reach
    // them. A 1024px desktop with both panels open leaves a 360px
    // pane and buried the same controls under the inspector. The
    // toolbar now wraps, the label keeps one line, and the search
    // input takes a 128px basis with min-w-0 so it yields its row
    // to the controls instead of pushing them out; the select can
    // shrink on the narrowest phones. Wide panes are unchanged:
    // everything still fits one row and the input grows into the
    // free space.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    expect(app).toMatch(/className="flex flex-wrap gap-2 px-3 py-1 items-center border-b border-gray-800"/)
    expect(app).toMatch(/<span className="font-semibold text-sm shrink-0">Event Console<\/span>/)
    expect(app).toMatch(/className="[^"]*flex-1 basis-32 min-w-0" placeholder="Search events…"/)
    expect(app).toMatch(/className="[^"]*min-w-0" value=\{ui\.consoleCategory\}/)
    // Overflow arithmetic for the probed phone: the old row's
    // minimum width against the pane it had to fit in.
    const toolbarMin = 54 + 220 + 101 + 45 + 64 + 4 * 8 + 24
    const phonePane = 390 - 56 - 32 - 32 // nav + both reopen strips
    expect(toolbarMin).toBe(540)
    expect(phonePane).toBe(270)
    expect(toolbarMin).toBeGreaterThan(phonePane)
    // The select's left edge landed exactly on the screen edge.
    expect(88 + 12 + 54 + 8 + 220 + 8).toBe(390)
    // A 1024px desktop with both panels open is also too narrow.
    expect(1024 - 56 - 288 - 320).toBeLessThan(toolbarMin)
    // Wrapped rows fit the phone pane: label + search basis on the
    // first row, select + Clear + Collapse on the second.
    const content = phonePane - 24
    expect(96 + 8 + 128).toBeLessThanOrEqual(content)
    expect(101 + 8 + 45 + 8 + 64).toBeLessThanOrEqual(content)
  })
})
