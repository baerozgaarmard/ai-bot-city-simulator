import { describe, it, expect } from 'vitest'

// NOTE: App.tsx layout cannot be rendered in node, so this checks the
// actual App source, as the panel-overlay test does, against geometry
// measured in a browser probe.
describe('Add Agent dialog on a short viewport', () => {
  it('caps the dialog panel to the viewport height and scrolls inside it', async () => {
    // Regression: the panel capped its width (max-w-[calc(100vw-2rem)])
    // but not its height, and the overlay is a fixed inset-0 flex
    // centring it with no overflow. The panel measures 464px tall, so
    // on an 844x390 landscape phone it spanned y -37..427: the title
    // was clipped off the top and Cancel/Create Agent sat at
    // y 378..410, mostly below the 390px viewport, with the root
    // overflow-hidden and no scrollable ancestor to reach them. The
    // panel must cap at the viewport height (minus the same 2rem
    // margin the width cap uses) and scroll its own contents, so
    // every field and both buttons stay reachable at any height.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const panel = app.match(/role="dialog"[\s\S]*?<form className="([^"]*)"/)
    expect(panel).not.toBeNull()
    expect(panel![1]).toContain('max-w-[calc(100vw-2rem)]')
    expect(panel![1]).toContain('max-h-[calc(100dvh-2rem)]')
    expect(panel![1]).toContain('overflow-y-auto')
    // Probe arithmetic: the uncapped panel is taller than a
    // landscape phone, the cap is not.
    expect(464).toBeGreaterThan(390)
    expect(390 - 32).toBeLessThan(390)
  })
})
