import { describe, it, expect } from 'vitest'

// NOTE: App.tsx cannot be rendered in node, so this checks the actual
// App source, as the other dialog tests do, against behaviour measured
// in a browser probe.
describe('panel collapse/expand toggles keep keyboard focus', () => {
  it('focus moves to the counterpart toggle instead of dropping to body', async () => {
    // Regression: each toggle button unmounts itself when clicked —
    // "Collapse panel" is replaced by the reopen strip, the strip by
    // "Collapse panel", and likewise for the inspector and the event
    // console — so keyboard focus fell to <body> on every toggle and
    // the next Tab restarted from the header, measured in a browser
    // probe at 1400x900 (focus Collapse panel, press Enter:
    // activeElement BODY; same for reopening it and for collapsing
    // the console). One ref per toggle pair, attached to both
    // buttons (only one is mounted at a time), and the click focuses
    // whichever counterpart the state change mounts.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    expect(app).toMatch(/const toggleFocus = \(ref: \{ current: HTMLButtonElement \| null \}, patch: Parameters<typeof ui\.set>\[0\]\) => \{ ui\.set\(patch\); requestAnimationFrame\(\(\) => ref\.current\?\.focus\(\)\) \}/)
    for (const [ref, patch] of [
      ['leftToggleRef', '{ leftCollapsed: true }'],
      ['leftToggleRef', 'openLeft()'],
      ['rightToggleRef', '{ rightCollapsed: true }'],
      ['rightToggleRef', 'openRight()'],
      ['consoleToggleRef', '{ consoleCollapsed: true }'],
      ['consoleToggleRef', '{ consoleCollapsed: false }'],
    ]) {
      expect(app).toMatch(new RegExp(`ref=\\{${ref}\\}[^>]*onClick=\\{\\(\\) => toggleFocus\\(${ref}, ${patch.replace(/[{}()]/g, '\\$&')}\\)\\}`))
    }
  })
})
