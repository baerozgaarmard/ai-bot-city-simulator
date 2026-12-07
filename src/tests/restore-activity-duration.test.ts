import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { walkableGrid } from '../simulation/map'
import { astar } from '../simulation/pathfinding'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}
const minutesInState = (e: SimEngine, id: string, state: string, minutes: number) => {
  const acc = { v: 0 }
  let n = 0
  for (let i = 0; i < minutes; i++) {
    e.step(1, acc)
    if (e.agents.find(a => a.id === id)!.state === state) n++
  }
  return n
}
const longestStretch = (e: SimEngine, id: string, state: string, minutes: number) => {
  const acc = { v: 0 }
  let cur = 0, best = 0
  for (let i = 0; i < minutes; i++) {
    e.step(1, acc)
    cur = e.agents.find(a => a.id === id)!.state === state ? cur + 1 : 0
    best = Math.max(best, cur)
  }
  return best
}

// restore() canonicalizes a saved target's location and activity text
// to what pickGoal builds, but its duration only got a generic
// 1..240 clamp, and a saved activity window only a simMinutes+240
// clamp — so a hand-edited save could stretch any activity to four
// hours: an Eating agent ate for 240 minutes instead of 30 (hunger
// rising the whole meal), a Commuting agent waited 240 instead of
// 15, and a Walking agent arrived into the same stretched window
// through its forged durationMin. Live durations are fixed per
// state (Work 90, Eat 30, Rest 60, Sleep 120, Socialize 40, Shop
// 25, Commute 15), so restore() now canonicalizes the duration the
// way it canonicalizes the activity text, and clamps a target
// holder's remaining window to that state's own duration.
describe('restore() canonicalizes a saved activity duration', () => {
  it('an Eating agent with a forged 240-minute window finishes its 30-minute meal', () => {
    const src = new SimEngine(42)
    const snap: any = src.snapshot()
    const a = snap.agents[0]
    a.state = 'Eating'; a.activity = 'Eating'; a.goal = 'Eat'; a.intention = 'Eat'
    a.pos = { x: 18, y: 5 }; a.path = []; a.dest = { x: 18, y: 5 }
    a.energy = 90; a.hunger = 60; a.cooldownUntil = 0
    a.activityUntil = snap.simMinutes + 240
    a._target = { loc: { id: 'restaurant', name: 'Restaurant', entrance: { x: 18, y: 5 } }, state: 'Eating', activity: 'Eating', durationMin: 240 }
    const e = new SimEngine(7)
    e.restore(snap)
    expect((e.agents[0] as any)._target.durationMin).toBe(30)
    expect(e.agents[0].activityUntil).toBe(e.simMinutes + 30)
    expect(minutesInState(e, a.id, 'Eating', 100)).toBeLessThanOrEqual(30)
    expect(e.agents[0].recentActions).toContain('Eat at Restaurant')
  })
  it('a Walking agent with a forged Commute duration waits 15 minutes at the bus stop, not 240', () => {
    const src = new SimEngine(42)
    const snap: any = src.snapshot()
    const a = snap.agents[0]
    a.state = 'Walking'; a.activity = 'Walking to Bus Stop'; a.goal = 'Commute'; a.intention = 'Commute'
    a.pos = { x: 6, y: 12 }; a.dest = { x: 11, y: 13 }
    a.path = astar(walkableGrid(), { x: 6, y: 12 }, { x: 11, y: 13 })
    expect(a.path.length).toBeGreaterThan(0)
    a.energy = 100; a.hunger = 0; a.activityUntil = 0; a.cooldownUntil = 0
    a._target = { loc: { id: 'bus', name: 'Bus Stop', entrance: { x: 11, y: 13 } }, state: 'Commuting', activity: 'Waiting for the bus', durationMin: 240 }
    const e = new SimEngine(7)
    e.restore(snap)
    expect((e.agents[0] as any)._target.durationMin).toBe(15)
    // Longest single wait, not the total: at 08:00 Commute legitimately
    // re-wins each rush-hour pick until Work's day starts at 09:00.
    expect(longestStretch(e, a.id, 'Commuting', 120)).toBeLessThanOrEqual(15)
    expect(e.agents[0].recentActions).toContain('Commute at Bus Stop')
  })
  it('an Idle post-conversation agent with a forged Socializing window resumes for at most 40 minutes', () => {
    const src = new SimEngine(42)
    const snap: any = src.snapshot()
    const a = snap.agents[0]
    a.state = 'Idle'; a.activity = 'Finished conversation'; a.goal = 'Socialize'; a.intention = 'Socialize'
    a.pos = { x: 10, y: 8 }; a.path = []; a.dest = null
    a.energy = 90; a.hunger = 10; a.cooldownUntil = snap.simMinutes + 5
    a.activityUntil = snap.simMinutes + 240
    a._target = { loc: { id: 'park', name: 'Central Park', entrance: { x: 10, y: 8 } }, state: 'Socializing', activity: 'Socializing', durationMin: 240 }
    const e = new SimEngine(7)
    e.restore(snap)
    expect((e.agents[0] as any)._target.durationMin).toBe(40)
    expect(e.agents[0].activityUntil).toBe(e.simMinutes + 40)
    expect(minutesInState(e, a.id, 'Socializing', 100)).toBeLessThanOrEqual(40)
  })
  it('a normal save round-trips its durations and windows untouched', () => {
    const src = new SimEngine(42)
    drive(src, 200)
    const snap: any = src.snapshot()
    const before = snap.agents.map((a: any) => [a._target?.durationMin ?? null, a.activityUntil])
    const e = new SimEngine(7)
    e.restore(snap)
    expect(e.agents.map(a => [(a as any)._target?.durationMin ?? null, a.activityUntil])).toEqual(before)
  })
})
