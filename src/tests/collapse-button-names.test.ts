import { describe, it, expect } from 'vitest'

// NOTE: App.tsx cannot be rendered in node, so this checks the actual
// App source, as the other dialog tests do, against behaviour measured
// in a browser probe.
describe('collapse buttons name what they collapse', () => {
  it('no two collapse buttons share an accessible name', async () => {
    // Regression: the inspector and the event console both had a
    // button named just "Collapse", and the registry's read the
    // equally vague "Collapse panel", while their reopen strips name
    // what they show ("Show agent registry panel", "Show agent
    // inspector panel", "Show Event Console"). Measured in a browser
    // probe at 1400x900, the button list read ["Collapse panel",
    // "Collapse", "Collapse"], so a screen-reader user picking from
    // a button list (or tabbing) could not tell which "Collapse"
    // would close the inspector and which the console. Each collapse
    // button now carries an aria-label mirroring its reopen strip,
    // with its visible text unchanged.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    expect(app).toMatch(/ref=\{leftToggleRef\} className="text-xs underline" aria-label="Collapse agent registry panel" onClick=\{\(\) => toggleFocus\(leftToggleRef, \{ leftCollapsed: true \}\)\}>Collapse panel<\/button>/)
    expect(app).toMatch(/ref=\{rightToggleRef\} className="text-xs underline" aria-label="Collapse agent inspector panel" onClick=\{\(\) => toggleFocus\(rightToggleRef, \{ rightCollapsed: true \}\)\}>Collapse<\/button>/)
    expect(app).toMatch(/ref=\{consoleToggleRef\} className="text-xs px-2 py-1 bg-gray-800 rounded" aria-label="Collapse event console" onClick=\{\(\) => toggleFocus\(consoleToggleRef, \{ consoleCollapsed: true \}\)\}>Collapse<\/button>/)
  })
})
