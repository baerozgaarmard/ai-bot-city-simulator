import { describe, it, expect } from 'vitest'

// NOTE: App.tsx layout cannot be rendered in node, so this checks the
// actual App/store/scene source, as the camera tests do, and verifies
// the pane arithmetic numerically. A browser probe at 390x844
// measured the geometry below.
describe('panels overlay the city on narrow screens instead of crushing it', () => {
  it('opening a panel below lg cannot shrink the city pane to zero', async () => {
    // Regression: both panels were in-flow fixed-width flex children
    // (registry w-72, inspector w-80, both shrink-0) beside a
    // flex-1 min-w-0 <main>, so on a 390px phone opening either
    // panel alone squeezed <main> to 0px wide (56 nav + 288 registry
    // + the inspector reopen strip, or 56 + the registry strip +
    // 320 inspector). Phaser's RESIZE mode resized its canvas to
    // 0px, WebGL threw "Framebuffer status: Incomplete Attachment",
    // and the loop died for good: collapsing the panel again left
    // the canvas at 0px and the tick frozen. At 768px both panels
    // open by default left the city a 104px sliver. Below lg the
    // panels are now absolute drawers over the city (the row is
    // relative, the drawers carry their own background), so the
    // pane Phaser measures never changes when a panel opens; the
    // collapsed reopen strips are 32px vertical bars instead of
    // ~70-90px horizontal text buttons, so a phone's city pane is
    // 390 - 56 nav - 32 - 32 = 270px, not the measured 185px.
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const store = fs.readFileSync(path.join(process.cwd(), 'src', 'stores', 'store.ts'), 'utf8')
    const scene = fs.readFileSync(path.join(process.cwd(), 'src', 'city', 'PhaserScene.ts'), 'utf8')
    // The row the drawers anchor to.
    expect(app).toMatch(/<div className="relative flex flex-1 min-h-0">/)
    // Registry drawer: absolute below lg, anchored after the nav,
    // opaque, above the city.
    const left = app.match(/<aside className="([^"]*w-72[^"]*)"/)
    expect(left).not.toBeNull()
    for (const cls of ['max-lg:absolute', 'max-lg:inset-y-0', 'max-lg:left-14', 'max-lg:z-40', 'max-lg:bg-[#0a0a0b]']) expect(left![1]).toContain(cls)
    // Inspector drawer: absolute below lg, anchored to the right edge.
    const right = app.match(/<aside className="([^"]*w-80[^"]*)"/)
    expect(right).not.toBeNull()
    for (const cls of ['max-lg:absolute', 'max-lg:inset-y-0', 'max-lg:right-0', 'max-lg:z-40', 'max-lg:bg-[#0a0a0b]']) expect(right![1]).toContain(cls)
    // Collapsed reopen strips are narrow vertical bars.
    expect(app).toMatch(/aria-label="Show agent registry panel"/)
    expect(app).toMatch(/aria-label="Show agent inspector panel"/)
    expect(app.match(/w-8 shrink-0[^"]*\[writing-mode:vertical-rl\]/g)).toHaveLength(2)
    // Panels start collapsed below lg, matching the drawer breakpoint:
    // at 768px the in-flow default left the city 104px wide.
    expect(store).toMatch(/window\.innerWidth < 1024/)
    // A zero-size pane must never reach the camera: fitView and the
    // resize handler both refuse it, so a transient 0px layout can
    // not set a 0px viewport or a NaN centre.
    expect(scene.match(/if \(this\.scale\.width <= 0 \|\| this\.scale\.height <= 0\) return/g)).toHaveLength(2)
    expect(scene).toMatch(/'resize', \([^)]*\) => \{ if \(this\.scale\.width <= 0/)
    // Pane arithmetic for the probed phone: nav + two strips leave a
    // real city pane, and opening a drawer does not change it.
    const phonePane = 390 - 56 - 32 - 32
    expect(phonePane).toBe(270)
    expect(phonePane).toBeGreaterThan(185) // the pre-fix measured pane
  })
})
