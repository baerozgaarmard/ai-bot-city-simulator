import { describe, it, expect } from 'vitest'

// NOTE: App.tsx cannot be rendered in node, so this checks the actual
// App source, as the other dialog tests do, against behaviour measured
// in a browser probe.
describe('selected agent and location focus buttons are identifiable to assistive tech', () => {
  it('selection is not ring-only and Focus buttons name their location', async () => {
    // Regression: the registry marked the selected agent with only an
    // emerald ring, and every Locations row's button read the identical
    // "Focus in City". Measured in a browser probe, Alice — the agent
    // the inspector opens on — had aria-current/aria-pressed/
    // aria-selected all null, differing from Bob's row only by the
    // ring classes, and the Locations view held 8 buttons all named
    // "Focus in City" with no aria-label, so a screen-reader user
    // could not tell which agent was selected or which location a
    // Focus button would centre. The selected row now carries
    // aria-current, and each Focus button is labelled with its
    // location ("Focus <name> in City") while keeping its visible text.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    expect(app).toMatch(/onClick=\{\(\) => ui\.select\(a\.id\)\} aria-current=\{ui\.selectedId === a\.id \? 'true' : undefined\}/)
    expect(app).toMatch(/aria-label=\{`Focus \$\{l\.name\} in City`\} onClick=\{\(\) => \{ ui\.set\(\{ view: 'City', \.\.\.closeDrawers\(\) \}\); focusLocation\(l\.id\); focusView\('City'\) \}\}>Focus in City<\/button>/)
  })
})
