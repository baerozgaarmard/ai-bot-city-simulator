import { describe, it, expect } from 'vitest'

// NOTE: App.tsx cannot be rendered in node, so this checks the actual
// App source, as the other dialog tests do, against behaviour measured
// in a browser probe.
describe('Add Agent dialog behaves as the modal it declares', () => {
  it('Escape/backdrop close it, Tab cycles inside, focus returns to Add Agent', async () => {
    // Regression: the overlay declared aria-modal="true" but nothing
    // enforced it. Escape left the dialog open, and Tab walked
    // straight out of the last field to <body> and then the header
    // controls behind the overlay — Pause, the speed buttons and
    // Add Agent itself, all reachable and operable while the
    // "modal" was up (browser probe, 1024x768). A backdrop click did
    // nothing either, and closing dropped focus on <body>. The
    // dialog now handles Escape, cycles Tab between its first and
    // last focusable controls, closes on a backdrop click, and
    // returns focus to the Add Agent button on every close path
    // (Cancel and a successful Create included).
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    // The overlay wires the backdrop close; the keyboard handler
    // listens on document while the dialog is open (see
    // add-agent-dialog-focus-loss.test.ts for why it cannot be the
    // overlay's onKeyDown).
    expect(app).toMatch(/role="dialog" aria-modal="true" aria-label="Add agent" onMouseDown=\{e => \{ backdropPressRef\.current = e\.button === 0 && e\.target === e\.currentTarget \}\} onMouseUp=\{e => \{ const pressed = backdropPressRef\.current; backdropPressRef\.current = false; if \(e\.button === 0 && e\.target === e\.currentTarget && pressed\) closeAdd\(\) \}\}/)
    expect(app).toMatch(/document\.addEventListener\('keydown', onDialogKey\)/)
    // Escape closes; Tab wraps at both ends of the focusable list.
    expect(app).toMatch(/if \(e\.key === 'Escape'\) \{ e\.preventDefault\(\); closeAdd\(\); return \}/)
    expect(app).toMatch(/querySelectorAll<HTMLElement>\('input, select, button'\)/)
    expect(app).toMatch(/e\.shiftKey && document\.activeElement === first/)
    expect(app).toMatch(/!e\.shiftKey && document\.activeElement === last/)
    // Every close path returns focus to the button that opened it.
    expect(app).toMatch(/const closeAdd = \(\) => \{ backdropPressRef\.current = false; setShowAdd\(false\); addBtnRef\.current\?\.focus\(\) \}/)
    expect(app).toMatch(/<button ref=\{addBtnRef\}[^>]*onClick=\{\(\) => \{ setFormError\(''\); setShowAdd\(true\) \}\}/)
    expect(app).toMatch(/onClick=\{closeAdd\}>Cancel<\/button>/)
    expect(app).not.toMatch(/setShowAdd\(false\)[^\n]*Cancel/)
  })
})
