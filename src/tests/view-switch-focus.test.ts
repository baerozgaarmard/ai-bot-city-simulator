import { describe, it, expect } from 'vitest'

// NOTE: App.tsx cannot be rendered in node, so this checks the actual
// App source, as the other dialog tests do, against behaviour measured
// in a browser probe.
describe('view-switch buttons that unmount keep keyboard focus', () => {
  it('focus moves to the destination view nav button instead of dropping to body', async () => {
    // Regression: three view-switch buttons unmount themselves when
    // activated, so keyboard focus fell to <body> and the next Tab
    // restarted from the header, measured in a browser probe.
    // Locations' "Focus in City" switches to the City view, which
    // unmounts the Locations list (1400x900: focus the button, press
    // Enter, activeElement BODY). The inspector's "Follow in City"
    // and "View Memories" stay mounted at lg and up, but below lg
    // the view switch closes the drawers (see drawer-view-switch),
    // unmounting the inspector with the button in it (390x844: BODY
    // after Enter on either). The nav button for the destination
    // view is always mounted, so focus lands there; the inspector
    // buttons only rescue focus below lg, where they actually
    // unmount, leaving desktop focus where the user put it.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    expect(app).toMatch(/const viewBtnRefs = useRef<Record<string, HTMLButtonElement \| null>>\(\{\}\)/)
    expect(app).toMatch(/const focusView = \(view: string\) => requestAnimationFrame\(\(\) => viewBtnRefs\.current\[view\]\?\.focus\(\)\)/)
    expect(app).toMatch(/<button key=\{v\.id\} ref=\{el => \{ viewBtnRefs\.current\[v\.id\] = el \}\} title=\{v\.label\}/)
    expect(app).toMatch(/focusLocation\(l\.id\); focusView\('City'\)/)
    expect(app).toMatch(/focusAgent\(sel\.id\); if \(narrowAtLoad\(\)\) focusView\('City'\)/)
    expect(app).toMatch(/memoryOwnerId: sel\.id, \.\.\.closeDrawers\(\) \}\); if \(narrowAtLoad\(\)\) focusView\('Memories'\)/)
  })
})
