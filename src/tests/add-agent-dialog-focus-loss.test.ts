import { describe, it, expect } from 'vitest'

// NOTE: App.tsx cannot be rendered in node, so this checks the actual
// App source, as the other dialog tests do, against behaviour measured
// in a browser probe.
describe('Add Agent dialog keeps its modal keys after a click on non-focusable panel content', () => {
  it('Escape/Tab are handled at document level and Tab re-enters the dialog when focus is outside it', async () => {
    // Regression: the modal keyboard handler was the overlay div's
    // onKeyDown, so it only fired while focus was inside the dialog.
    // Clicking the dialog title (or any non-focusable part of the
    // panel) drops focus to <body> (browser probe, 1024x768): Escape
    // then left the aria-modal dialog open, and Shift+Tab walked
    // backwards out of it to the inspector controls behind the
    // overlay (sociability slider, Reset/Pause Agent, View Memories,
    // Follow in City, Collapse — all reachable and operable with the
    // "modal" up). The handler now listens on document while the
    // dialog is open, so Escape closes it wherever focus sits, and a
    // Tab with focus outside the focusable list is pulled back to
    // the first (Shift+Tab: last) control instead of escaping.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    // The key handler is registered on document for exactly the
    // dialog's lifetime, not left to bubble from the overlay.
    expect(app).toMatch(/useEffect\(\(\) => \{\s*\n\s*if \(!showAdd\) return/)
    expect(app).toMatch(/document\.addEventListener\('keydown', onDialogKey\)/)
    expect(app).toMatch(/return \(\) => document\.removeEventListener\('keydown', onDialogKey\)/)
    expect(app).not.toMatch(/onKeyDown=\{onDialogKey\}/)
    // Focus outside the dialog (e.g. <body> after a title click) is
    // pulled back in, at the end Tab was heading for.
    expect(app).toMatch(/if \(!focusables\.includes\(document\.activeElement as HTMLElement\)\) \{ e\.preventDefault\(\); \(e\.shiftKey \? last : first\)\.focus\(\) \}/)
  })
})
