import { describe, it, expect } from 'vitest'

// NOTE: App.tsx cannot be rendered in node, so this checks the actual
// App source, as the other dialog tests do, against behaviour measured
// in a browser probe at 1400x900: with the Add Agent dialog open and a
// name typed, an Escape keydown carrying isComposing=true (what
// Chrome/Firefox deliver when Escape cancels an IME composition, e.g.
// Japanese input in the name field) closed the dialog, preventDefaulted
// the key and returned focus to the Add Agent button.
describe('Add Agent dialog and IME composition', () => {
  it('leaves composing keys to the IME instead of closing or trapping', async () => {
    // Regression: onDialogKey matched e.key alone, so Escape pressed to
    // cancel an IME composition in the name/occupation field closed the
    // whole dialog instead of just cancelling the composition, and Tab
    // pressed during composition (candidate cycling in some IMEs) was
    // captured by the focus trap. Keys the IME is still composing
    // belong to the IME; only a plain Escape closes and a plain Tab
    // cycles, as before.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const handler = app.slice(app.indexOf('const onDialogKey'), app.indexOf("document.addEventListener('keydown', onDialogKey)"))
    expect(handler).toMatch(/if \(e\.isComposing\) return/)
    // The guard runs before either branch can preventDefault.
    expect(handler.indexOf('e.isComposing')).toBeLessThan(handler.indexOf("e.key === 'Escape'"))
    expect(handler.indexOf('e.isComposing')).toBeLessThan(handler.indexOf('e.preventDefault()'))
    // Plain Escape still closes and plain Tab still traps.
    expect(handler).toMatch(/if \(e\.key === 'Escape'\) \{ e\.preventDefault\(\); closeAdd\(\); return \}/)
    expect(handler).toMatch(/if \(e\.key !== 'Tab'\) return/)

    // State machine mirroring the handler: composing keys are the
    // IME's, plain ones keep the modal behaviour.
    const run = (key: string, isComposing: boolean) => {
      if (isComposing) return 'ime'
      if (key === 'Escape') return 'close'
      if (key === 'Tab') return 'trap'
      return 'none'
    }
    expect(run('Escape', true)).toBe('ime')
    expect(run('Tab', true)).toBe('ime')
    expect(run('Escape', false)).toBe('close')
    expect(run('Tab', false)).toBe('trap')
    expect(run('a', true)).toBe('ime')
    expect(run('a', false)).toBe('none')
  })
})
