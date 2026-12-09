import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { LOCATIONS, walkableGrid, roadAt } from '../simulation/map'
import { spritePixels, tileSlotOffset } from '../city/sprites'
import { buildAllTextures } from '../city/textures'

// Regression: entrance visibility was only ever checked against each
// location's OWN building (townhall test) or its own props (park and
// bus tests), so neighbouring buildings and street props standing
// in front of an entrance were never measured. Iso depth grows
// with x+y, so anything drawn south-east of an entrance renders in
// front of the agents standing there — and three entrances sat
// behind foreground mass: a lone shopper at the shop entrance
// (3,9) had 100% of its sprite inside the residential houses and
// apartment centred south-east of it (~53k stationary
// agent-minutes per 30k-minute run on two seeds, shoppers and shop
// staff invisible for whole trips and shifts); a lone townhall
// worker lost 52% of its sprite to the decorative apartment at
// (20,14), up to 71% at group slots; and the office shift lost up
// to 22% to the bin directly south of its entrance, with the lamp
// post on its screen column and the restaurant's parked car
// covering diners' legs at group slots. The shop entrance now sits
// at (4,9) with the residential buildings on their footprint's
// west edge, the decorative block at (21,13), and the bin, lamp
// and car one tile off their entrances' slot columns. This test
// measures every entrance against every drawn object in front of
// it, the check whose absence let all four hide.

const iso = (x: number, y: number) => ({ sx: 480 + (x - y) * 32, sy: 80 + (x + y) * 16 })

// Capturing Phaser.Scene stand-in (as in prop-grounding.test.ts):
// records every painted cell per texture key.
const capturingScene = () => {
  const textures = new Map<string, { cells: Set<string>; rows: number; cols: number }>()
  const graphics = () => {
    const cells = new Set<string>()
    return {
      fillStyle: () => undefined,
      fillRect: (x: number, y: number, w: number, h: number) => {
        for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) cells.add(`${Math.floor(xx / 2)},${Math.floor(yy / 2)}`)
      },
      fillEllipse: () => undefined,
      generateTexture: (key: string, w: number, h: number) => { textures.set(key, { cells, rows: h / 2, cols: w / 2 }) },
      destroy: () => undefined,
    }
  }
  return { textures, scene: { textures: { exists: (k: string) => textures.has(k) }, add: { graphics } } as any }
}
const { textures, scene } = capturingScene()
buildAllTextures(scene)

interface Obj { key: string; label: string; cx: number; bottomY: number; depth: number; w: number; h: number; flip?: number }
const objs: Obj[] = []
const add = (key: string, label: string, cx: number, bottomY: number, depth: number, flip = 1) => {
  const t = textures.get(key)!; objs.push({ key, label, cx, bottomY, depth, w: t.cols * 2, h: t.rows * 2, flip })
}
// Every object PhaserScene.create() draws, at its anchor and depth
// (procedural buildings; the v3 house art is narrower than the
// procedural 144px house, so the procedural cells are the
// conservative measure, and every other v3 building sits behind
// its entrance by depth either way).
for (const loc of LOCATIONS) {
  const xs = loc.tiles.map(t => t.x), ys = loc.tiles.map(t => t.y)
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2
  const { sx, sy } = iso(cx, cy)
  if (loc.id === 'residential') {
    const h1 = iso(3, 12); add('building-house', 'house1', h1.sx, h1.sy + 8, h1.sy + 1)
    const h2 = iso(3.5, 12.5); add('building-house', 'house2', h2.sx, h2.sy + 8, h2.sy + 1, -1)
    const h3 = iso(3, 12.5); add('building-apartment', 'res-apt', h3.sx, h3.sy + 8, h3.sy + 1)
  } else if (loc.id === 'park') {
    const f = iso(9.5, 8.5); add('prop-fountain', 'fountain', f.sx, f.sy + 4, f.sy + 0.5)
    for (const [tx, ty, kind] of [[8, 8, 'oak'], [9, 8, 'maple'], [8, 9, 'blossom'], [9, 9, 'pine']] as const) { const p = iso(tx, ty); add(`tree-${kind}`, `park-${kind}`, p.sx, p.sy, p.sy + 0.5) }
    for (const [bx, by] of [[10, 9], [11, 9]] as const) { const p = iso(bx, by); add('prop-bench', `bench@${bx},${by}`, p.sx, p.sy + 6, p.sy + 0.5) }
    for (const [fx, fy] of [[11, 8], [8.5, 8.5], [10.5, 8.5]] as const) { const p = iso(fx, fy); add('prop-flowerbed', `flowerbed@${fx},${fy}`, p.sx, p.sy + 4, p.sy + 0.5) }
    const w = iso(8.5, 9.5); add('tree-willow', 'park-willow', w.sx, w.sy, w.sy + 0.5)
  } else if (loc.id === 'bus') {
    add('prop-bus-shelter', 'shelter', sx, sy + 6, sy + 0.5); add('prop-sign', 'bus-sign', sx + 28, sy, sy + 0.5)
  } else {
    add(`building-${loc.id}`, `building-${loc.id}`, sx, sy + 8, sy + 1)
    if (loc.id === 'townhall') add('prop-sign', 'townhall-sign', sx + 40, sy, sy + 0.5)
    if (loc.id === 'cafe' || loc.id === 'restaurant') { const e = iso(loc.entrance.x, loc.entrance.y); add('prop-cafe-table', `${loc.id}-tableE`, e.sx + 24, e.sy, e.sy + 0.5); add('prop-cafe-table', `${loc.id}-tableW`, e.sx - 22, e.sy + 12, e.sy + 0.5) }
    if (loc.id === 'shop') add('prop-sign', 'shop-sign', sx + 36, sy, sy + 0.5)
  }
}
for (const [ax, ay] of [[1, 1], [21, 13]] as const) { const p = iso(ax, ay); add('building-apartment', `apt@${ax},${ay}`, p.sx, p.sy + 8, p.sy + 1) }
for (const [lx, ly] of [[0, 6], [21, 8], [9, 0], [11, 15], [5, 6], [16, 6]] as const) { const p = iso(lx, ly); add('prop-lamp', `lamp@${lx},${ly}`, p.sx, p.sy, p.sy + 0.5) }
for (const [cx2, cy2, kind, flip] of [[2, 6, 'car-red', 1], [17, 6, 'car-blue', -1], [11, 3, 'van', 1], [11, 12, 'car-yellow', -1]] as const) { const p = iso(cx2, cy2); add(`vehicle-${kind}`, `${kind}@${cx2},${cy2}`, p.sx, p.sy + 6, p.sy + 0.5, flip) }
for (const [tx, ty, kind] of [[1, 6, 'pine'], [20, 8, 'oak'], [12, 12, 'blossom'], [19, 12, 'willow'], [1, 5, 'maple'], [19, 10, 'birch']] as const) { const p = iso(tx, ty); add(`tree-${kind}`, `${kind}@${tx},${ty}`, p.sx, p.sy, p.sy + 0.5) }
for (const [bx, by] of [[7, 6], [13, 6]] as const) { const p = iso(bx, by); add('prop-bin', `bin@${bx},${by}`, p.sx, p.sy, p.sy + 0.5) }
for (const [px, py] of [[2, 8], [18, 12]] as const) { const p = iso(px, py); add('prop-planter', `planter@${px},${py}`, p.sx, p.sy, p.sy + 0.5) }

const isBuilding = (o: Obj) => o.key.startsWith('building-')

// Fraction of an entrance agent's opaque sprite pixels covered by
// objects rendering in front of it (object depth > agent gy+2),
// split by whether the covering object is a building.
function covered(locId: string, dx: number, dy: number): { total: number; buildings: number } {
  const loc = LOCATIONS.find(l => l.id === locId)!
  const e = iso(loc.entrance.x, loc.entrance.y)
  const gx = e.sx + dx, gy = e.sy + dy
  const { rows } = spritePixels('Student', 'down', 'idle', 2)
  let total = 0, coveredTotal = 0, coveredBuildings = 0
  for (let r = 0; r < 32; r++) for (let c = 0; c < 24; c++) {
    if (rows[r][c] === '.') continue
    total++
    const cx = gx + (c * 2 - 24) * 1.15 + 1.15
    const cy = gy + (r * 2 - 64) * 1.15 + 1.15
    for (const o of objs) {
      if (o.depth <= gy + 2) continue
      const t = textures.get(o.key)!
      let tc = Math.floor((cx - (o.cx - o.w / 2)) / 2)
      if (o.flip === -1) tc = t.cols - 1 - tc
      const tr = Math.floor((cy - (o.bottomY - o.h)) / 2)
      if (t.cells.has(`${tc},${tr}`)) { coveredTotal++; if (isBuilding(o)) coveredBuildings++; break }
    }
  }
  return { total: coveredTotal / total, buildings: coveredBuildings / total }
}

describe('entrance visibility against all foreground objects', () => {
  it('a lone agent at every entrance is fully visible', () => {
    for (const loc of LOCATIONS) {
      expect(covered(loc.id, 0, 0).total, `${loc.id} lone agent covered`).toBe(0)
    }
  })

  it('no building covers an entrance agent at any slot, and groups lose only their feet to low props', () => {
    for (const loc of LOCATIONS) {
      for (const count of [2, 4, 5, 8, 13, 16, 19, 24]) for (let slot = 0; slot < count; slot++) {
        const { dx, dy } = tileSlotOffset(slot, count)
        const c = covered(loc.id, dx, dy)
        expect(c.buildings, `${loc.id} building coverage slot ${slot}/${count}`).toBe(0)
        // Pre-fix the shop entrance sat at 100% and townhall at
        // 52-71%; what remains anywhere is feet-level foreground
        // (cafe tables, the fountain basin), under the 12% the
        // park test already allows.
        expect(c.total, `${loc.id} coverage slot ${slot}/${count}`).toBeLessThan(0.12)
      }
    }
  })

  it('the moved props block their new tiles, their old tiles are walkable, and the shop entrance is a road tile', () => {
    const g = walkableGrid()
    for (const [x, y] of [[21, 13], [17, 6], [13, 6], [16, 6], [18, 12]] as const) expect(g[y][x], `moved prop tile ${x},${y} walkable`).toBe(false)
    for (const [x, y] of [[20, 14], [18, 6], [14, 6], [15, 6], [17, 12]] as const) expect(g[y][x], `old prop tile ${x},${y} blocked`).toBe(true)
    const shop = LOCATIONS.find(l => l.id === 'shop')!
    expect(shop.entrance).toEqual({ x: 4, y: 9 })
    expect(roadAt(shop.entrance.x, shop.entrance.y)).toBe(true)
    expect(g[shop.entrance.y][shop.entrance.x]).toBe(true)
  })

  it('a pre-fix save with a shop worker at the old entrance loads onto the new one', () => {
    const e = new SimEngine(42)
    const snap = JSON.parse(JSON.stringify(e.snapshot()))
    const shop = LOCATIONS.find(l => l.id === 'shop')!
    const ethan = snap.agents.find((a: any) => a.name === 'Ethan')
    ethan.state = 'Working'; ethan.goal = 'Work'; ethan.intention = 'Work'
    ethan.activity = 'Working at Corner Shop'; ethan.thought = 'Working at Corner Shop.'
    ethan.pos = { x: 3, y: 9 }; ethan.dest = { x: 3, y: 9 }; ethan.path = []
    ethan.activityUntil = snap.simMinutes + 30; ethan.cooldownUntil = 0
    ethan._target = { loc: { ...shop, entrance: { x: 3, y: 9 } }, state: 'Working', activity: 'Working at Corner Shop', durationMin: 90 }
    const e2 = new SimEngine(1)
    e2.restore(snap)
    const loaded = e2.agents.find(a => a.name === 'Ethan')!
    expect(loaded.state).toBe('Working')
    expect(loaded.pos).toEqual({ x: 4, y: 9 })
    expect(loaded.dest).toEqual({ x: 4, y: 9 })
  })

  it('a save with an agent on the decorative block’s new tile loads onto walkable ground', () => {
    const e = new SimEngine(42)
    const snap = JSON.parse(JSON.stringify(e.snapshot()))
    const a0 = snap.agents[0]
    a0.pos = { x: 21, y: 13 }; a0.state = 'Idle'; a0.path = []; a0.dest = null
    a0._target = undefined; a0.activityUntil = 0; a0.cooldownUntil = 0
    const e2 = new SimEngine(1)
    e2.restore(snap)
    const loaded = e2.agents[0]
    expect(`${Math.round(loaded.pos.x)},${Math.round(loaded.pos.y)}`).not.toBe('21,13')
    expect(walkableGrid()[Math.round(loaded.pos.y)][Math.round(loaded.pos.x)]).toBe(true)
  })
})
