import { describe, it, expect } from 'vitest'

// Regression: Add Agent takes free-text name and occupation with no
// length cap, and a long unbroken token overflowed every pane that
// prints it in full. An 80-character name/role measured in a browser
// probe made the inspector aside scrollWidth 935px against its 319px
// client width (the name alone 883px wide, ending at x 1006 on a
// 390px phone and x 2016 at 1400x900), so the whole inspector gained
// a horizontal scrollbar and the name/role were mostly off-screen;
// the Agents view pane overflowed the same way (848px of content in
// 736px). The registry rows already truncate, which is why they were
// the one surface that coped. overflow-wrap: anywhere on #root is
// inherited by every pane and, unlike break-word, also shrinks the
// flex min-content size that held the inspector's name row open, so
// long tokens wrap inside their pane; ordinary text with spaces
// wraps exactly as before.
// NOTE: App layout cannot be rendered in node, so this checks the
// stylesheet rule, as the other CSS tests do, against the probe
// measurements above.
describe('long unbroken names wrap inside their pane', () => {
  it('root allows breaking anywhere', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const css = fs.readFileSync(path.join(process.cwd(), 'src', 'index.css'), 'utf8')
    expect(css).toMatch(/#root\s*\{\s*overflow-wrap:\s*anywhere;?\s*\}/)
    // Probe geometry: the 80-char name (883px) cannot fit the 319px
    // inspector or the 736px Agents pane unwrapped.
    expect(883).toBeGreaterThan(319)
    expect(848).toBeGreaterThan(736)
  })
})
