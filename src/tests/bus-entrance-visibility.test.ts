import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { LOCATIONS, walkableGrid, roadAt, graphNeighbours } from '../simulation/map'
import { astar } from '../simulation/pathfinding'
import { tileSlotOffset } from '../city/sprites'

// Regression: the Bus Stop entrance sat at (11,13), on the road north
// of the shelter tile (11,14). Iso depth grows with x+y, so a waiting
// agent there rendered at depth 466 behind the shelter sprite at
// depth 480.5 (anchored on the shelter tile, prop depth sy+0.5) —
// and the shelter's opaque glass panel covered the lower 32px (43%)
// of every waiting sprite, so the rush-hour queue read as heads and
// shoulders poking over the shelter roof. Agents spent ~31k
// Commuting/Working/Idle agent-minutes per 30k-minute run standing
// there on three seeds, with slot rows hiding 29-58% of each sprite.
// The entrance now sits at (12,14), south-east of the shelter, where
// every slot row renders in front of it; the south road extends to
// (12,13) to serve it.
const iso = (x: number, y: number) => ({ sx: 480 + (x - y) * 32, sy: 80 + (x + y) * 16 })

describe('bus stop entrance visibility', () => {
  it('an agent at the bus entrance renders in front of the shelter at every slot', () => {
    const bus = LOCATIONS.find(l => l.id === 'bus')!
    // PhaserScene draws the shelter at the shelter tile with depth sy+0.5;
    // agents draw at gy+2 (gy includes the slot offset).
    const shelterDepth = iso(bus.tiles[0].x, bus.tiles[0].y).sy + 0.5
    const e = iso(bus.entrance.x, bus.entrance.y)
    for (const count of [1, 2, 4, 8, 19, 24]) for (let slot = 0; slot < count; slot++) {
      const agentDepth = e.sy + tileSlotOffset(slot, count).dy + 2
      expect(agentDepth, `bus entrance (${bus.entrance.x},${bus.entrance.y}) slot ${slot}/${count}`).toBeGreaterThan(shelterDepth)
    }
  })

  it('the bus entrance is walkable, road-served and reachable', () => {
    const bus = LOCATIONS.find(l => l.id === 'bus')!
    const grid = walkableGrid()
    expect(grid[bus.entrance.y][bus.entrance.x]).toBe(true)
    expect(graphNeighbours(bus.entrance.x, bus.entrance.y).length).toBeGreaterThan(0)
    expect(roadAt(12, 13)).toBe(true)
    const home = LOCATIONS.find(l => l.id === 'residential')!.entrance
    expect(astar(grid, home, bus.entrance).length).toBeGreaterThan(0)
  })

  it('a pre-fix save with a commuter at the old entrance loads onto the new one', () => {
    const e = new SimEngine(42)
    const snap = JSON.parse(JSON.stringify(e.snapshot()))
    const bus = LOCATIONS.find(l => l.id === 'bus')!
    const ian = snap.agents.find((a: any) => a.name === 'Ian')
    // Forge the old world: Commuting at the old (11,13) entrance.
    ian.state = 'Commuting'; ian.goal = 'Commute'; ian.intention = 'Commute'
    ian.activity = 'Waiting for the bus'; ian.thought = 'Waiting for the bus at Bus Stop.'
    ian.pos = { x: 11, y: 13 }; ian.dest = { x: 11, y: 13 }; ian.path = []
    ian.activityUntil = snap.simMinutes + 10; ian.cooldownUntil = 0
    ian._target = { loc: { ...bus, entrance: { x: 11, y: 13 } }, state: 'Commuting', activity: 'Waiting for the bus', durationMin: 15 }
    const e2 = new SimEngine(1)
    e2.restore(snap)
    const loaded = e2.agents.find(a => a.name === 'Ian')!
    expect(loaded.state).toBe('Commuting')
    expect(loaded.pos).toEqual({ x: 12, y: 14 })
    expect(loaded.dest).toEqual({ x: 12, y: 14 })
  })
})
