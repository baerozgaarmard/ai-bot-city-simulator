import Phaser from 'phaser'
import { engine } from '../simulation/engine'
import { GRID_W, GRID_H, LOCATIONS, CROSSWALKS, roadAt, roadKind, sidewalkAt } from '../simulation/map'
import { useUI } from '../stores/store'
import { spritePixels, spritePixelOpaque, tileSlotOffset, labelSlotOffset, labelName, pathLineDepth, conversingFacing, type Dir, type Frame } from './sprites'
import { buildAllTextures } from './textures'

export const iso = (x: number, y: number) => ({ sx: 480 + (x - y) * 32, sy: 80 + (x + y) * 16 })
let sceneRef: PhaserScene | null = null
// The React shell is clickable while the Phaser chunk is still loading
// (the city pane shows "Loading city…"), but sceneRef is null until
// create() runs — so "Follow in City" / "Focus in City" clicked during
// that window used to forward to nobody and silently do nothing: the
// city opened on the fitted whole-district view instead of following
// the agent or centred on the location. Every other control survives
// loading because it writes UI/engine state the scene reads when it
// starts; the camera actions are imperative, so the latest one queues
// here and create() applies it. Latest wins: a queued follow replaced
// by a queued location focus is the user's most recent intent.
type PendingCamera = { kind: 'follow'; id: string } | { kind: 'tile'; x: number; y: number } | { kind: 'reset' }
let pendingCamera: PendingCamera | null = null
export const focusAgent = (id: string) => { if (sceneRef) sceneRef.follow(id); else pendingCamera = { kind: 'follow', id } }
export const focusLocation = (id: string) => { const l = LOCATIONS.find(x => x.id === id); if (!l) return; if (sceneRef) sceneRef.focusTile(l.entrance.x, l.entrance.y); else pendingCamera = { kind: 'tile', x: l.entrance.x, y: l.entrance.y } }
export const resetCamera = () => { if (sceneRef) sceneRef.resetView(); else pendingCamera = { kind: 'reset' } }
// Keyboard camera (see CityView): relative pan/zoom forwarded to the
// live scene only — unlike the absolute actions above there is no
// intent worth queueing while Phaser loads, each keypress is one
// step from wherever the camera is when it lands.
export const panCamera = (dx: number, dy: number) => { sceneRef?.panBy(dx, dy) }
export const zoomCamera = (factor: number) => { sceneRef?.zoomBy(factor) }
export const getScene = () => sceneRef
// "Ready" must mean the scene exists, not just that the Phaser chunk
// loaded: CityView used to declare readiness right after constructing
// the Game, but Phaser boots asynchronously and preload() then loads
// the six v3 building PNGs (~600KB) before create() assigns sceneRef
// — so on a slow connection the "Loading city…" text vanished and
// the Zoom buttons appeared over a blank pane while zoomCamera still
// forwarded to a null sceneRef and the buttons were dead, measured
// in a browser probe with the PNGs delayed 4s (at 2s: loading text
// gone, Zoom in present, Tick 0). CityView subscribes here before
// constructing the Game and create() fires the callback once the
// scene is live; subscribing onto an already-live scene (a remount)
// answers immediately. The returned function unsubscribes, so an
// unmounted CityView is never called back.
let readyCallback: (() => void) | null = null
export const onSceneReady = (cb: () => void) => {
  if (sceneRef) { cb(); return () => {} }
  readyCallback = cb
  return () => { if (readyCallback === cb) readyCallback = null }
}

const hexNum = (h: string) => parseInt(h.replace('#', ''), 16)
interface AgentObj { sprite: Phaser.GameObjects.Sprite; shadow: Phaser.GameObjects.Image; ring: Phaser.GameObjects.Image; label: Phaser.GameObjects.Text; prevX: number; prevY: number; facing: Dir; frame: Frame; timer: number; role: string; index: number; hitRows: Map<string, string[]> }

// Depth rule (unified, ground-based): ground = sy, shadow = sy+0.1,
// props/trees/cars = sy+0.5, buildings = sy+1, agents = sy+2, labels = sy+3.
// An agent north of a building (smaller sy) therefore renders behind it,
// and south of it renders in front — the previous +500 agent offset broke this.
export class PhaserScene extends Phaser.Scene {
  private agentObjs = new Map<string, AgentObj>()
  private followId: string | null = null
  // Agent pressed but not yet selected: selection waits for the
  // release, so a pan drag starting on a sprite does not select it
  // (see the pointerup handler in create()).
  private pendingSelect: string | null = null
  private acc = { v: 0 }
  private lastSync = 0
  private buildingLabels: Phaser.GameObjects.Text[] = []
  private pathG: Phaser.GameObjects.Graphics | null = null
  constructor() { super('city') }

  private img(key: string, sx: number, sy: number, depth: number, scaleX = 1, scaleY = 1) {
    const im = this.add.image(sx, sy, key).setOrigin(0.5, 1)
    im.setDepth(depth); im.setScale(scaleX, scaleY); im.texture.setFilter(Phaser.Textures.FilterMode.NEAREST)
    return im
  }
  // V3 generated building if loaded, else the procedural texture.
  // Generated art is wide (240px); targetW keeps it at ~2-3 tiles wide so
  // it does not clip neighbours or dwarf doorways and agents.
  private buildingImg(id: string, sx: number, sy: number, depth: number, targetW: number, proceduralKey: string) {
    const v3 = `v3-building-${id}`
    if (this.textures.exists(v3)) {
      const w = this.textures.get(v3).source[0].width || 240
      const s = targetW / w
      return this.img(v3, sx, sy, depth, s, s)
    }
    return this.img(proceduralKey, sx, sy, depth)
  }
  private shadow(sx: number, sy: number, depth: number, w = 1) {
    const im = this.add.image(sx, sy, 'shadow').setOrigin(0.5, 1).setDepth(depth).setScale(w, 1)
    return im
  }
  preload() {
    // V3 AI-generated buildings (public/v3-assets/, copied to dist root).
    // If a file fails to load, create() falls back to procedural textures.
    for (const id of ['cafe', 'restaurant', 'shop', 'townhall', 'office', 'house']) {
      this.load.image(`v3-building-${id}`, `/v3-assets/building-${id}.png`)
    }
  }
  private makeSpriteTextures(a: any, index: number) {
    const dirs: Dir[] = ['down', 'up', 'left', 'right']; const frames: Frame[] = ['idle', 'idleB', 'walkA', 'walkB']
    for (const dir of dirs) for (const frame of frames) {
      const key = `agent-${a.id}-${dir}-${frame}`; if (this.textures.exists(key)) continue
      const { rows, colors } = spritePixels(a.role, dir, frame, index)
      const g = this.add.graphics()
      rows.forEach((row, r) => { [...row].forEach((ch, c) => { if (ch === '.') return; g.fillStyle(hexNum(colors[ch] ?? '#111827'), 1); g.fillRect(c * 2, r * 2, 2, 2) }) })
      g.generateTexture(key, 48, 64); g.destroy() // 24x32 grid at 2px/cell
    }
  }

  // Fit the whole 22x16 district in the viewport at load, instead of a
  // fixed 0.85x that crops the town on narrow viewports. The zoom
  // floor must not defeat the fit: it used to be 0.4, but fitting the
  // 1180px district into a narrow pane needs less — a fresh 390px
  // phone (panels collapsed) leaves a ~264px pane, needing 0.22, and
  // both panels open on a 1024px window leaves ~360px, needing 0.31 —
  // so at the old floor the visible world was only pane/0.4 wide
  // (660px on the phone) and the shop/residential west and the
  // restaurant east were cropped off screen at load, with the wheel
  // clamp's matching floor making the whole district unreachable at
  // any zoom. A 0.1 floor fits every pane the layout produces down
  // to ~118px wide, phone panes included.
  fitView() {
    // A zero-size pane has no fit: the layout no longer produces
    // one (the panels overlay the city below lg instead of crushing
    // it to 0px, which resized the canvas to 0 and killed the
    // WebGL loop), but a transient 0px measure must not set a zoom
    // from a 0 width or centre on a degenerate viewport.
    if (this.scale.width <= 0 || this.scale.height <= 0) return
    const z = Math.min(this.scale.width / 1180, this.scale.height / 700)
    this.cameras.main.setZoom(Math.max(0.1, Math.min(0.9, z)))
    this.cameras.main.centerOn(576, 384)
  }
  create() {
    sceneRef = this
    // A destroyed scene must stop receiving camera actions: sceneRef
    // was only ever assigned here, never cleared, so after CityView's
    // unmount cleanup destroyed the game, focusAgent kept forwarding
    // to the dead scene — followId set on an object that never updates
    // again, and the pending queue above never engaged because
    // sceneRef was non-null. Clearing it on shutdown (only when this
    // scene is still the live one) makes later actions queue for the
    // next scene instead of vanishing into the old one.
    this.events.once('shutdown', () => { if (sceneRef === this) sceneRef = null })
    buildAllTextures(this) // throws if any manifest texture is missing
    this.fitView()
    // Apply a camera action queued while Phaser was loading (see
    // pendingCamera), after fitView so the initial fit does not
    // overwrite it, and clear it so a scene recreation does not replay
    // a stale action the user no longer wants.
    if (pendingCamera) {
      const pending = pendingCamera; pendingCamera = null
      if (pending.kind === 'follow') this.follow(pending.id)
      else if (pending.kind === 'tile') this.focusTile(pending.x, pending.y)
      else this.resetView()
    }
    // Ground: one pixel-textured diamond sprite per tile, below everything.
    // Render order: terrain -> road surfaces/markings (tile texture) ->
    // sidewalks/curbs (ground tiles, adjacent tiles only, never overlapping
    // a road tile) -> props -> buildings/vehicles/characters (depth by sy).
    for (let y = 0; y < GRID_H; y++) for (let x = 0; x < GRID_W; x++) {
      const { sx, sy } = iso(x, y)
      const isPark = LOCATIONS.find(l => l.id === 'park')!.tiles.some(t => t.x === x && t.y === y)
      // Paved path through the park centre (x=10 column), not just grass.
      const kind = roadAt(x, y) ? (CROSSWALKS.has(`${x},${y}`) ? 'crosswalk' : roadKind(x, y)) : isPark && x === 10 ? 'paving' : isPark ? 'park' : sidewalkAt(x, y) ? 'sidewalk' : 'paving'
      // V5 tile variants: deterministic per-tile variant so grass/paving/
      // park/sidewalk are not one repeated texture across the whole map.
      // Roads keep a single texture so centrelines stay continuous.
      const variantKinds = ['grass', 'paving', 'park', 'sidewalk']
      const v = (x * 7 + y * 13) % 4
      const tileKey = variantKinds.includes(kind) && v !== 0 ? `tile-${kind}-v${v}` : `tile-${kind}`
      const im = this.add.image(sx, sy, tileKey).setOrigin(0.5, 0.5).setDepth(sy)
      im.texture.setFilter(Phaser.Textures.FilterMode.NEAREST)
    }
    // Subtle manhole covers on road tiles only, at ground depth (+0.05),
    // so they never float above buildings or cover a doorway.
    for (const [mx, my] of [[12, 7], [10, 11], [14, 5]] as const) {
      const p = iso(mx, my)
      const mh = this.add.ellipse(p.sx, p.sy, 12, 6, 0x27272a, 0.8).setDepth(p.sy + 0.05)
      mh.setStrokeStyle(1, 0x52525b)
    }
    // Buildings, each on its real map location; entrances stay walkable.
    for (const loc of LOCATIONS) {
      const xs = loc.tiles.map(t => t.x), ys = loc.tiles.map(t => t.y)
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2
      const { sx, sy } = iso(cx, cy)
      if (loc.id === 'residential') {
        // Generated house (one flipped for variety) + procedural apartment.
        // The three buildings stand on the footprint's west edge, not
        // its centre: centred at (3.5,11)/(5,12)/(4,11.5) their
        // 144px sprites spanned screen x 168-328 at depths 313-353,
        // in front of the shop entrance north-west of them — a lone
        // shopper at the old (3,9) entrance (depth 274, body at
        // screen x 274-302) had every opaque pixel inside a house
        // or apartment sprite, and shoppers vanished for whole
        // trips and shifts. The townhall entrance was moved in
        // front of its building for the same reason; here the
        // occluders move instead, because the shop entrance cannot
        // go in front of the houses without leaving the shop. West
        // anchors keep the same back-to-front layering (house,
        // apartment, flipped house) with sprite right edges at
        // screen x 248-264, clear of every shop-entrance slot at
        // the moved (4,9) entrance (body x 274-366). Sleepers at
        // the residential entrance (6,12) render in front of all
        // three either way (depth 370).
        const h1 = iso(3, 12); this.shadow(h1.sx, h1.sy + 2, h1.sy + 0.1, 2.2); this.buildingImg('house', h1.sx, h1.sy + 8, h1.sy + 1, 135, 'building-house')
        const h2 = iso(3.5, 12.5); this.shadow(h2.sx, h2.sy + 2, h2.sy + 0.1, 2.2)
        if (this.textures.exists('v3-building-house')) { const s = 135 / (this.textures.get('v3-building-house').source[0].width || 240); this.img('v3-building-house', h2.sx, h2.sy + 8, h2.sy + 1, -s, s) }
        else this.img('building-house', h2.sx, h2.sy + 8, h2.sy + 1)
        const h3 = iso(3, 12.5); this.shadow(h3.sx, h3.sy + 2, h3.sy + 0.1, 2.2); this.img('building-apartment', h3.sx, h3.sy + 8, h3.sy + 1)
      } else if (loc.id === 'park') {
        const f = iso(9.5, 8.5); this.img('prop-fountain', f.sx, f.sy + 4, f.sy + 0.5)
        // Trees stand west of the entrance path, never south-east of
        // the entrance (10,8): the maple used to sit at (11,9) and the
        // pine at (11,8), so iso depth put both in front of every
        // agent standing at the entrance — the maple's canopy band
        // covered 23% of a lone agent's sprite (its legs, behind the
        // foliage and trunk) and up to 35% at southern slots, the pine
        // up to 22% at eastern ones, across ~44k Working/Socializing/
        // Conversing agent-minutes per 30k-minute run. The townhall
        // and bus entrances were moved in front of their buildings
        // for the same reason; the park's tall props move instead,
        // because the entrance anchors the x=10 path. Low props
        // (benches, the flowerbed) take the east tiles: they sit
        // below an entrance agent's feet or behind its depth.
        for (const [tx, ty, kind] of [[8, 8, 'oak'], [9, 8, 'maple'], [8, 9, 'blossom'], [9, 9, 'pine']] as const) { const p = iso(tx, ty); this.shadow(p.sx, p.sy + 2, p.sy + 0.1); this.img(`tree-${kind}`, p.sx, p.sy, p.sy + 0.5) }
        for (const [bx, by] of [[10, 9], [11, 9]] as const) { const p = iso(bx, by); this.img('prop-bench', p.sx, p.sy + 6, p.sy + 0.5) }
        // No flowerbed on the entrance tile (10,8): every park outing
        // stands there, so the bed sat under every socializing and
        // conversing agent (43,900 sampled agent-minutes in a
        // 30k-minute probe). The (11,8) bed and the fractional beds
        // flanking the fountain carry the planting instead.
        for (const [fx, fy] of [[11, 8]] as const) { const p = iso(fx, fy); this.img('prop-flowerbed', p.sx, p.sy + 4, p.sy + 0.5) }
        // Gathering spaces flanking the fountain, off-grid decoration only.
        for (const [fx, fy] of [[8.5, 8.5], [10.5, 8.5]] as const) { const p = iso(fx, fy); this.img('prop-flowerbed', p.sx, p.sy + 4, p.sy + 0.5) }
        const w = iso(8.5, 9.5); this.shadow(w.sx, w.sy + 2, w.sy + 0.1); this.img('tree-willow', w.sx, w.sy, w.sy + 0.5)
      } else if (loc.id === 'bus') {
        // Shelter at prop depth, not building depth. The entrance sits
        // south-east of the shelter tile (see map.ts), so waiting agents
        // render in front of the glass panel instead of behind it —
        // at the old road entrance north of the shelter the opaque
        // glass covered the lower 43% of every waiting sprite.
        this.shadow(sx, sy + 2, sy + 0.1, 1.8); this.img('prop-bus-shelter', sx, sy + 6, sy + 0.5); this.img('prop-sign', sx + 28, sy, sy + 0.5)
      } else {
        // Generated art is 240px wide; keep it narrower than the old 144px
        // procedural buildings would suggest, because adjacent footprints
        // are only ~2 tiles (~128px iso) apart and wider art overlaps neighbours.
        const targetW = loc.id === 'office' ? 120 : loc.id === 'townhall' ? 160 : loc.id === 'shop' ? 145 : 150
        this.shadow(sx, sy + 2, sy + 0.1, 2.6); this.buildingImg(loc.id, sx, sy + 8, sy + 1, targetW, `building-${loc.id}`)
        if (loc.id === 'townhall') this.img('prop-sign', sx + 40, sy, sy + 0.5)
        if (loc.id === 'cafe' || loc.id === 'restaurant') { const e = iso(loc.entrance.x, loc.entrance.y); this.img('prop-cafe-table', e.sx + 24, e.sy, e.sy + 0.5); this.img('prop-cafe-table', e.sx - 22, e.sy + 12, e.sy + 0.5) }
        if (loc.id === 'shop') this.img('prop-sign', sx + 36, sy, sy + 0.5)
      }
      const label = this.add.text(sx, sy - 130, loc.name, { fontSize: '11px', color: '#f8fafc', backgroundColor: '#111827' }).setOrigin(0.5)
      label.setDepth(sy + 3); label.setVisible(false); this.buildingLabels.push(label)
    }
    // Decorative apartment blocks on map corners (shortest paths between
    // entrances never detour there, so agents do not walk through them).
    // The south-east block stands at (21,13), not (20,14): at (20,14)
    // its 144px sprite spanned screen x 600-744 at depth 625, in
    // front of the townhall entrance (16,12) — a lone townhall
    // worker (body at screen x 594-622) lost 52% of its sprite to
    // the block, up to 71% at group slots, across ~30k Working
    // agent-minutes per 30k-minute run. The townhall entrance was
    // moved in front of the Town Hall itself, but the decorative
    // block south-east of it was never checked. At (21,13) the
    // sprite spans x 664-808, clear of every townhall slot (body
    // x 562-654).
    for (const [ax, ay] of [[1, 1], [21, 13]] as const) { const p = iso(ax, ay); this.shadow(p.sx, p.sy + 2, p.sy + 0.1, 2.4); this.img('building-apartment', p.sx, p.sy + 8, p.sy + 1) }
    // Street furniture, trees, and parked vehicles with directional orientation.
    // Lamps and parked cars sit on sidewalk tiles beside roads, never in
    // the carriageway itself (V3 put both on road tiles, blocking the
    // visual lane and letting agents appear to walk through parked cars).
    // Their tiles are blocked in walkableGrid (SOLID_PROP_TILES), so A*
    // routes around them instead of through them.
    // The office lamp stands at (16,6), not (15,6): (15,6) shares
    // the office entrance's screen column (both sx 768), so its
    // post rendered in front of a lone office worker's legs (7%
    // of the sprite, a 4px strip through both legs). The blue car
    // parks at (17,6), not (18,6): directly south of the
    // restaurant entrance it covered up to 14% of a diner's
    // sprite at group slots (the legs behind the car body, ~16k
    // Eating agent-minutes per 30k-minute run above 5% covered).
    // One tile west, both clear the entrances' slot columns.
    for (const [lx, ly] of [[0, 6], [21, 8], [9, 0], [11, 15], [5, 6], [16, 6]] as const) { const p = iso(lx, ly); this.img('prop-lamp', p.sx, p.sy, p.sy + 0.5) }
    for (const [cx2, cy2, kind, flip] of [[2, 6, 'car-red', 1], [17, 6, 'car-blue', -1], [11, 3, 'van', 1], [11, 12, 'car-yellow', -1]] as const) { const p = iso(cx2, cy2); this.shadow(p.sx, p.sy + 4, p.sy + 0.1, 1.6); this.img(`vehicle-${kind}`, p.sx, p.sy + 6, p.sy + 0.5, flip) }
    for (const [tx, ty, kind] of [[1, 6, 'pine'], [20, 8, 'oak'], [12, 12, 'blossom'], [19, 12, 'willow'], [1, 5, 'maple'], [19, 10, 'birch']] as const) { const p = iso(tx, ty); this.shadow(p.sx, p.sy + 2, p.sy + 0.1); this.img(`tree-${kind}`, p.sx, p.sy, p.sy + 0.5) }
    // V5 street-level props on sidewalk/ground tiles (never roads or doorways):
    // bins beside the cafe and office roads, planters by the shop and townhall.
    // The office bin stands at (13,6), not (14,6): directly south
    // of the office entrance (14,5) it rendered in front of the
    // western slots of the office shift, covering up to 22% of a
    // worker's sprite (the legs behind the bin, ~24k Working
    // agent-minutes per 30k-minute run above 5% covered). One
    // tile west it clears every slot's screen x. The townhall
    // planter stands at (18,12), not (17,12), for the same
    // reason: south-east of the townhall entrance it covered up
    // to 13% of a worker's sprite at group slots (the legs
    // behind the planter box).
    for (const [bx, by] of [[7, 6], [13, 6]] as const) { const p = iso(bx, by); this.img('prop-bin', p.sx, p.sy, p.sy + 0.5) }
    for (const [px, py] of [[2, 8], [18, 12]] as const) { const p = iso(px, py); this.img('prop-planter', p.sx, p.sy, p.sy + 0.5) }
    for (const a of engine.agents) this.ensureAgent(a.id)
    this.pathG = this.add.graphics()
    // The wheel clamp's floor must match fitView's floor (0.1): the
    // fitted zoom is below 0.5 whenever the city pane is narrow (both
    // panels open on a laptop window fits at ~0.31, a phone at ~0.22),
    // and with a higher floor the first zoom-out notch would clamp up
    // to it — scrolling to zoom out zooming in — while a small
    // zoom-in notch would jump straight to the floor instead of
    // easing up from the fitted zoom. Matching floors also keep the
    // fitted view reachable by zooming out after a panel opens and
    // shrinks the pane.
    // Zoom around the pointer, not the viewport centre: Phaser zooms
    // around the centre (midPoint is scroll + half viewport,
    // zoom-independent), so setZoom alone keeps only the centre tile
    // fixed and slides every off-centre tile away from the cursor —
    // zooming in on the cafe from the fitted view slid it 16px up
    // per notch and off the top of the screen entirely at full zoom
    // (screen y -120 with the cursor still at 152), so the building
    // the user was zooming into vanished. The world point under the
    // pointer is scroll + half viewport + (pointer - centre) / zoom,
    // so shifting scroll by (pointer - centre) * (1/z0 - 1/z1) keeps
    // that point under the cursor — the same glue the drag-pan fix
    // gives the grabbed tile. While following an agent update()
    // re-centres on it next frame, so the shift is moot there and
    // zoom stays centred on the agent.
    // Normalize dy to pixels first: Phaser passes the DOM deltaY
    // through raw, and its unit is the event's deltaMode — Chrome
    // sends a notch as 100 pixels (mode 0), Firefox as 3 lines
    // (mode 1), page-scrolling setups as 1 page (mode 2) — so the
    // raw value made one notch step 0.1 of zoom in Chrome but
    // 0.003 in Firefox, wheel zoom effectively dead there
    // (measured in a browser probe from zoom 0.5: pixel notch
    // 0.600, line notch 0.503, page notch 0.501). A line counts as
    // 33px (a 3-line notch ≈ Chrome's 100px notch) and a page as
    // the pane height, so a notch zooms the same in every browser.
    this.input.on('wheel', (p: Phaser.Input.Pointer, _o: any, _dx: number, dy: number) => { const cam = this.cameras.main; const mode = (p.event as WheelEvent).deltaMode; if (mode === 1) dy *= 33; else if (mode === 2) dy *= cam.height; const z0 = cam.zoom, z1 = Phaser.Math.Clamp(z0 - dy * 0.001, 0.1, 2.5); cam.scrollX += (p.x - cam.x - cam.width / 2) * (1 / z0 - 1 / z1); cam.scrollY += (p.y - cam.y - cam.height / 2) * (1 / z0 - 1 / z1); cam.setZoom(z1) })
    let dragging = false; let last: { x: number; y: number } | null = null; let downAt: { x: number; y: number } | null = null
    // Grabbing the map takes the camera back from follow mode: update()
    // re-centres on the followed agent every frame, so while followId
    // stayed set a drag adjusted the scroll and the next frame centred
    // it away again — panning after "Follow in City" was dead input,
    // with no way out in the city view itself (Reset Camera lives in
    // Settings). A plain click never starts a drag, so selecting a
    // sprite by clicking it keeps the follow.
    // A click is not a drag until the pointer has actually travelled:
    // the drag used to start on the first pointermove with the button
    // down, so the 1-3px of drift in an ordinary click (press, tiny
    // hand movement, release) started a "drag" — followId cleared,
    // the camera nudged by the drift, and the follow the user was
    // watching silently dropped because they clicked a sprite to
    // select it. The press point is recorded on pointerdown and the
    // drag starts only once the pointer is more than 4px from it;
    // `last` starts at the crossing point, so the map does not jump
    // by the threshold distance when the drag begins.
    // The cursor follows the same lifecycle: 'grab' while the map is
    // idle, 'grabbing' only while a drag is actually moving it. The
    // old code set 'grabbing' on every pointerdown and nothing ever
    // reset it, so after the first click anywhere the canvas cursor
    // stayed a closed hand forever, over sprites and empty ground
    // alike. pointerup and pointerupoutside (release off-canvas)
    // both end the drag and restore 'grab'.
    // Scroll is in world units, pointer movement in screen pixels, so
    // the pan delta must be divided by the zoom or the grabbed point
    // drifts away from the cursor: the raw delta moved the map by
    // delta * zoom screen pixels, and since fitView's zoom is never 1
    // (0.1-0.9 to fit the district, up to 2.5 on the wheel) the map
    // always lagged the cursor by 10-90% at the default view — drag
    // 200px and the city followed 85-180px — and raced 2.5x ahead of
    // it when zoomed in. Dividing by zoom keeps the tile under the
    // pointer glued to it at every zoom level.
    const endDrag = () => { dragging = false; downAt = null; last = null; this.pendingSelect = null; this.input.setDefaultCursor('grab') }
    this.input.setDefaultCursor('grab')
    // Only the primary button grabs the map or selects: the handlers
    // used to ignore which button was pressed, so a right-click on a
    // sprite or its label selected that agent (behind the context
    // menu the click opens) and a right- or middle-button drag
    // panned the camera and dropped a follow exactly like a left
    // drag, measured in a browser probe at 1400x900. Touch and pen
    // report button 0, so they keep working; the release handlers
    // below gate the same way, so releasing a second button during
    // a left press neither selects early nor ends the pan.
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => { if (p.button === 0) downAt = { x: p.x, y: p.y } })
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!p.isDown || !downAt) { if (dragging) endDrag(); return }
      if (!dragging) {
        if (Math.hypot(p.x - downAt.x, p.y - downAt.y) <= 4) return
        dragging = true; this.followId = null; last = { x: p.x, y: p.y }; this.input.setDefaultCursor('grabbing'); return
      }
      if (last) { const zoom = this.cameras.main.zoom; this.cameras.main.scrollX -= (p.x - last.x) / zoom; this.cameras.main.scrollY -= (p.y - last.y) / zoom; last = { x: p.x, y: p.y } }
    })
    // Selection is a click, not a press: the sprite's pointerdown
    // used to select immediately, so grabbing the map to pan it —
    // starting the drag on an agent, as most grabs in a crowded
    // district do — also switched the inspector to that agent
    // (measured in a browser probe: with Alice selected, a drag
    // starting on Ian's sprite panned the camera, scroll 268,125 ->
    // -61,-2, and left Ian selected, exactly as a plain click on
    // him did). The press now only records the candidate
    // (pendingSelect, set in ensureAgent) and the release selects
    // it only when no drag started — the same click/drag
    // distinction the threshold above gives the follow camera, so
    // a click still selects without dropping a follow. Releasing
    // off-canvas selects nothing, and a candidate whose agent left
    // the world mid-press is dropped rather than selected stale.
    // A canceled touch selects nothing either: Phaser routes
    // touchcancel (the browser or OS taking the gesture over — a
    // system gesture, an interruption, palm rejection) through the
    // same pointerup as a real release, flagging it wasCanceled,
    // so tapping Bob's label and having the touch canceled still
    // selected Bob, measured in a browser probe at 1400x900. The
    // cancel still ends the drag and clears the candidate via
    // endDrag; only the selection is skipped.
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => { if (p.button !== 0) return; if (!dragging && !p.wasCanceled && this.pendingSelect && engine.agents.some(a => a.id === this.pendingSelect)) useUI.getState().select(this.pendingSelect); endDrag() })
    this.input.on('pointerupoutside', (p: Phaser.Input.Pointer) => { if (p.button === 0) endDrag() })
    // A resize keeps the world point at the centre of the pane centred:
    // setViewport alone preserves scroll, so the view stays anchored to
    // the pane's top-left corner — collapsing the registry panel
    // (pane 736 -> 957px wide in a 1400px window) left the fitted city
    // ~70px left of centre with the extra space all on the right, and
    // shrinking the window cropped the city from the right and bottom
    // instead of around the point the user was looking at. Capture the
    // centre (scroll + half the old viewport, the midPoint definition)
    // and re-centre on it after setViewport; the old size comes from
    // the event's previousWidth/previousHeight, not cam.width —
    // Phaser's own CameraManager resize listener runs first and has
    // already setSize'd the camera to the new size, so reading
    // cam.width here captures the new centre and the re-centre is a
    // no-op (measured: the city stayed ~70px off centre). Zoom is
    // deliberately untouched, so a manual zoom/pan survives a resize.
    // While following an agent update() re-centres every frame anyway.
    this.scale.on('resize', (_gameSize: unknown, _baseSize: unknown, _displaySize: unknown, previousWidth: number, previousHeight: number) => { if (this.scale.width <= 0 || this.scale.height <= 0) return; const cam = this.cameras.main; const cx = cam.scrollX + previousWidth / 2, cy = cam.scrollY + previousHeight / 2; cam.setViewport(0, 0, this.scale.width, this.scale.height); cam.centerOn(cx, cy) })
    // The scene is live now — sceneRef is set and the camera actions
    // above reach it — so CityView may drop its loading text and show
    // the zoom buttons (see onSceneReady).
    const cb = readyCallback; readyCallback = null; cb?.()
  }
  ensureAgent(id: string) {
    const a = engine.agents.find(x => x.id === id)!; if (!a) return
    const index = engine.agents.indexOf(a)
    const existing = this.agentObjs.get(id)
    if (existing) {
      // A sprite's pixels are its role palette plus its list index
      // (hair style, skin and hair colour, skirt — see spritePixels),
      // and both can change under a live id: restore() replaces
      // engine.agents wholesale, so a save whose Alice is a Chef, or
      // whose agent order differs from this session's, restores the
      // same id with a new role or index. The textures are keyed by
      // id and makeSpriteTextures skips existing keys, so without
      // this the city kept drawing the pre-load sprite — Alice
      // worked at the restaurant in a Software Developer's blue top
      // while her registry avatar, rendered from the live role and
      // index, wore the Chef's whites and hat. Regenerate on drift,
      // the same remove-then-rebuild the prune path uses for agents
      // that leave the world; update() re-textures the sprite from
      // the regenerated keys on the same frame.
      if (existing.role !== a.role || existing.index !== index) {
        for (const dir of ['down', 'up', 'left', 'right'] as const) for (const frame of ['idle', 'idleB', 'walkA', 'walkB'] as const) {
          const key = `agent-${id}-${dir}-${frame}`
          if (this.textures.exists(key)) this.textures.remove(key)
        }
        this.makeSpriteTextures(a, index)
        existing.role = a.role; existing.index = index; existing.hitRows.clear()
      }
      return
    }
    this.makeSpriteTextures(a, index)
    const shadow = this.shadow(0, 0, 0, 0.8)
    const ring = this.add.image(0, 0, 'shadow').setOrigin(0.5, 1).setDepth(0).setScale(1.4, 1.4); ring.setTint(0xfacc15); ring.setAlpha(0.6); ring.setVisible(false)
    const sprite = this.add.sprite(0, 0, `agent-${a.id}-down-idle`).setOrigin(0.5, 1).setScale(1.15)
    sprite.texture.setFilter(Phaser.Textures.FilterMode.NEAREST)
    // Pixel-perfect hit test (see spritePixelOpaque): the default hit
    // area is the whole 48x64 frame, transparent corners included, and
    // slot-offset neighbours' frames overlap it — clicking this agent's
    // visible pixels selected a neighbour whose bounds covered the
    // point, and clicking empty ground inside the frame selected this
    // agent. The callback tests the pixel grid of the facing/frame
    // currently drawn, cached per combination (16 grids at most) so
    // pointermove hit checks stay cheap; Phaser's top-only picking
    // then falls through transparent pixels to the agent actually
    // visible at the point.
    sprite.setInteractive(new Phaser.Geom.Rectangle(0, 0, 48, 64), (_hitArea: Phaser.Geom.Rectangle, x: number, y: number) => {
      const o = this.agentObjs.get(a.id); if (!o) return false
      const key = `${o.facing}-${o.frame}`
      // Read the identity off the AgentObj, not the agent captured
      // when the sprite was created: restore() replaces the agent
      // objects, so the captured one's role is the pre-load role —
      // the hit test would keep testing the old sprite's pixels
      // (a Chef's hat brim clickable where the drawn sprite has
      // none, or the reverse) after ensureAgent regenerates the
      // textures for the restored role/index.
      let rows = o.hitRows.get(key)
      if (!rows) { rows = spritePixels(o.role, o.facing, o.frame, o.index).rows; o.hitRows.set(key, rows) }
      return spritePixelOpaque(rows, x, y)
    })
    // Record the press only; the pointerup handler in create()
    // selects it if the press turns out to be a click, not the
    // start of a pan drag.
    sprite.on('pointerdown', (p: Phaser.Input.Pointer) => { if (p.button === 0) this.pendingSelect = a.id })
    const label = this.add.text(0, -28, labelName(a.name), { fontSize: '10px', color: '#fff', backgroundColor: '#111827' }).setOrigin(0.5)
    // The label is clickable like the sprite: co-located agents'
    // labels spread into a grid far from their sprites (see
    // labelSlotOffset), so in a crowd the nameplate is the part that
    // identifies the agent, but only the sprite's opaque pixels
    // recorded a press — clicking Bob's label centre, 108 screen
    // px from his sprite, selected nobody in a browser probe. Same
    // pendingSelect press as the sprite, so a pan drag starting on a
    // label still pans instead of selecting. The hit callback reads
    // the label's current size: the text gains a state line (and a
    // Paused suffix) after creation, so a hit area snapshotted from
    // the name-only label would miss the lower half actually drawn.
    // Depth still decides overlaps: update() lowers a label behind
    // any front sprite it covers, so that sprite keeps its clicks.
    label.setInteractive(new Phaser.Geom.Rectangle(0, 0, 1, 1), (_hitArea: Phaser.Geom.Rectangle, x: number, y: number) => x >= 0 && y >= 0 && x <= label.width && y <= label.height)
    label.on('pointerdown', (p: Phaser.Input.Pointer) => { if (p.button === 0) this.pendingSelect = a.id })
    this.agentObjs.set(id, { sprite, shadow, ring, label, prevX: a.pos.x, prevY: a.pos.y, facing: 'down', frame: 'idle', timer: 0, role: a.role, index, hitRows: new Map() })
  }
  follow(id: string) { this.followId = id }
  focusTile(x: number, y: number) { const { sx, sy } = iso(x, y); this.cameras.main.centerOn(sx, sy); this.followId = null }
  resetView() { this.fitView(); this.followId = null }
  // Keyboard pan/zoom, the equivalents of the drag and the wheel:
  // pan steps are screen pixels, so divide by zoom like the drag
  // does, and panning takes the camera back from follow mode for
  // the same reason grabbing the map does. Zoom is centre-anchored
  // (setZoom zooms around the viewport centre; while following,
  // update() re-centres on the agent, so it zooms on them) and
  // clamps to the wheel's 0.1-2.5 range.
  panBy(dx: number, dy: number) { const cam = this.cameras.main; this.followId = null; cam.scrollX += dx / cam.zoom; cam.scrollY += dy / cam.zoom }
  zoomBy(factor: number) { const cam = this.cameras.main; cam.setZoom(Phaser.Math.Clamp(cam.zoom * factor, 0.1, 2.5)) }
  update(_time: number, delta: number) {
    const ui = useUI.getState()
    engine.paused = ui.paused; engine.speed = ui.speed
    this.buildingLabels.forEach(l => l.setVisible(ui.showLocationLabels))
    // Clamp the frame delta: Phaser's delta is wall time since the last
    // frame, so returning to a hidden tab (or a long pause) would otherwise
    // advance the whole absence in a single step — the clock jumping hours,
    // activities completing en masse and energy/hunger draining, while
    // movement advances only one tile per frame. At 100ms the sim
    // effectively pauses while the tab is hidden; normal frames (~16ms)
    // are unaffected.
    if (!ui.paused) engine.step((Math.min(delta, 100) / 1000) * ui.speed, this.acc)
    // Prune sprites of agents that no longer exist. Loading a save
    // replaces engine.agents wholesale, so without this an agent added
    // after that save was made kept a frozen ghost sprite, shadow, ring
    // and name label on screen forever: the loop below only visits
    // current agents, so nothing ever removed the orphan objects.
    // (Also clears a stale selected path line for the same reason.)
    const liveIds = new Set(engine.agents.map(a => a.id))
    for (const [id, o] of this.agentObjs) {
      if (liveIds.has(id)) continue
      o.sprite.destroy(); o.shadow.destroy(); o.ring.destroy(); o.label.destroy()
      this.agentObjs.delete(id)
      // Free the agent's generated textures too: makeSpriteTextures
      // registers 16 of them per agent (4 dirs x 4 frames) in the
      // Texture Manager, and destroying the sprite does not unregister
      // them — loading a save that drops agents left 16 orphan
      // textures per pruned agent behind (384 -> 544 agent textures
      // over 10 add/load cycles in a probe), growing texture memory
      // for the whole session. Regeneration is safe: makeSpriteTextures
      // re-creates any missing key if the agent comes back in a later
      // load.
      for (const dir of ['down', 'up', 'left', 'right'] as const) for (const frame of ['idle', 'idleB', 'walkA', 'walkB'] as const) {
        const key = `agent-${id}-${dir}-${frame}`
        if (this.textures.exists(key)) this.textures.remove(key)
      }
      if (ui.selectedId === id) this.pathG?.clear()
    }
    // Agents sharing a tile get distinct screen offsets (see
    // tileSlotOffset): activities stand every agent exactly on its
    // entrance tile, so without this the office shift, the bus queue
    // and every conversing pair rendered as one sprite hiding the
    // rest. Walking agents belong in the groups too: the old code
    // excluded them on the assumption they only share a tile in
    // passing, but agents who start the same walk on the same tick
    // — same origin, same destination, same speed — move in exact
    // lockstep for the whole walk. At spawn all 24 agents split
    // into two such groups (18 commuting to the bus stop, 6
    // shopping), and in a 20k-minute probe on three seeds
    // 13.5-14.2% of walking
    // agent-minutes were spent at a position another walking agent
    // occupied exactly, in groups of up to 18 — one sprite and one
    // name label hiding the rest of the group, and only the top
    // sprite clickable. Slots sort by agent id so the layout is
    // stable frame to frame.
    const slotOffsets = new Map<string, { dx: number; dy: number }>()
    const tileGroups = new Map<string, string[]>()
    for (const a of engine.agents) {
      const k = `${Math.round(a.pos.x)},${Math.round(a.pos.y)}`
      const group = tileGroups.get(k) ?? []
      group.push(a.id); tileGroups.set(k, group)
    }
    for (const group of tileGroups.values()) {
      group.sort()
      group.forEach((id, slot) => slotOffsets.set(id, tileSlotOffset(slot, group.length)))
    }
    // Name labels spread on their own grid (see labelSlotOffset):
    // at the sprite slots they covered each other — a conversing
    // pair's labels sit 22px apart against ~60px of two-line text
    // with an opaque background, so one name hid part of the other
    // for every pair and group. Set each label's text first so its
    // measured width is this frame's, then space each group's
    // labels by its widest label.
    // The label stack anchors to the group's top sprite row, not
    // to each agent's own gy: labelSlotOffset's rows stack upward
    // from the bottom row, so anchoring every label to the
    // northernmost sprite's gy keeps the lowest label clear of
    // every sprite top in the group. Anchoring to each agent's
    // own gy with a centred grid let southern label rows descend
    // into the sprite band and cover heads and torsos (72% of
    // stationary group-minutes in a 20k-minute probe, up to 74%
    // of one sprite). A lone agent anchors to itself.
    // A label can still land on a neighbouring entrance's sprite
    // — the residential label stack reaches the shop entrance
    // 80px north — so a label whose rect overlaps a sprite rect
    // drops behind that sprite (depth cap below): the sprite
    // stays fully visible and the label shows around it, instead
    // of the label's opaque background hiding the agent. Labels
    // otherwise keep depth gy + 3, in front of the building at
    // their tile. Sprite rects are the 48x64 frame at scale 1.15
    // (55.2x73.6), origin at the feet.
    const labelOffsets = new Map<string, { dx: number; dy: number }>()
    const labelAnchorY = new Map<string, number>()
    // A paused agent's label says so in both modes: the sprite keeps
    // blinking while step() skips the agent, so without this a frozen
    // agent in the city looked exactly like a live one standing still.
    for (const a of engine.agents) { this.ensureAgent(a.id); this.agentObjs.get(a.id)!.label.setText(ui.showStateLabels ? `${labelName(a.name)}\n${a.state}${a.paused ? ' · Paused' : ''}` : `${labelName(a.name)}${a.paused ? ' · Paused' : ''}`) }
    const spriteGeom = engine.agents.map(a => { const p = iso(a.pos.x, a.pos.y); const so = slotOffsets.get(a.id) ?? { dx: 0, dy: 0 }; return { id: a.id, gx: p.sx + so.dx, gy: p.sy + so.dy } })
    const geomById = new Map(spriteGeom.map(s => [s.id, s]))
    for (const group of tileGroups.values()) {
      if (group.length < 2) continue
      const maxW = Math.max(...group.map(id => this.agentObjs.get(id)!.label.width))
      const maxH = Math.max(...group.map(id => this.agentObjs.get(id)!.label.height))
      const topGy = Math.min(...group.map(id => geomById.get(id)!.gy))
      group.forEach((id, slot) => { labelOffsets.set(id, labelSlotOffset(slot, group.length, maxW, maxH)); labelAnchorY.set(id, topGy) })
    }
    const labelGeom = new Map<string, { lx: number; ly: number; lw: number; lh: number; depth: number }>()
    for (const s of spriteGeom) {
      const o = this.agentObjs.get(s.id)!
      const lo = labelOffsets.get(s.id) ?? { dx: 0, dy: 0 }
      labelGeom.set(s.id, { lx: s.gx + lo.dx, ly: (labelAnchorY.get(s.id) ?? s.gy) - 88 + lo.dy, lw: o.label.width, lh: o.label.height, depth: s.gy + 3 })
    }
    for (const lg of labelGeom.values()) {
      for (const s of spriteGeom) {
        const sDepth = s.gy + 2
        if (sDepth >= lg.depth) continue
        const overlapX = Math.min(lg.lx + lg.lw / 2, s.gx + 27.6) - Math.max(lg.lx - lg.lw / 2, s.gx - 27.6) > 0
        const overlapY = Math.min(lg.ly + lg.lh / 2, s.gy) - Math.max(lg.ly - lg.lh / 2, s.gy - 73.6) > 0
        if (overlapX && overlapY) lg.depth = Math.min(lg.depth, sDepth - 0.5)
      }
    }
    // Screen x per agent, slot offset included: a conversing agent
    // faces its partner by comparing these (see conversingFacing),
    // and the partner may be visited later in the loop below.
    const gxById = new Map<string, number>()
    for (const a of engine.agents) gxById.set(a.id, iso(a.pos.x, a.pos.y).sx + (slotOffsets.get(a.id)?.dx ?? 0))
    for (const a of engine.agents) {
      this.ensureAgent(a.id)
      const o = this.agentObjs.get(a.id)!; const { sx, sy } = iso(a.pos.x, a.pos.y)
      const off = slotOffsets.get(a.id) ?? { dx: 0, dy: 0 }
      const gx = sx + off.dx, gy = sy + off.dy
      const dx = a.pos.x - o.prevX, dy = a.pos.y - o.prevY, moving = Math.abs(dx) + Math.abs(dy) > 0.001
      const conversing = a.state === 'Conversing'
      if (moving) {
        o.facing = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up')
        o.timer += delta; if (o.timer > 160) { o.timer = 0; o.frame = o.frame === 'walkA' ? 'walkB' : 'walkA' }
      } else if (conversing) {
        // Face the partner, not the direction of arrival: facing only
        // changed while moving, so a conversing agent kept whatever
        // direction its last walk step took — in a 30k-minute probe
        // 83-86% of conversation pair-minutes had neither agent facing
        // the other and 60-67% of conversing agent-minutes showed the
        // back of the head ('up', from a northbound arrival walk), so
        // chats read as two agents bouncing back-to-back. The partner
        // is the one the engine's conv map names; a restored agent
        // whose timers a load cleared has none until the release
        // guard runs, and keeps its facing for that one tick.
        const partnerId = engine.conversationPartner(a.id)
        const partnerGx = partnerId ? gxById.get(partnerId) : undefined
        if (partnerGx !== undefined) o.facing = conversingFacing(gx, partnerGx)
        // Interaction animation: small bounce, only during a real conversation.
        o.timer += delta; if (o.timer > 300) { o.timer = 0; o.frame = o.frame === 'idle' ? 'walkA' : 'idle' }
      } else {
        // V5 idle animation: blink — idle -> idleB (eyes closed, arms
        // raised 1px) briefly, roughly once a second, not a frozen sprite.
        if (o.frame === 'walkA' || o.frame === 'walkB') { o.frame = 'idle'; o.timer = 0 }
        o.timer += delta
        if (o.frame === 'idle' && o.timer > 900) { o.frame = 'idleB'; o.timer = 0 }
        else if (o.frame === 'idleB' && o.timer > 180) { o.frame = 'idle'; o.timer = 0 }
      }
      o.prevX = a.pos.x; o.prevY = a.pos.y
      o.sprite.setTexture(`agent-${a.id}-${o.facing}-${o.frame}`)
      const bounce = conversing && o.frame === 'walkA' ? -2 : 0
      o.sprite.setPosition(gx, gy + bounce); o.sprite.setDepth(gy + 2)
      o.shadow.setPosition(gx, gy); o.shadow.setDepth(gy + 0.1)
      o.ring.setPosition(gx, gy); o.ring.setDepth(gy + 0.15); o.ring.setVisible(ui.selectedId === a.id)
      const lg = labelGeom.get(a.id)!
      o.label.setPosition(lg.lx, lg.ly); o.label.setDepth(lg.depth)
      if (ui.showPaths && ui.selectedId === a.id && a.path.length && this.pathG) {
        // Depth from the whole route, not the agent's tile (see
        // pathLineDepth): at agent sy + 0.4 the line rendered under
        // every ground tile south of the agent and disappeared.
        // Start at the sprite's feet (gx, gy), not the bare tile
        // centre: a selected agent walking in a lockstep group is
        // slot-offset from its exact position, and the line used to
        // start beside the sprite it belongs to.
        this.pathG.clear(); this.pathG.lineStyle(2, 0xfacc15, 0.9); this.pathG.setDepth(pathLineDepth([sy, ...a.path.map(p => iso(p.x, p.y).sy)])); this.pathG.beginPath(); this.pathG.moveTo(gx, gy)
        for (const p of a.path) { const pp = iso(p.x, p.y); this.pathG.lineTo(pp.sx, pp.sy) } this.pathG.strokePath()
      } else if (this.pathG && ui.selectedId === a.id) { this.pathG.clear() }
    }
    // A followed agent can leave the world under the camera: loading a
    // save replaces engine.agents wholesale, so the id may name nobody.
    // Drop the follow then instead of keeping a stale id — left set, it
    // silently resumed following if a later load brought the id back,
    // moving the camera with no user action.
    // Centre on the sprite's slot-offset feet (gx, gy), not the bare
    // tile centre: co-located agents are spread by tileSlotOffset, so
    // the sprite the user is following sits up to 32px from its tile
    // centre — in a 20,000-minute probe 90.7% of agent-minutes were
    // slot-offset, so centring the tile left the followed agent off
    // centre almost all of the time, jumping sideways whenever its
    // group grew or shrank and its slot changed. The ring, shadow,
    // label and path line already anchor to gx/gy; the follow camera
    // was the one surface still reading the un-offset position.
    if (this.followId) { const g = geomById.get(this.followId); if (!g) this.followId = null; else this.cameras.main.centerOn(g.gx, g.gy) }
    if (_time - this.lastSync > 500) { this.lastSync = _time; ui.sync() }
  }
}
