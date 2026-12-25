import { describe, it, expect } from 'vitest'

// NOTE: App.tsx cannot be rendered in node, so this checks the actual
// App source, as the other dialog tests do, against behaviour measured
// in a browser probe.
describe('a focused registry row that leaves the filter keeps keyboard focus', () => {
  it('focus moves to the first remaining row (or the search box) instead of dropping to body', async () => {
    // Regression: the registry rows are the one focusable list whose
    // membership changes under the user — under a state filter (or a
    // search matching the state, e.g. "Walking") a row unmounts the
    // moment its agent changes state, which Walking agents do every
    // few sim-minutes. A keyboard user tabbing the filtered rows lost
    // focus to <body> when the focused agent arrived (measured in a
    // browser probe at 1400x900: filter state=Walking, focus Alice's
    // row, activeElement BODY within a second of her arrival), and
    // the next Tab restarted from the header — the same focus loss
    // the panel toggles and view switches already rescue. The rescue
    // only fires when focus actually fell to <body> just after the
    // row held it, so tabbing or clicking elsewhere first (focus on
    // another control when the row leaves) is never stolen, and a
    // click onto a non-focusable part of the page long before the
    // row leaves does not get focus yanked back either.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    expect(app).toMatch(/const registrySearchRef = useRef<HTMLInputElement>\(null\)/)
    expect(app).toMatch(/const registryListRef = useRef<HTMLDivElement>\(null\)/)
    expect(app).toMatch(/const focusedRowRef = useRef<\{ id: string; at: number \} \| null>\(null\)/)
    expect(app).toMatch(/useEffect\(\(\) => \{\n\s+const focused = focusedRowRef\.current\n\s+if \(!focused\) return\n\s+if \(filtered\.some\(a => a\.id === focused\.id\)\) \{ if \(\(document\.activeElement as HTMLElement \| null\)\?\.dataset\.agentId === focused\.id\) focused\.at = Date\.now\(\); return \}\n\s+if \(document\.activeElement !== document\.body \|\| Date\.now\(\) - focused\.at > 2000\) return\n\s+focusedRowRef\.current = null\n\s+const target = registryListRef\.current\?\.querySelector<HTMLButtonElement>\('button'\) \?\? registrySearchRef\.current\n\s+target\?\.focus\(\)\n\s+\}, \[filtered\]\)/)
    expect(app).toMatch(/<input ref=\{registrySearchRef\} className="w-full bg-gray-900/)
    expect(app).toMatch(/<div ref=\{registryListRef\} className="flex-1 min-h-32 overflow-auto p-2 space-y-1">/)
    expect(app).toMatch(/\{filtered\.map\(a => <button key=\{a\.id\} data-agent-id=\{a\.id\} onFocus=\{\(\) => \{ focusedRowRef\.current = \{ id: a\.id, at: Date\.now\(\) \} \}\} onClick=\{\(\) => ui\.select\(a\.id\)\}/)
  })
})
