import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { astar } from '../simulation/pathfinding'
import { walkableGrid, LOCATIONS } from '../simulation/map'

// restore() re-routes a saved walk whose route revisits a tile: the
// stale-path repair used to check only that every waypoint was
// walkable and integer, adjacent to its neighbours, and that the
// route started at the agent and ended at the destination — so a
// hand-edited save with a route pacing between two tiles 1,500 times
// before heading to the office passed every check (3,015 waypoints
// against the 15-tile A* route), and the restored agent walked back
// and forth at its home tile for 300 sim-minutes, 101 of them at
// zero energy, because the exhaustion interrupt never fires while a
// path is non-empty. Live operation never produces such a route (A*
// shortest paths visit each tile at most once), so a looping route
// is stale by construction and is re-routed from where the agent
// stands.
describe('restore: path must not revisit a tile', () => {
  it('re-routes a looping walk instead of stranding the agent pacing at zero energy', () => {
    const e = new SimEngine(42)
    const s = e.snapshot()
    const a0 = s.agents[0]
    const office = LOCATIONS.find(l => l.id === 'office')!
    a0.pos = { x: 6, y: 12 }
    a0.state = 'Walking'
    a0.goal = 'Work'
    a0.dest = { ...office.entrance }
    ;(a0 as any)._target = { loc: office, state: 'Working', activity: 'Working at Office Building', durationMin: 90 }
    const loop: Array<{ x: number; y: number }> = []
    for (let i = 0; i < 1500; i++) loop.push({ x: 7, y: 12 }, { x: 6, y: 12 })
    const direct = astar(walkableGrid(), { x: 6, y: 12 }, office.entrance)
    a0.path = [...loop, ...direct]
    a0.activityUntil = 0
    a0.cooldownUntil = 0
    a0.energy = 50
    a0.hunger = 20
    const e2 = new SimEngine(7)
    e2.restore(structuredClone(s))
    const agent = e2.agents[0]
    // Re-routed to the direct A* chain: no tile visited twice.
    expect(agent.path).toEqual(direct)
    // And the walk arrives and works instead of pacing in place.
    const acc = { v: 0 }
    let zeroEnergyWalking = 0
    for (let i = 0; i < 60; i++) {
      e2.step(1, acc)
      if (agent.state === 'Walking' && agent.energy <= 0) zeroEnergyWalking++
    }
    expect(zeroEnergyWalking).toBe(0)
    expect(agent.state).toBe('Working')
    expect(agent.pos).toEqual(office.entrance)
  })

  it('keeps a valid route that visits each tile once', () => {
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

  it('keeps a real mid-walk save: fractional position partway to the next waypoint', () => {
    const e = new SimEngine(42)
    const s = e.snapshot()
    const a0 = s.agents[0]
    const office = LOCATIONS.find(l => l.id === 'office')!
    const route = astar(walkableGrid(), { x: 6, y: 12 }, office.entrance)
    const first = route[0]
    a0.pos = { x: 6 + (first.x - 6) * 0.4, y: 12 + (first.y - 12) * 0.4 }
    a0.state = 'Walking'
    a0.goal = 'Work'
    a0.dest = { ...office.entrance }
    ;(a0 as any)._target = { loc: office, state: 'Working', activity: 'Working at Office Building', durationMin: 90 }
    a0.path = route
    a0.activityUntil = 0
    a0.cooldownUntil = 0
    const e2 = new SimEngine(7)
    e2.restore(structuredClone(s))
    expect(e2.agents[0].path).toEqual(route)
    expect(e2.agents[0].pos).toEqual(a0.pos)
  })
})
