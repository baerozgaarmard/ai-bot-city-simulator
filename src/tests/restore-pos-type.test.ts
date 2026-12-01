import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { GRID_W, GRID_H, walkableGrid } from '../simulation/map'

// Drive the way the UI does: one ~60fps frame at a time, so each step's
// movement budget is 0.05 tiles. step(1, acc) moves up to 3 tiles at
// once and lands exactly on waypoints, which masks position-type bugs.
const driveFrames = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes * 60; i++) e.step(1 / 60, acc)
}

// restore()'s position snap checked Math.round(a.pos.x), which coerces:
// a hand-edited save with pos { x: '6', y: 3 } rounded to a walkable
// tile and was kept as-is, string and all. The movement loop then
// computed a.pos.x + dx / dist * remaining — string + number
// concatenates ('6' + 0.05 = '60.05', then '60-0.05', then NaN) — so
// the agent's position left the map within a few frames and it stayed
// Walking forever with a NaN position: never arriving, never
// completing a goal, its sprite at NaN coordinates. Live operation
// only ever writes numeric positions; a restored position must be
// numeric too, repaired like any other malformed position.
describe('restore() repairs non-numeric agent positions', () => {
  it('a save with string position coordinates loads with numeric ones and the agent walks', () => {
    const src = new SimEngine(42)
    const snap: any = src.snapshot()
    const a0 = snap.agents[0]
    a0.pos = { x: '6', y: 3 }
    a0.state = 'Idle'; a0.path = []; a0.dest = null; a0._target = undefined
    a0.activityUntil = 0; a0.cooldownUntil = 0; a0.activity = 'Deciding what to do next'
    const e = new SimEngine(7)
    e.restore(snap)
    const a = e.agents[0]
    expect(typeof a.pos.x).toBe('number')
    expect(typeof a.pos.y).toBe('number')
    expect(a.pos).toEqual({ x: 6, y: 3 })
    // Two sim-hours of UI-frame steps: the position must stay finite
    // and on the map, and the agent must get somewhere — before the
    // fix pos.x was the string '60-0.05NaN…' within minutes and the
    // agent never completed anything.
    driveFrames(e, 120)
    expect(Number.isFinite(a.pos.x)).toBe(true)
    expect(Number.isFinite(a.pos.y)).toBe(true)
    expect(Math.round(a.pos.x)).toBeGreaterThanOrEqual(0)
    expect(Math.round(a.pos.x)).toBeLessThan(GRID_W)
    expect(Math.round(a.pos.y)).toBeGreaterThanOrEqual(0)
    expect(Math.round(a.pos.y)).toBeLessThan(GRID_H)
    expect(a.recentActions.length).toBeGreaterThan(0)
  })
  it('a save with a non-numeric position snaps to a walkable tile and the agent runs', () => {
    const src = new SimEngine(42)
    const snap: any = src.snapshot()
    snap.agents[0].pos = { x: 'east', y: null }
    snap.agents[0].state = 'Idle'; snap.agents[0].path = []; snap.agents[0].dest = null; snap.agents[0]._target = undefined
    snap.agents[0].activityUntil = 0; snap.agents[0].cooldownUntil = 0
    const e = new SimEngine(7)
    e.restore(snap)
    const a = e.agents[0]
    expect(Number.isFinite(a.pos.x)).toBe(true)
    expect(Number.isFinite(a.pos.y)).toBe(true)
    expect(walkableGrid()[Math.round(a.pos.y)][Math.round(a.pos.x)]).toBe(true)
    driveFrames(e, 120)
    expect(Number.isFinite(a.pos.x)).toBe(true)
    expect(a.recentActions.length).toBeGreaterThan(0)
  })
  it('a well-formed save keeps its positions unchanged, fractions included', () => {
    const src = new SimEngine(42)
    const snap: any = src.snapshot()
    snap.agents[0].pos = { x: 6.4, y: 3 }
    snap.agents[0].state = 'Idle'; snap.agents[0].path = []; snap.agents[0].dest = null; snap.agents[0]._target = undefined
    snap.agents[0].activityUntil = 0; snap.agents[0].cooldownUntil = 0
    const before = snap.agents.map((a: any) => ({ ...a.pos }))
    const e = new SimEngine(7)
    e.restore(snap)
    expect(e.agents.map(a => a.pos)).toEqual(before)
  })
})
