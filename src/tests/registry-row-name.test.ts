import { describe, it, expect } from 'vitest'

// NOTE: App.tsx cannot be rendered in node, so this checks the actual
// App source, as the other dialog tests do, against behaviour measured
// in a browser probe.
describe('registry row names do not repeat the agent state', () => {
  it('the status dot is hidden from assistive tech', async () => {
    // Regression: each registry row already prints the agent's state
    // as text ("Alice / Software Developer · Walking"), and the
    // coloured status dot beside it carried the same state in its
    // title attribute. Chromium folds a descendant's title into the
    // button's accessible name, so every row announced its state
    // twice — measured in a browser probe at 1400x900, the
    // accessibility tree read button "Bob Chef · Walking Walking",
    // and pausing Alice made hers "Alice Software Developer ·
    // Walking · Paused Walking (paused)". The dot is decorative
    // (its colour repeats what the text says, like the avatar canvas
    // beside it, which is already aria-hidden), so it is hidden from
    // assistive tech; the title stays for the mouse hover tooltip.
    // With aria-hidden the probe reads "Bob Chef · Walking" and
    // "Alice Software Developer · Walking · Paused".
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    expect(app).toMatch(/<span aria-hidden className=\{`w-2 h-2 rounded-full/)
    // The state text the dot duplicated stays in the row.
    expect(app).toMatch(/\{a\.role\} · \{a\.state\}\{a\.paused \? ' · Paused' : ''\}/)
  })
})
