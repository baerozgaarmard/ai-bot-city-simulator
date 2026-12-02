import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { walkableGrid, GRID_W, GRID_H } from '../simulation/map'

// Waypoints and destinations are tiles, so live operation only ever
// writes integer coordinates for them (A* chains, location entrances)
// — fractional coordinates exist only in pos, mid-walk. restore()'s
// stale-route repair checked waypoints and dest with Number.isFinite,
// which a fractional y passes, and then indexed the grid with it:
// this.grid[3.5] is undefined, so this.grid[3.5][x] threw a TypeError
// inside restore() — after this.agents had already been replaced, so
// the load alert claimed the world "was not loaded" while the live
// world had in fact been swapped for a half-repaired save. A
// fractional route or destination is stale data like any other:
// re-route it or drop the walk, never throw on it.
describe('restore: fractional route/destination coordinates are repaired, not thrown on', () => {
  it('re-routes a walk whose route has a fractional-y waypoint', () => {
    const e = new SimEngine(42)
    const s = e.snapshot()
    const a0 = s.agents[0]
    a0.pos = { x: 10, y: 2 }
    a0.state = 'Walking'
    a0.dest = { x: 14, y: 5 }
    a0.path = [{ x: 10, y: 3.5 }, { x: 14, y: 5 }]
    a0.activityUntil = 0
    a0.cooldownUntil = 0
    delete (a0 as any)._target
    const e2 = new SimEngine(7)
    expect(() => e2.restore(structuredClone(s))).not.toThrow()
    const agent = e2.agents[0]
    // Re-routed to a real integer chain ending at the destination.
    expect(agent.path.length).toBeGreaterThan(2)
    for (const p of agent.path) {
      expect(Number.isInteger(p.x)).toBe(true)
      expect(Number.isInteger(p.y)).toBe(true)
    }
    for (let i = 1; i < agent.path.length; i++) {
      expect(Math.abs(agent.path[i].x - agent.path[i - 1].x) + Math.abs(agent.path[i].y - agent.path[i - 1].y)).toBe(1)
    }
    expect(agent.path[agent.path.length - 1]).toEqual({ x: 14, y: 5 })
    // And the agent walks it on walkable tiles and gets on with its day.
    const grid = walkableGrid()
    const acc = { v: 0 }
    for (let i = 0; i < 120; i++) {
      e2.step(1, acc)
      const rx = Math.round(agent.pos.x), ry = Math.round(agent.pos.y)
      expect(ry >= 0 && ry < GRID_H && rx >= 0 && rx < GRID_W && grid[ry][rx]).toBe(true)
    }
    expect(agent.recentActions.length).toBeGreaterThan(0)
  })

  it('drops a walk whose destination has a fractional y instead of throwing', () => {
    const e = new SimEngine(42)
    const s = e.snapshot()
    const a0 = s.agents[0]
    a0.pos = { x: 10, y: 2 }
    a0.state = 'Walking'
    a0.dest = { x: 14, y: 5.5 }
    a0.path = [{ x: 10, y: 3 }, { x: 10, y: 4 }, { x: 10, y: 5 }, { x: 11, y: 5 }, { x: 12, y: 5 }, { x: 13, y: 5 }, { x: 14, y: 5 }]
    a0.activityUntil = 0
    a0.cooldownUntil = 0
    delete (a0 as any)._target
    const e2 = new SimEngine(7)
    expect(() => e2.restore(structuredClone(s))).not.toThrow()
    const agent = e2.agents[0]
    // No valid destination to re-route to: the walk is dropped and the
    // agent picks a fresh goal instead of standing Walking forever.
    expect(agent.dest === null || (Number.isInteger(agent.dest.x) && Number.isInteger(agent.dest.y))).toBe(true)
    const acc = { v: 0 }
    for (let i = 0; i < 120; i++) e2.step(1, acc)
    expect(Number.isFinite(agent.pos.x)).toBe(true)
    expect(Number.isFinite(agent.pos.y)).toBe(true)
    expect(agent.recentActions.length).toBeGreaterThan(0)
  })

  it('keeps a valid integer route and destination untouched', () => {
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
    expect(e2.agents[0].dest).toEqual({ x: 6, y: 3 })
  })
})
