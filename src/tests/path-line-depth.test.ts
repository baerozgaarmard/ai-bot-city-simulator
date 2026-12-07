import { describe, it, expect } from 'vitest'
import { pathLineDepth } from '../city/sprites'
import { astar } from '../simulation/pathfinding'
import { walkableGrid, LOCATIONS } from '../simulation/map'

// Regression: the selected agent's path line was drawn at depth
// agentSy + 0.4 — the depth rule's "just above ground" slot for the
// agent's own tile. But ground tiles carry depth = their own iso sy
// (80 + (x+y)*16), so every tile south of the agent has a higher
// depth and renders over the line: on the walk from the cafe (6,3)
// to the residential entrance (6,12) the line sat under all 9
// waypoint ground tiles and was invisible past the agent's own tile
// row. Path visualization only ever showed northbound walks. A
// single Graphics object has one depth, so the line takes the
// southernmost sy along the path + 0.4: above every ground tile it
// crosses, still below the agent sprites (sy + 2) standing on them.
const sy = (x: number, y: number) => 80 + (x + y) * 16

describe('path line depth', () => {
  it('clears the ground depth of every tile a real route crosses', () => {
    const grid = walkableGrid()
    for (const from of LOCATIONS) for (const to of LOCATIONS) {
      if (from.id === to.id) continue
      const path = astar(grid, from.entrance, to.entrance)
      expect(path.length, `${from.id} -> ${to.id} route`).toBeGreaterThan(0)
      const sys = [sy(from.entrance.x, from.entrance.y), ...path.map(p => sy(p.x, p.y))]
      const depth = pathLineDepth(sys)
      for (const tileSy of sys) expect(depth, `${from.id} -> ${to.id} over ground ${tileSy}`).toBeGreaterThan(tileSy)
      // Still under an agent standing on the southernmost crossed tile.
      expect(depth).toBeLessThan(Math.max(...sys) + 2)
    }
  })

  it('the old agent-tile depth buried a southbound line under its ground', () => {
    const cafe = LOCATIONS.find(l => l.id === 'cafe')!
    const home = LOCATIONS.find(l => l.id === 'residential')!
    const oldDepth = sy(cafe.entrance.x, cafe.entrance.y) + 0.4
    expect(oldDepth).toBeLessThan(sy(home.entrance.x, home.entrance.y))
  })

  it('the scene draws the path at the path depth, not the agent tile depth', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'city', 'PhaserScene.ts'), 'utf8')
    expect(src).toMatch(/pathG\.setDepth\(pathLineDepth\(/)
    expect(src).not.toMatch(/pathG\.setDepth\(sy \+ 0\.4\)/)
  })
})
