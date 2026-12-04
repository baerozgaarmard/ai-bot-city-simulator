import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { LOCATIONS, walkableGrid } from '../simulation/map'
import { astar } from '../simulation/pathfinding'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}
const bus = LOCATIONS.find(l => l.id === 'bus')!

// 'Waiting' sat in restore()'s list of states live operation can
// produce, but pickGoal's Commute candidate produces 'Commuting'
// (activity "Waiting for the bus") and nothing ever sets 'Waiting'.
// A hand-edited save with a Waiting agent at the bus stop therefore
// loaded with its Commute target intact — and the exhaustion
// interrupt, which covers Working/Shopping/Commuting/Socializing,
// never fired for it: in a probe the restored agent sat at 0 energy
// for 119 of 120 minutes and then banked the Commute completion,
// while a Commuting agent in the same setup was interrupted on the
// first tick (0 minutes at 0 energy). Waiting is an unknown state
// like 'Dancing': a Waiting agent entry is malformed and rejected
// atomically, and a Waiting activity target is dropped like any
// other malformed target.
describe('restore() rejects the never-produced Waiting state', () => {
  it('a save with a Waiting agent throws and the live world keeps running', () => {
    const src = new SimEngine(42)
    const snap: any = src.snapshot()
    const a0 = snap.agents[0]
    a0.state = 'Waiting'; a0.goal = 'Commute'; a0.intention = 'Commute'
    a0.pos = { ...bus.entrance }; a0.dest = { ...bus.entrance }; a0.path = []
    a0.activityUntil = snap.simMinutes + 120; a0.cooldownUntil = 0
    a0.energy = 0
    a0._target = { loc: JSON.parse(JSON.stringify(bus)), state: 'Waiting', activity: 'Waiting for the bus', durationMin: 15 }
    const e = new SimEngine(7)
    drive(e, 50)
    const liveSimMinutes = e.simMinutes
    const liveFirstId = e.agents[0].id
    expect(() => e.restore(snap)).toThrow('malformed agent entry')
    expect(e.simMinutes).toBe(liveSimMinutes)
    expect(e.agents[0].id).toBe(liveFirstId)
  })
  it('a Waiting activity target on a Walking agent is dropped, never arrived into', () => {
    const src = new SimEngine(42)
    const snap: any = src.snapshot()
    const a0 = snap.agents[0]
    const home = LOCATIONS.find(l => l.id === 'residential')!
    a0.state = 'Walking'; a0.goal = 'Commute'; a0.intention = 'Commute'
    a0.pos = { ...home.entrance }; a0.dest = { ...bus.entrance }
    a0.path = astar(walkableGrid(), home.entrance, bus.entrance)
    a0.activityUntil = 0; a0.cooldownUntil = 0
    a0._target = { loc: JSON.parse(JSON.stringify(bus)), state: 'Waiting', activity: 'Waiting for the bus', durationMin: 15 }
    const e = new SimEngine(7)
    e.restore(snap)
    const a = e.agents[0]
    expect((a as any)._target).toBeUndefined()
    // The walk itself is held to its destination, but arrival has no
    // target to enter: the agent never sits in Waiting.
    const acc = { v: 0 }
    for (let i = 0; i < 120; i++) { e.step(1, acc); expect(a.state).not.toBe('Waiting') }
  })
  it('a genuine Commuting agent still loads and its exhaustion interrupt still fires', () => {
    const src = new SimEngine(42)
    const snap: any = src.snapshot()
    const a0 = snap.agents[0]
    a0.state = 'Commuting'; a0.goal = 'Commute'; a0.intention = 'Commute'
    a0.pos = { ...bus.entrance }; a0.dest = { ...bus.entrance }; a0.path = []
    a0.activityUntil = snap.simMinutes + 120; a0.cooldownUntil = 0
    a0.energy = 0
    a0._target = { loc: JSON.parse(JSON.stringify(bus)), state: 'Commuting', activity: 'Waiting for the bus', durationMin: 15 }
    const e = new SimEngine(7)
    e.restore(snap)
    const a = e.agents[0]
    expect(a.state).toBe('Commuting')
    const acc = { v: 0 }
    let zeroStreak = 0, maxZero = 0
    for (let i = 0; i < 60; i++) {
      e.step(1, acc)
      if (a.energy <= 0 && a.state === 'Commuting') { zeroStreak++; maxZero = Math.max(maxZero, zeroStreak) } else zeroStreak = 0
    }
    expect(maxZero).toBeLessThanOrEqual(2)
  })
})
