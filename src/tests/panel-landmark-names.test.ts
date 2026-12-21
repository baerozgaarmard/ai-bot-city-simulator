import { describe, it, expect } from 'vitest'

// NOTE: App.tsx cannot be rendered in node, so this checks the actual
// App source, as the other dialog tests do, against behaviour measured
// in a browser probe.
describe('the two panel landmarks are distinguishable', () => {
  it('registry and inspector asides carry their heading as landmark name', async () => {
    // Regression: both panels are <aside> elements, so both land in
    // the accessibility tree as complementary landmarks, and neither
    // carried a label — the tree at 1400x900 read two bare
    // "complementary" entries (registry first, inspector second),
    // while the nav beside them is named ("Main navigation") and
    // the city is a named region. A screen-reader user navigating
    // by landmark could not tell which complementary was the agent
    // registry and which the inspector without entering each one,
    // the same ambiguity the collapse buttons had before they were
    // named for what they collapse. Each aside now carries its own
    // heading as its landmark name; the probe reads
    // complementary "Agent Registry" and complementary
    // "Agent Inspector".
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    // The label sits after className: other tests pin the asides'
    // class strings from the <aside tag.
    expect(app).toMatch(/<aside className="w-72[^"]*" aria-label="Agent Registry">/)
    expect(app).toMatch(/<aside className="w-80[^"]*" aria-label="Agent Inspector">/)
    // The headings the names mirror stay in the panels.
    expect(app).toMatch(/<h2 className="font-semibold mb-2">Agent Registry<\/h2>/)
    expect(app).toMatch(/<h2 className="font-semibold">Agent Inspector<\/h2>/)
  })
})
