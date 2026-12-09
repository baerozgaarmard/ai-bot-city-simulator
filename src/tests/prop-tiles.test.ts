import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { astar } from '../simulation/pathfinding'
import { LOCATIONS, SOLID_PROP_TILES, walkableGrid } from '../simulation/map'

// Regression: walkableGrid blocked only building tiles, so A* routed
// agents through the solid props PhaserScene draws on open ground —
// the parked car at (17,6) directly south of the restaurant entrance
// and the blossom tree at (12,12) on the straight route to the
// townhall. In a 30k-minute probe agents spent 1,937 sampled
// agent-minutes on the car tile and 1,873 on the tree tile, walking
// through a parked car to reach the restaurant door. Solid prop
// tiles are now blocked in the grid, so routes detour around props
// the way they already detour around buildings.
describe('solid prop tiles', () => {
  const solid = new Set(SOLID_PROP_TILES.map(([x, y]) => `${x},${y}`))

  it('blocks solid props but keeps entrances, benches and manholes walkable', () => {
    const g = walkableGrid()
    for (const [x, y] of SOLID_PROP_TILES) expect(g[y][x], `solid prop tile ${x},${y} walkable`).toBe(false)
    for (const loc of LOCATIONS) expect(g[loc.entrance.y][loc.entrance.x], `${loc.id} entrance blocked`).toBe(true)
    // Low/ground decoration stays walkable: park benches (the park
    // path runs over (10,9)) and the manhole decals.
    for (const [x, y] of [[10, 9], [11, 9], [12, 7], [10, 11], [14, 5]] as const) expect(g[y][x], `low prop tile ${x},${y} blocked`).toBe(true)
  })

  it('A* between every pair of entrances exists and avoids solid props', () => {
    const g = walkableGrid()
    for (const a of LOCATIONS) for (const b of LOCATIONS) {
      if (a.id === b.id) continue
      const path = astar(g, a.entrance, b.entrance)
      expect(path.length, `${a.id} -> ${b.id} has no path`).toBeGreaterThan(0)
      for (const p of path) expect(solid.has(`${p.x},${p.y}`), `${a.id} -> ${b.id} crosses solid prop ${p.x},${p.y}`).toBe(false)
    }
  })

  it('no agent stands or walks on a solid prop tile in a live run', () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    for (let i = 0; i < 6000; i++) {
      e.step(1, acc)
      for (const a of e.agents) {
        expect(solid.has(`${Math.round(a.pos.x)},${Math.round(a.pos.y)}`), `${a.name} on solid prop tile at t+${i + 1}`).toBe(false)
        for (const p of a.path) expect(solid.has(`${p.x},${p.y}`), `${a.name} path crosses solid prop ${p.x},${p.y}`).toBe(false)
      }
    }
    expect(e.completed).toBeGreaterThan(100)
  })

  it('a save with an agent on a car tile loads snapped to walkable ground', () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    for (let i = 0; i < 30; i++) e.step(1, acc)
    const snap = JSON.parse(JSON.stringify(e.snapshot()))
    const a0 = snap.agents[0]
    // Parked on the blue car south of the restaurant, as a save from
    // before the grid blocked prop tiles could hold mid-walk.
    a0.pos = { x: 17, y: 6 }; a0.state = 'Idle'; a0.path = []; a0.dest = null; a0._target = undefined; a0.activityUntil = 0; a0.cooldownUntil = 0
    const e2 = new SimEngine(99)
    e2.restore(snap)
    const a = e2.agents[0]
    expect(solid.has(`${Math.round(a.pos.x)},${Math.round(a.pos.y)}`)).toBe(false)
    expect(walkableGrid()[Math.round(a.pos.y)][Math.round(a.pos.x)]).toBe(true)
    const acc2 = { v: 0 }
    for (let i = 0; i < 300; i++) e2.step(1, acc2)
    expect(a.recentActions.length).toBeGreaterThan(0)
  })
})
