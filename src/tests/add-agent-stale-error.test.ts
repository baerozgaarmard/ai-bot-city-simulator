import { describe, it, expect } from 'vitest'

// NOTE: App.tsx cannot be rendered in node, so this checks the actual
// App source, as the other dialog tests do, against behaviour measured
// in a browser probe.
describe('Add Agent validation error does not go stale', () => {
  it('editing the form or reopening the dialog clears the error', async () => {
    // Regression: formError was only ever set by a failed submit and
    // cleared by a successful one, so the alert outlived the mistake
    // it described. Browser probe: open Add Agent, press Enter with
    // an empty name ("Name is required."), type a valid name — the
    // alert still read "Name is required." under the filled field;
    // Cancel and reopen and it was still there, above the retained
    // name, before the user had done anything in the fresh dialog.
    // The error belongs to one submit attempt: any edit to the form
    // invalidates it, and opening the dialog starts without one.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    expect(app).toMatch(/useEffect\(\(\) => \{ setFormError\(''\) \}, \[form\]\)/)
    expect(app).toMatch(/onClick=\{\(\) => \{ setFormError\(''\); setShowAdd\(true\) \}\}/)
  })
})
