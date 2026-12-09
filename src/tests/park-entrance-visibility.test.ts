import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { LOCATIONS, walkableGrid } from '../simulation/map'
import { astar } from '../simulation/pathfinding'
import { spritePixels, tileSlotOffset } from '../city/sprites'

// Regression: the park's maple sat at (11,9) and its pine at (11,8),
// south-east of the park entrance (10,8). Iso depth grows with x+y,
// so both trees rendered in front of every agent standing at the
// entrance: the maple's canopy band and trunk covered 23% of a lone
// agent's sprite (its legs, behind the foliage) and up to 35% at
// southern slots, the pine up to 22% at eastern ones — across ~44k
// Working/Socializing/Conversing agent-minutes per 30k-minute run
// on three seeds (Charlie, Diana, George and Tara work at the park,
// and half of all socializing happens there). The townhall and bus
// entrances were moved in front of their buildings for the same
// reason, but the park test coverage excluded the park ("props,
// different anchors"), so its trees were never checked. The trees
// now stand west of the entrance path (oak/blossom/maple/pine on
// the x=8/9 columns, behind the entrance depth or clear of its
// screen x), and low props — benches, the flowerbed — take the
// east tiles, where they sit below an entrance agent's feet.
const iso = (x: number, y: number) => ({ sx: 480 + (x - y) * 32, sy: 80 + (x + y) * 16 })

// Opaque cells per park prop texture, replicating the painters in
// textures.ts (their rng only picks colours). Oak/blossom canopy
// and willow strands use bounding geometry, which overestimates
// coverage — safe for a visibility assertion.
function cells(kind: string): Set<string> {
  const s = new Set<string>()
  const rect = (x0: number, y0: number, x1: number, y1: number) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) s.add(`${x},${y}`) }
  if (kind === 'oak' || kind === 'blossom') { rect(11, 10, 13, 31); rect(2, 2, 21, 23) }
  if (kind === 'pine') { rect(11, 10, 13, 31); for (let tier = 0; tier < 3; tier++) { const y0 = 4 + tier * 7, w = 10 - tier * 2; for (let y = y0; y < y0 + 7; y++) for (let x = 12 - (y - y0) - 1; x <= 12 + (y - y0); x++) if (x >= 12 - w && x <= 12 + w) s.add(`${x},${y}`) } }
  if (kind === 'maple') { rect(11, 10, 13, 31); const layers: Array<[number, number]> = [[6, 10], [4, 14], [8, 18]]; for (const [y0, y1] of layers) for (let y = y0; y <= y1; y++) for (let x = 12 - (y - y0) - 2; x <= 12 + (y - y0) + 2; x++) if (x >= 2 && x <= 21) s.add(`${x},${y}`) }
  if (kind === 'willow') { rect(11, 10, 13, 31); rect(4, 5, 20, 23) }
  if (kind === 'bench') { rect(4, 18, 5, 27); rect(22, 18, 23, 27); rect(2, 22, 25, 24); rect(2, 18, 25, 20) }
  if (kind === 'flowerbed') { rect(1, 23, 26, 27); for (let i = 0; i < 10; i++) { s.add(`${3 + i * 2},21`); s.add(`${3 + i * 2},22`) } }
  if (kind === 'fountain') { for (let x = 2; x < 30; x++) { s.add(`${x},18`); s.add(`${x},19`) } rect(5, 14, 26, 17); rect(14, 8, 17, 14); s.add('15,6'); s.add('16,6'); s.add('15,7') }
  return s
}

// Park props as PhaserScene places them: [kind, tileX, tileY,
// drawYoffset, textureW, textureH]. All draw at prop depth sy+0.5.
const TREES: Array<[string, number, number, number, number, number]> = [
  ['oak', 8, 8, 0, 48, 64], ['maple', 9, 8, 0, 48, 64], ['blossom', 8, 9, 0, 48, 64], ['pine', 9, 9, 0, 48, 64], ['willow', 8.5, 9.5, 0, 48, 64],
]
const PROPS: Array<[string, number, number, number, number, number]> = [
  ...TREES,
  ['fountain', 9.5, 8.5, 4, 64, 40],
  ['bench', 10, 9, 6, 56, 56], ['bench', 11, 9, 6, 56, 56],
  ['flowerbed', 11, 8, 4, 56, 56], ['flowerbed', 8.5, 8.5, 4, 56, 56], ['flowerbed', 10.5, 8.5, 4, 56, 56],
]

// Fraction of a park-entrance agent's opaque sprite pixels covered
// by props rendering in front of it (prop depth sy+0.5 > agent gy+2).
function coveredFraction(props: typeof PROPS, dx: number, dy: number): number {
  const park = LOCATIONS.find(l => l.id === 'park')!
  const e = iso(park.entrance.x, park.entrance.y)
  const gx = e.sx + dx, gy = e.sy + dy
  const { rows } = spritePixels('Student', 'down', 'idle', 2)
  let total = 0, covered = 0
  for (let r = 0; r < 32; r++) for (let c = 0; c < 24; c++) {
    if (rows[r][c] === '.') continue
    total++
    const cx = gx + (c * 2 - 24) * 1.15 + 1.15
    const cy = gy + (r * 2 - 64) * 1.15 + 1.15
    for (const [kind, tx, ty, yOff, w, h] of props) {
      const p = iso(tx, ty)
      if (p.sy + 0.5 <= gy + 2) continue
      const tc = Math.floor((cx - (p.sx - w / 2)) / 2)
      const tr = Math.floor((cy - (p.sy + yOff - h)) / 2)
      if (cells(kind).has(`${tc},${tr}`)) { covered++; break }
    }
  }
  return covered / total
}

describe('park entrance visibility', () => {
  it('no park tree covers an agent at the entrance, at any slot', () => {
    for (const count of [1, 2, 4, 8, 19, 24]) for (let slot = 0; slot < count; slot++) {
      const { dx, dy } = tileSlotOffset(slot, count)
      expect(coveredFraction(TREES, dx, dy), `tree coverage slot ${slot}/${count}`).toBe(0)
    }
  })

  it('a lone agent at the park entrance is fully visible, and groups lose only their feet to low props', () => {
    expect(coveredFraction(PROPS, 0, 0)).toBe(0)
    for (const count of [2, 4, 8, 19, 24]) for (let slot = 0; slot < count; slot++) {
      const { dx, dy } = tileSlotOffset(slot, count)
      // Pre-fix the maple alone covered 23-35% at most slots; what
      // remains is bench/fountain foreground at the feet (max ~11%
      // in a 19-agent crowd), never foliage over the legs.
      expect(coveredFraction(PROPS, dx, dy), `prop coverage slot ${slot}/${count}`).toBeLessThan(0.12)
    }
  })

  it('the moved trees block their tiles and the park stays reachable', () => {
    const g = walkableGrid()
    const park = LOCATIONS.find(l => l.id === 'park')!
    expect(g[8][9]).toBe(false) // maple at (9,8)
    expect(g[9][9]).toBe(false) // pine at (9,9)
    expect(g[9][11]).toBe(true) // bench at (11,9) stays a walkable path tile
    expect(g[park.entrance.y][park.entrance.x]).toBe(true)
    const home = LOCATIONS.find(l => l.id === 'residential')!.entrance
    const path = astar(g, home, park.entrance)
    expect(path.length).toBeGreaterThan(0)
    for (const p of path) expect(`${p.x},${p.y}`).not.toBe('9,8')
  })

  it('a pre-fix save with an agent on the old bench tile (9,8) loads onto walkable ground', () => {
    const e = new SimEngine(42)
    const snap = JSON.parse(JSON.stringify(e.snapshot()))
    const charlie = snap.agents.find((a: any) => a.name === 'Charlie')
    charlie.pos = { x: 9, y: 8 }; charlie.state = 'Idle'; charlie.path = []; charlie.dest = null
    charlie._target = undefined; charlie.activityUntil = 0; charlie.cooldownUntil = 0
    const e2 = new SimEngine(1)
    e2.restore(snap)
    const loaded = e2.agents.find(a => a.name === 'Charlie')!
    expect(`${Math.round(loaded.pos.x)},${Math.round(loaded.pos.y)}`).not.toBe('9,8')
    expect(walkableGrid()[Math.round(loaded.pos.y)][Math.round(loaded.pos.x)]).toBe(true)
  })
})
