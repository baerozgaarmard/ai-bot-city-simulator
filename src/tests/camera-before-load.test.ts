import { describe, it, expect } from 'vitest'

// NOTE: PhaserScene.ts cannot be imported in node (Phaser needs window),
// so this checks the actual scene source, as follow-camera.test.ts does.
// The e2e suite covers Phaser at runtime.
describe('camera actions before the city loads', () => {
  it('Follow / Focus clicked during loading are queued, not dropped', async () => {
    // Regression: the React shell (inspector, Locations view, Settings)
    // renders and is clickable while the Phaser chunk is still loading
    // — the city pane shows "Loading city…" — but focusAgent /
    // focusLocation / resetCamera only forwarded to sceneRef, which is
    // null until PhaserScene.create() runs. Clicking "Follow in City"
    // or a location's "Focus in City" during that window (seconds on a
    // first load: the Phaser chunk is ~1.5MB) silently did nothing:
    // the city then opened on the fitted whole-district view, not
    // following the agent or centred on the location, and nothing
    // told the user the click had been lost. Every other control
    // survives the loading window because it writes UI/engine state
    // the scene reads when it starts; the camera actions are the only
    // imperative ones, so they queue the latest action and create()
    // applies it once the scene exists.
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'city', 'PhaserScene.ts'), 'utf8')
    // No scene yet: queue instead of dropping.
    expect(src).toMatch(/export const focusAgent = \(id: string\) => \{ if \(sceneRef\) sceneRef\.follow\(id\); else pendingCamera = \{ kind: 'follow', id \} \}/)
    expect(src).toMatch(/else pendingCamera = \{ kind: 'tile', x: l\.entrance\.x, y: l\.entrance\.y \}/)
    expect(src).toMatch(/export const resetCamera = \(\) => \{ if \(sceneRef\) sceneRef\.resetView\(\); else pendingCamera = \{ kind: 'reset' \} \}/)
    // create() applies the queued action (after fitView, so a queued
    // focus/follow is not overwritten by the initial fit) and clears
    // it, so a later scene recreation does not replay a stale action.
    const create = src.slice(src.indexOf('create() {'))
    expect(create.indexOf('this.fitView()')).toBeLessThan(create.indexOf('pendingCamera'))
    expect(create).toMatch(/const pending = pendingCamera; pendingCamera = null/)
    expect(create).toMatch(/if \(pending\.kind === 'follow'\) this\.follow\(pending\.id\)/)
    expect(create).toMatch(/else if \(pending\.kind === 'tile'\) this\.focusTile\(pending\.x, pending\.y\)/)
    expect(create).toMatch(/else this\.resetView\(\)/)
  })

  it('a destroyed scene stops receiving camera actions', async () => {
    // sceneRef was only ever assigned in create(), never cleared: after
    // the game is destroyed (CityView unmount cleanup) focusAgent kept
    // forwarding to the dead scene, setting followId on an object that
    // will never update again — the same dropped click, and the queued
    // path above never engaged because sceneRef was non-null. The
    // scene now clears sceneRef on shutdown when it is the live one,
    // so actions after teardown queue for the next scene instead.
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'city', 'PhaserScene.ts'), 'utf8')
    expect(src).toMatch(/this\.events\.once\('shutdown', \(\) => \{ if \(sceneRef === this\) sceneRef = null \}\)/)
  })
})
