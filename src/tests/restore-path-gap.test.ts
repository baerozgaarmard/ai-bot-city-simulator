import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { walkableGrid, GRID_W, GRID_H } from '../simulation/map'

// restore() re-routes a saved walk whose route skips tiles: the
// stale-path repair used to check only that every waypoint was walkable
// and that the route started at the agent and ended at the destination,
// so a hand-edited save with a two-waypoint route from the north road
// (10,2) to (17,5) passed every check — and the movement loop then
// walked the agent in a straight line to the far waypoint, through the
// office building at (16,4). Live operation never produces such a route
// (A* chains are adjacent throughout), so a gapped route is stale by
// construction and is re-routed from where the agent stands.
describe('restore: path waypoints must be adjacent', () => {
  it('re-routes a walk whose route skips tiles instead of letting the agent cut through a building', () => {
    const e = new SimEngine(42)
    const s = e.snapshot()
    const a0 = s.agents[0]
    a0.pos = { x: 10, y: 2 }
    a0.state = 'Walking'
    a0.dest = { x: 17, y: 5 }
    a0.path = [{ x: 10, y: 2 }, { x: 17, y: 5 }]
    a0.activityUntil = 0
    a0.cooldownUntil = 0
    delete (a0 as any)._target
    const e2 = new SimEngine(7)
    e2.restore(structuredClone(s))
    const agent = e2.agents[0]
    // Re-routed to a real chain: consecutive waypoints adjacent, ending
    // at the destination — not the two-point straight line.
    expect(agent.path.length).toBeGreaterThan(2)
    for (let i = 1; i < agent.path.length; i++) {
      expect(Math.abs(agent.path[i].x - agent.path[i - 1].x) + Math.abs(agent.path[i].y - agent.path[i - 1].y)).toBe(1)
    }
    expect(agent.path[agent.path.length - 1]).toEqual({ x: 17, y: 5 })
    // And the walk itself never leaves walkable tiles.
    const grid = walkableGrid()
    const acc = { v: 0 }
    for (let i = 0; i < 10; i++) {
      e2.step(1, acc)
      const rx = Math.round(agent.pos.x), ry = Math.round(agent.pos.y)
      expect(ry >= 0 && ry < GRID_H && rx >= 0 && rx < GRID_W && grid[ry][rx]).toBe(true)
    }
  })

  it('keeps a valid route whose waypoints are already adjacent', () => {
    const e = new SimEngine(42)
    const s = e.snapshot()
    const a0 = s.agents[0]
    a0.pos = { x: 6, y: 9 }
    a0.state = 'Walking'
    a0.dest = { x: 6, y: 3 }
    a0.path = [{ x: 6, y: 8 }, { x: 6, y: 7 }, { x: 6, y: 6 }, { x: 6, y: 5 }, { x: 6, y: 4 }, { x: 6, y: 3 }]
    a0.activityUntil = 0
    a0.cooldownUntil = 0
    delete (a0 as any)._target
    const e2 = new SimEngine(7)
    e2.restore(structuredClone(s))
    expect(e2.agents[0].path).toEqual(a0.path)
  })
})
