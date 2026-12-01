import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { LOCATIONS } from '../simulation/map'

function drive(e: SimEngine, minutes: number) {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

// restore() validated an agent's goal and its activity target
// independently, so a hand-edited save whose goal disagreed with its
// target loaded fine — and complete() then split in two: rewards
// follow the state while the GOAL log, recentActions and the goal
// clocks follow the goal. A Working agent at the office with goal
// 'Eat' banked a shift's confidence and recorded "Eat at Office
// Building" / "completed eat". A target whose state is not an
// activity state (Walking, Idle, Conversing) was kept too, so
// arrive() set the agent to it and a Walking target stranded it
// "Walking" in place for the whole saved duration. And the restore
// repairs that idle an agent (phantom activity, stale walk, Idle
// target drop) left goal, intention and thought describing the
// dropped activity, so a paused restored agent showed "Goal: Work"
// against Idle forever. restore() now drops a target that disagrees
// with the agent's goal or state, and normalizes the goal display
// of agents the repairs leave targetless.
describe('restore() keeps goal, state and activity target in agreement', () => {
  it('a Working agent whose goal says Eat does not complete an Eat at the office', () => {
    const e = new SimEngine(42)
    const s = e.snapshot()
    const a = s.agents[0]
    const office = LOCATIONS.find(l => l.id === 'office')!
    a.state = 'Working'
    a.goal = 'Eat'
    a.intention = 'Eat'
    a.activity = 'Working at Office Building'
    a.thought = 'Working at Office Building.'
    a.pos = { ...office.entrance }
    a.path = []
    a.dest = { ...office.entrance }
    a.activityUntil = s.simMinutes + 30
    a.cooldownUntil = 0
    ;(a as any)._target = { loc: office, state: 'Working', activity: 'Working at Office Building', durationMin: 90 }
    e.restore(s)
    const restored = e.agents[0]
    // The mismatched target is dropped and the phantom-activity
    // repair idles the agent, so it picks a fresh consistent goal.
    expect((restored as any)._target).toBeUndefined()
    expect(restored.state).toBe('Idle')
    expect(restored.goal).toBe('Settle in')
    drive(e, 40)
    expect(restored.recentActions.join(' ')).not.toContain('Eat at Office Building')
    expect(e.events.filter(ev => ev.agentId === restored.id && ev.message.includes('completed eat'))).toHaveLength(0)
  })

  it('an Eating agent whose goal says Work does not complete Work at the restaurant', () => {
    const e = new SimEngine(42)
    const s = e.snapshot()
    const a = s.agents[0]
    const restaurant = LOCATIONS.find(l => l.id === 'restaurant')!
    a.state = 'Eating'
    a.goal = 'Work'
    a.intention = 'Work'
    a.activity = 'Eating'
    a.thought = 'Eating at Restaurant.'
    a.pos = { ...restaurant.entrance }
    a.path = []
    a.dest = { ...restaurant.entrance }
    a.activityUntil = s.simMinutes + 20
    a.cooldownUntil = 0
    ;(a as any)._target = { loc: restaurant, state: 'Eating', activity: 'Eating', durationMin: 30 }
    e.restore(s)
    const restored = e.agents[0]
    expect((restored as any)._target).toBeUndefined()
    expect(restored.state).toBe('Idle')
    drive(e, 40)
    expect(restored.recentActions.join(' ')).not.toContain('Work at Restaurant')
    expect(e.events.filter(ev => ev.agentId === restored.id && ev.message.includes('completed work'))).toHaveLength(0)
  })

  it('an activity agent carrying another activity\'s target completes neither', () => {
    const e = new SimEngine(42)
    const s = e.snapshot()
    const a = s.agents[0]
    const restaurant = LOCATIONS.find(l => l.id === 'restaurant')!
    a.state = 'Working'
    a.goal = 'Eat'
    a.intention = 'Eat'
    a.activity = 'Working at Office Building'
    a.pos = { ...restaurant.entrance }
    a.path = []
    a.dest = { ...restaurant.entrance }
    a.activityUntil = s.simMinutes + 30
    a.cooldownUntil = 0
    ;(a as any)._target = { loc: restaurant, state: 'Eating', activity: 'Eating', durationMin: 30 }
    e.restore(s)
    const restored = e.agents[0]
    expect((restored as any)._target).toBeUndefined()
    expect(restored.state).toBe('Idle')
    drive(e, 40)
    expect(restored.recentActions.join(' ')).not.toContain('at Restaurant')
  })

  it('a target with state Walking is dropped instead of stranding the agent Walking in place', () => {
    const e = new SimEngine(42)
    const s = e.snapshot()
    const a = s.agents[0]
    const office = LOCATIONS.find(l => l.id === 'office')!
    a.state = 'Walking'
    a.goal = 'Work'
    a.intention = 'Work'
    a.activity = 'Walking to Office Building'
    a.pos = { x: 13, y: 5 }
    a.path = [{ x: 14, y: 5 }]
    a.dest = { ...office.entrance }
    a.activityUntil = 0
    a.cooldownUntil = 0
    ;(a as any)._target = { loc: office, state: 'Walking', activity: 'Walking to Office Building', durationMin: 90 }
    e.restore(s)
    const restored = e.agents[0]
    expect((restored as any)._target).toBeUndefined()
    let walkingInPlace = 0
    const acc = { v: 0 }
    for (let i = 0; i < 300; i++) {
      e.step(1, acc)
      if (restored.state === 'Walking' && restored.path.length === 0) walkingInPlace++
    }
    expect(walkingInPlace).toBe(0)
    // The agent still lives its life: it arrived, re-decided and
    // completed a real goal instead of standing Walking for 90 minutes.
    expect(restored.recentActions.length).toBeGreaterThan(0)
  })

  it('a paused phantom activity does not keep showing its dropped goal forever', () => {
    const e = new SimEngine(42)
    const s = e.snapshot()
    const a = s.agents[0]
    a.state = 'Working'
    a.goal = 'Work'
    a.intention = 'Work'
    a.activity = 'Working at Office Building'
    a.thought = 'Working at Office Building.'
    a.activityUntil = s.simMinutes + 60
    a.cooldownUntil = 0
    a.path = []
    a.dest = null
    a.paused = true
    delete (a as any)._target
    e.restore(s)
    drive(e, 30)
    const restored = e.agents[0]
    // Paused agents never pick a goal, so nothing downstream would
    // ever clear a stale goal restore() left behind.
    expect(restored.state).toBe('Idle')
    expect(restored.goal).toBe('Settle in')
    expect(restored.intention).toBe('Find a routine')
    expect(restored.thought).toBe('Deciding what to do next.')
    expect(restored.activity).toBe('Deciding what to do next')
  })

  it('a Conversing agent carrying a Working target drops it instead of completing the shift', () => {
    const e = new SimEngine(42)
    const s = e.snapshot()
    const a = s.agents[0]
    const park = LOCATIONS.find(l => l.id === 'park')!
    const office = LOCATIONS.find(l => l.id === 'office')!
    a.state = 'Conversing'
    a.goal = 'Work'
    a.intention = 'Work'
    a.activity = 'Socializing'
    a.pos = { ...park.entrance }
    a.path = []
    a.dest = { ...park.entrance }
    a.activityUntil = s.simMinutes + 20
    a.cooldownUntil = 0
    ;(a as any)._target = { loc: office, state: 'Working', activity: 'Working at Office Building', durationMin: 90 }
    e.restore(s)
    const restored = e.agents[0]
    expect((restored as any)._target).toBeUndefined()
    expect(restored.goal).toBe('Settle in')
    drive(e, 30)
    expect(restored.state).not.toBe('Conversing')
    expect(restored.recentActions.join(' ')).not.toContain('Work at Central Park')
  })

  it('leaves a real save untouched: Working agent keeps goal, intention, target and position', () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    let guard = 0
    while (e.agents[0].state !== 'Working' && guard++ < 500) e.step(1, acc)
    expect(e.agents[0].state).toBe('Working')
    const before = { pos: { ...e.agents[0].pos }, goal: e.agents[0].goal, intention: e.agents[0].intention, thought: e.agents[0].thought }
    const s = e.snapshot()
    const e2 = new SimEngine(7)
    e2.restore(JSON.parse(JSON.stringify(s)))
    const restored = e2.agents[0]
    expect(restored.state).toBe('Working')
    expect(restored.goal).toBe(before.goal)
    expect(restored.intention).toBe(before.intention)
    expect(restored.thought).toBe(before.thought)
    expect(restored.pos).toEqual(before.pos)
    expect((restored as any)._target?.state).toBe('Working')
  })

  it('leaves a post-conversation Idle agent\'s Socializing outing intact', () => {
    const e = new SimEngine(42)
    const s = e.snapshot()
    const a = s.agents[0]
    const park = LOCATIONS.find(l => l.id === 'park')!
    // Exactly what the conversation release leaves behind.
    a.state = 'Idle'
    a.goal = 'Socialize'
    a.intention = 'Socialize'
    a.activity = 'Finished conversation'
    a.thought = 'Finished conversation.'
    a.path = []
    a.dest = null
    a.pos = { ...park.entrance }
    a.activityUntil = s.simMinutes + 20
    a.cooldownUntil = s.simMinutes + 5
    ;(a as any)._target = { loc: park, state: 'Socializing', activity: 'Socializing', durationMin: 40 }
    e.restore(s)
    const restored = e.agents[0]
    expect((restored as any)._target?.state).toBe('Socializing')
    expect(restored.goal).toBe('Socialize')
    expect(restored.activity).toBe('Finished conversation')
    drive(e, 6)
    expect(restored.state).toBe('Socializing')
  })
})
