import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

function drive(e: SimEngine, minutes: number) {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

function untilState(e: SimEngine, state: string) {
  const acc = { v: 0 }
  let guard = 0
  while (e.agents[0].state !== state && guard++ < 3000) e.step(1, acc)
  expect(e.agents[0].state).toBe(state)
}

// An activity-state agent whose window had already passed loaded
// with a valid target and completed on the first decision tick: a
// Working agent banked +5 confidence and "Work at Office Building"
// within 3 minutes of the load, a Resting agent its +40 energy and
// an Eating agent its -50 hunger — rewards for activities never
// performed in the restored world. Live operation never holds an
// expired or fractional activity window (arrive() sets a future
// integer window and the decision tick completes the activity in
// the tick the window is reached), so restore() now drops such a
// phantom activity, target included, and the agent picks a fresh
// goal. The one live expired case — an Idle agent whose
// Socializing window passed during the post-conversation cooldown
// — is not an activity state and must still complete.
describe('restore() repairs expired activity windows', () => {
  it('drops a Working agent whose window already passed instead of banking the shift', () => {
    const e = new SimEngine(42)
    untilState(e, 'Working')
    const s = e.snapshot()
    const confBefore = s.agents[0].confidence
    const actionsBefore = [...s.agents[0].recentActions]
    s.agents[0].activityUntil = s.simMinutes
    s.agents[0].cooldownUntil = 0
    e.restore(s)
    const restored = e.agents[0]
    expect(restored.state).toBe('Idle')
    expect((restored as any)._target).toBeUndefined()
    expect(restored.activityUntil).toBe(0)
    drive(e, 3)
    expect(restored.recentActions).toEqual(actionsBefore)
    // Drift is at most +0.1/min; the phantom banked +5 at once.
    expect(restored.confidence).toBeLessThan(confBefore + 1)
  })

  it('drops a Resting agent with an expired window instead of banking +40 energy', () => {
    const e = new SimEngine(42)
    untilState(e, 'Resting')
    const s = e.snapshot()
    const actionsBefore = [...s.agents[0].recentActions]
    s.agents[0].energy = 10
    s.agents[0].activityUntil = s.simMinutes - 5
    s.agents[0].cooldownUntil = 0
    e.restore(s)
    expect(e.agents[0].state).toBe('Idle')
    drive(e, 3)
    expect(e.agents[0].recentActions).toEqual(actionsBefore)
    expect(e.agents[0].energy).toBeLessThan(20)
  })

  it('drops a Socializing agent with an expired window instead of completing through the Idle path', () => {
    const e = new SimEngine(42)
    untilState(e, 'Socializing')
    const s = e.snapshot()
    const actionsBefore = [...s.agents[0].recentActions]
    s.agents[0].activityUntil = s.simMinutes - 5
    s.agents[0].cooldownUntil = 0
    e.restore(s)
    const restored = e.agents[0]
    expect(restored.state).toBe('Idle')
    expect((restored as any)._target).toBeUndefined()
    drive(e, 3)
    expect(restored.recentActions).toEqual(actionsBefore)
  })

  it('drops a fractional activity window live timelines never produce', () => {
    const e = new SimEngine(42)
    untilState(e, 'Working')
    const s = e.snapshot()
    s.agents[0].activityUntil = s.simMinutes + 0.5
    e.restore(s)
    expect(e.agents[0].state).toBe('Idle')
    expect((e.agents[0] as any)._target).toBeUndefined()
  })

  it('leaves a real save untouched: a future window stays Working', () => {
    const e = new SimEngine(42)
    untilState(e, 'Working')
    const s = e.snapshot()
    const until = s.agents[0].activityUntil
    expect(until).toBeGreaterThan(s.simMinutes)
    e.restore(s)
    const restored = e.agents[0]
    expect(restored.state).toBe('Working')
    expect(restored.activityUntil).toBe(until)
    expect((restored as any)._target).toBeDefined()
  })

  it('still completes the live expired case: Idle after a conversation whose window passed in the cooldown', () => {
    const e = new SimEngine(42)
    untilState(e, 'Socializing')
    const s = e.snapshot()
    const a = s.agents[0]
    a.state = 'Idle'
    a.activity = 'Finished conversation'
    a.activityUntil = s.simMinutes - 1
    // The genuine shape: the window passed during the 5-minute
    // post-conversation cooldown, which is still running.
    a.cooldownUntil = s.simMinutes + 3
    e.restore(s)
    const restored = e.agents[0]
    expect((restored as any)._target).toBeDefined()
    drive(e, 3)
    expect(restored.recentActions[0]).toContain('Socialize at')
  })
})
