import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { LOCATIONS, walkableGrid } from '../simulation/map'
import { astar } from '../simulation/pathfinding'

function findInState(e: SimEngine, state: string) {
  const acc = { v: 0 }
  let guard = 0
  let a = e.agents.find(x => x.state === state)
  while (!a && guard++ < 3000) { e.step(1, acc); a = e.agents.find(x => x.state === state) }
  expect(a).toBeDefined()
  return a!
}

// restore()'s display normalization rewrote goal, intention and
// thought for agents left holding no target, but an agent that kept
// its target kept the saved activity and thought verbatim — so a
// hand-edited save restored a Working agent showing "Activity:
// Eating pizza" and the thought "Thinking about pizza." against
// state Working, indefinitely while the agent was paused (a paused
// agent never completes the activity that would overwrite them),
// and a Walking agent "Flying over the city" for its whole walk.
// Live operation derives both fields from the state and target
// (setGoal, arrive() and the conversation release set them
// together), so restore() now derives them the same way. A real
// save is never touched: its activity and thought already match.
describe('restore() normalizes activity and thought for target-holding agents', () => {
  it('rewrites a Working agent\'s forged activity and thought from its target', () => {
    const e = new SimEngine(42)
    const w = findInState(e, 'Working')
    const s = e.snapshot()
    const saved = s.agents.find((a: any) => a.id === w.id)
    const target = saved._target
    saved.activity = 'Eating pizza'
    saved.thought = 'Thinking about pizza.'
    saved.paused = true
    e.restore(s)
    const restored = e.agents.find(a => a.id === w.id)!
    expect(restored.state).toBe('Working')
    expect(restored.activity).toBe(target.activity)
    // Working's activity already names the place, so the thought is
    // the activity itself — appending the location again produced
    // "Working at Office Building at Office Building." (see
    // activity-thought.test.ts).
    expect(restored.thought).toBe(`${target.activity}.`)
  })

  it('rewrites a Walking agent\'s forged activity and thought from its target', () => {
    const e = new SimEngine(42)
    const w = findInState(e, 'Walking')
    const s = e.snapshot()
    const saved = s.agents.find((a: any) => a.id === w.id)
    const target = saved._target
    saved.activity = 'Flying over the city'
    saved.thought = 'Wheee.'
    e.restore(s)
    const restored = e.agents.find(a => a.id === w.id)!
    expect(restored.state).toBe('Walking')
    expect(restored.activity).toBe(`Walking to ${target.loc.name}`)
    expect(restored.thought).toBe(`Heading to ${target.loc.name} to ${restored.goal.toLowerCase()}.`)
  })

  it('rewrites a post-conversation Idle agent\'s forged activity and thought', () => {
    const e = new SimEngine(42)
    const soc = findInState(e, 'Socializing')
    const s = e.snapshot()
    const saved = s.agents.find((a: any) => a.id === soc.id)
    saved.state = 'Idle'
    saved.activity = 'Working hard'
    saved.thought = 'Working hard at the office.'
    // The genuine post-conversation shape: still inside the
    // 5-minute cooldown the release sets.
    saved.cooldownUntil = s.simMinutes + 5
    e.restore(s)
    const restored = e.agents.find(a => a.id === soc.id)!
    expect((restored as any)._target).toBeDefined()
    expect(restored.activity).toBe('Finished conversation')
    expect(restored.thought).toBe('Finished conversation.')
  })

  it('rewrites a Conversing agent\'s forged activity and thought from its Socializing target', () => {
    const e = new SimEngine(42)
    const soc = findInState(e, 'Socializing')
    const s = e.snapshot()
    const saved = s.agents.find((a: any) => a.id === soc.id)
    const target = saved._target
    saved.state = 'Conversing'
    saved.activity = 'Sleeping'
    saved.thought = 'Sleeping at home.'
    // Conversing agents come in pairs, so stage the partner too: a
    // lone Conversing agent is normalized to Socializing at load
    // (see restore-lone-conversing.test.ts) and would not exercise
    // the Conversing display derivation this test covers.
    const partner = s.agents.find((a: any) => a.id !== soc.id)
    partner.pos = { ...saved.pos }
    partner.state = 'Conversing'
    partner.goal = 'Socialize'
    partner.path = []
    partner.dest = { ...target.loc.entrance }
    partner.activityUntil = saved.activityUntil
    partner.cooldownUntil = 0
    partner._target = JSON.parse(JSON.stringify(target))
    e.restore(s)
    const restored = e.agents.find(a => a.id === soc.id)!
    expect(restored.state).toBe('Conversing')
    expect(restored.activity).toBe(target.activity)
    expect(restored.thought).toBe(`${target.activity} at ${target.loc.name}.`)
  })

  it('canonicalizes a forged target activity so arrival does not surface it', () => {
    const e = new SimEngine(42)
    const w = findInState(e, 'Walking')
    const s = e.snapshot()
    const saved = s.agents.find((a: any) => a.id === w.id)
    const target = saved._target
    const canonical = target.state === 'Working' ? `Working at ${target.loc.name}` : target.activity
    target.activity = 'Eating pizza'
    e.restore(s)
    const restored = e.agents.find(a => a.id === w.id)!
    expect((restored as any)._target.activity).toBe(canonical)
    const acc = { v: 0 }
    let guard = 0
    while (restored.state === 'Walking' && guard++ < 300) e.step(1, acc)
    expect(restored.state).not.toBe('Walking')
    if (restored.state !== 'Idle') expect(restored.activity).toBe(canonical)
  })

  // A Walking agent whose target was dropped as malformed held no
  // target for the derivation above, so its saved activity survived
  // verbatim: a hand-edited "Flying over the city" showed for the
  // whole walk, and indefinitely while the agent was paused (a
  // paused walk never arrives at the repair that overwrites it),
  // against a "Deciding what to do next." thought. Live operation
  // only ever walks with a target, so the no-target walk is
  // restore-only and its display derives from the destination.
  it('derives a no-target Walking agent\'s activity from its destination, even while paused', () => {
    const src = new SimEngine(42)
    const snap: any = src.snapshot()
    const home = LOCATIONS.find(l => l.id === 'residential')!
    const bus = LOCATIONS.find(l => l.id === 'bus')!
    const a0 = snap.agents[0]
    a0.state = 'Walking'; a0.goal = 'Commute'; a0.intention = 'Commute'
    a0.pos = { ...home.entrance }; a0.dest = { ...bus.entrance }
    a0.path = astar(walkableGrid(), home.entrance, bus.entrance)
    a0.activityUntil = 0; a0.cooldownUntil = 0
    a0.activity = 'Flying over the city'; a0.thought = 'Wheee.'
    a0.paused = true
    // A Waiting target is malformed and dropped, leaving the walk
    // targetless (see restore-waiting-state.test.ts).
    a0._target = { loc: JSON.parse(JSON.stringify(bus)), state: 'Waiting', activity: 'Waiting for the bus', durationMin: 15 }
    const e = new SimEngine(7)
    e.restore(snap)
    const a = e.agents[0]
    expect(a.state).toBe('Walking')
    expect((a as any)._target).toBeUndefined()
    expect(a.activity).toBe(`Walking to ${bus.name}`)
    expect(a.thought).toBe(`Heading to ${bus.name}.`)
    const acc = { v: 0 }
    for (let i = 0; i < 30; i++) e.step(1, acc)
    expect(a.activity).toBe(`Walking to ${bus.name}`)
    // Unpaused, the walk still completes and the forged text never surfaces.
    a.paused = false
    let guard = 0
    while (a.state === 'Walking' && guard++ < 300) { e.step(1, acc); expect(a.activity).not.toBe('Flying over the city') }
    expect(a.state).not.toBe('Walking')
  })

  it('gives a no-target walk to a non-entrance tile the plain walking text', () => {
    const grid = walkableGrid()
    const entrances = new Set(LOCATIONS.map(l => `${l.entrance.x},${l.entrance.y}`))
    const home = LOCATIONS.find(l => l.id === 'residential')!
    let tile: { x: number; y: number } | null = null
    for (let y = 0; y < grid.length && !tile; y++) for (let x = 0; x < grid[y].length; x++) {
      if (grid[y][x] && !entrances.has(`${x},${y}`) && astar(grid, home.entrance, { x, y }).length > 2) { tile = { x, y }; break }
    }
    expect(tile).not.toBeNull()
    const src = new SimEngine(42)
    const snap: any = src.snapshot()
    const a0 = snap.agents[0]
    a0.state = 'Walking'; a0.goal = 'Commute'; a0.intention = 'Commute'
    a0.pos = { ...home.entrance }; a0.dest = { ...tile! }
    a0.path = astar(grid, home.entrance, tile!)
    a0.activityUntil = 0; a0.cooldownUntil = 0
    a0.activity = 'Flying over the city'; a0.thought = 'Wheee.'
    a0._target = undefined
    const e = new SimEngine(7)
    e.restore(snap)
    const a = e.agents[0]
    expect(a.state).toBe('Walking')
    expect(a.activity).toBe('Walking')
    expect(a.thought).toBe('Heading somewhere.')
  })

  it('leaves a real save untouched: every activity and thought already matches', () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    for (let i = 0; i < 600; i++) e.step(1, acc)
    const s = e.snapshot()
    const before = s.agents.map((a: any) => [a.activity, a.thought])
    e.restore(s)
    expect(e.agents.map(a => [a.activity, a.thought])).toEqual(before)
  })
})
