import { describe, it, expect } from 'vitest'

// NOTE: CityView cannot be rendered in node and PhaserScene cannot
// be imported there (Phaser needs window), so this checks the actual
// source, as the other camera tests do, against behaviour measured
// in a browser probe with the v3 building PNGs delayed 4s.
describe('city ready means the scene exists', () => {
  it('ready is signalled from create(), not from the Game constructor', async () => {
    // Regression: CityView set status 'ready' synchronously after
    // `new Phaser.Game(...)` returned, but Phaser boots
    // asynchronously and the scene's preload() then loads the six
    // v3 building PNGs (~600KB) before create() assigns sceneRef.
    // For that whole window the "Loading city…" text was already
    // gone and the Zoom in/out buttons were already on screen over
    // a blank pane, but zoomCamera forwards to sceneRef, still
    // null, so the buttons were dead — exactly the "zoom that
    // cannot happen" the buttons' ready gate exists to prevent
    // (measured in a browser probe with the PNGs delayed: at 2s,
    // loading text 0, Zoom in button 1, Tick 0). Ready now comes
    // from the scene itself: CityView registers onSceneReady
    // before constructing the Game, and create() fires it once
    // the scene (and sceneRef) exists.
    const fs = await import('node:fs'); const path = await import('node:path')
    const view = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'CityView.tsx'), 'utf8')
    const scene = fs.readFileSync(path.join(process.cwd(), 'src', 'city', 'PhaserScene.ts'), 'utf8')
    // The constructor no longer declares readiness.
    expect(view).not.toMatch(/new Phaser\.default\.Game\([\s\S]*?setStatus\('ready'\)/)
    // CityView subscribes to the scene's ready signal and unsubscribes on unmount.
    expect(view).toMatch(/unsubscribe = scene\.onSceneReady\(\(\) => \{ if \(!cancelled\) setStatus\('ready'\) \}\)/)
    expect(view).toMatch(/unsubscribe\?\.\(\)/)
    // The subscription is registered before the Game is constructed,
    // so a fast boot cannot fire create() before anyone is listening.
    expect(view.indexOf('onSceneReady')).toBeLessThan(view.indexOf('new Phaser.default.Game'))
    // PhaserScene exports the subscription, fires it at the end of
    // create(), and answers immediately when a scene is already live
    // (a remount onto a running scene is ready at once).
    expect(scene).toMatch(/export const onSceneReady = \(cb: \(\) => void\) => \{/)
    expect(scene).toMatch(/if \(sceneRef\) \{ cb\(\); return \(\) => \{\} \}/)
    const create = scene.slice(scene.indexOf('  create() {'), scene.indexOf('  ensureAgent'))
    expect(create).toMatch(/const cb = readyCallback; readyCallback = null; cb\?\.\(\)/)
  })
})
