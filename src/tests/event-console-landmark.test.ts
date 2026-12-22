import { describe, it, expect } from 'vitest'

// NOTE: App.tsx cannot be rendered in node, so this checks the actual
// App source, as the other dialog tests do, against behaviour measured
// in a browser probe.
describe('the event console is a named landmark with a heading', () => {
  it('console section carries its heading as landmark name', async () => {
    // Regression: the console was a plain <div> whose title was a
    // <span>, so in the accessibility tree at 1400x900 main read as
    // the named city region followed by bare text "Event Console"
    // and its search/filter/Clear/Collapse controls — no heading
    // and no landmark, while every other pane is named (nav "Main
    // navigation", the city region, complementary "Agent Registry"
    // and "Agent Inspector", each with an <h2>). A screen-reader
    // user navigating by heading or landmark skipped the console
    // entirely and could only reach its controls by tabbing through
    // everything before them. The console is now a <section> named
    // for its <h2>, like the panels beside it; the probe reads
    // region "Event Console" containing heading "Event Console".
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    expect(app).toMatch(/<section className="h-44 max-h-\[50%\][^"]*" aria-label="Event Console">/)
    expect(app).toMatch(/<h2 className="font-semibold text-sm shrink-0">Event Console<\/h2>/)
    // The bare-text title it replaces is gone.
    expect(app).not.toMatch(/<span className="font-semibold text-sm shrink-0">Event Console<\/span>/)
  })
})
