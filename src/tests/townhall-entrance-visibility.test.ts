import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { LOCATIONS } from '../simulation/map'
import { tileSlotOffset } from '../city/sprites'

// Regression: the Town Hall entrance sat at (15,9), on the north side
// of its footprint (tiles 15-17,10-11). Iso depth grows with x+y, so
// an agent standing there rendered at depth 466, behind the building
// sprite at depth 505 (anchored on the footprint centre) — with its
// whole 55x74 screen rect inside the building's rect. Hannah, Jack,
// Leo, Olivia and Wendy therefore vanished for every 90-minute shift
// (~39k Working agent-minutes per 30k-minute run on three seeds),
// name label (depth +3) and selection ring included, while office
// workers stood visibly in front of their building. Every other
// building entrance is on the front (south/east) side, where the
// agent depth clears the building's. The townhall entrance now sits
// at (16,12), south of the footprint, reached by a road spur down
// the building's west side.
const iso = (x: number, y: number) => ({ sx: 480 + (x - y) * 32, sy: 80 + (x + y) * 16 })

describe('building entrance visibility', () => {
  it('an agent at every building entrance renders in front of its building', () => {
    // Centre-anchored buildings (PhaserScene draws these at the
    // footprint centre with depth sy+1; agents draw at gy+2).
    // Residential draws individual houses and park/bus are props, so
    // they follow different anchors and are not covered here.
    for (const loc of LOCATIONS.filter(l => !['park', 'bus', 'residential'].includes(l.id))) {
      const xs = loc.tiles.map(t => t.x), ys = loc.tiles.map(t => t.y)
      const buildingDepth = iso((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2).sy + 1
      const e = iso(loc.entrance.x, loc.entrance.y)
      // Every slot of a co-located group must clear the building too:
      // slot dy shifts depth by up to 16px.
      for (const count of [1, 2, 5, 8]) for (let slot = 0; slot < count; slot++) {
        const agentDepth = e.sy + tileSlotOffset(slot, count).dy + 2
        expect(agentDepth, `${loc.id} entrance (${loc.entrance.x},${loc.entrance.y}) slot ${slot}/${count}`).toBeGreaterThan(buildingDepth)
      }
    }
  })

  it('a pre-fix save with a townhall worker at the old entrance loads onto the new one', () => {
    const e = new SimEngine(42)
    const snap = JSON.parse(JSON.stringify(e.snapshot()))
    const th = LOCATIONS.find(l => l.id === 'townhall')!
    const hannah = snap.agents.find((a: any) => a.name === 'Hannah')
    // Forge the old world: Working at the old (15,9) entrance.
    hannah.state = 'Working'; hannah.goal = 'Work'; hannah.intention = 'Work'
    hannah.activity = 'Working at Town Hall'; hannah.thought = 'Working at Town Hall.'
    hannah.pos = { x: 15, y: 9 }; hannah.dest = { x: 15, y: 9 }; hannah.path = []
    hannah.activityUntil = snap.simMinutes + 30; hannah.cooldownUntil = 0
    hannah._target = { loc: { ...th, entrance: { x: 15, y: 9 } }, state: 'Working', activity: 'Working at Town Hall', durationMin: 90 }
    const e2 = new SimEngine(1)
    e2.restore(snap)
    const loaded = e2.agents.find(a => a.name === 'Hannah')!
    expect(loaded.state).toBe('Working')
    expect(loaded.pos).toEqual({ x: 16, y: 12 })
    expect(loaded.dest).toEqual({ x: 16, y: 12 })
  })
})
