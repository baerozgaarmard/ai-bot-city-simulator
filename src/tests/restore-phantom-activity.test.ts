import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

function drive(e: SimEngine, minutes: number) {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

// A saved agent in an activity state (Working, Eating, ...) whose
// _target was dropped as malformed used to sit in the activity until
// its window passed and then complete() logged a goal it never
// performed — "Work at Residential District" for an agent standing at
// home, "Work at Central Park" for one standing at the park —
// inflating the completed count. restore() now drops such a phantom
// activity so the agent picks a fresh goal instead. And an
// activity-state agent with a valid target standing somewhere else
// used to "work" its whole shift at the wrong place; restore() now
// puts it back on its target's entrance.
describe('restore() repairs phantom activities', () => {
  it('drops an activity state with no target instead of completing it', () => {
    const e = new SimEngine(42)
    const s = e.snapshot()
    const a = s.agents[0]
    a.state = 'Working'
    a.goal = 'Work'
    a.activity = 'Working at Office Building'
    a.activityUntil = s.simMinutes - 10
    a.cooldownUntil = 0
    a.path = []
    a.dest = null
    delete (a as any)._target
    e.restore(s)
    const restored = e.agents[0]
    expect(restored.state).toBe('Idle')
    expect(restored.activityUntil).toBe(0)
    drive(e, 5)
    // No legitimate goal can complete in 5 minutes (shortest is a
    // 15-minute commute plus the walk there), so any entry here
    // would be the phantom completion.
    expect(e.agents[0].recentActions).toHaveLength(0)
  })

  it('does not let a targetless activity run out its window at the wrong place', () => {
    const e = new SimEngine(42)
    const s = e.snapshot()
    const a = s.agents[0]
    a.state = 'Working'
    a.goal = 'Work'
    a.activity = 'Working at Office Building'
    a.activityUntil = s.simMinutes + 60
    a.cooldownUntil = 0
    a.path = []
    a.dest = null
    a.pos = { x: 10, y: 8 } // park entrance, not the office
    delete (a as any)._target
    e.restore(s)
    expect(e.agents[0].state).toBe('Idle')
    drive(e, 70)
    expect(e.agents[0].recentActions.join(' ')).not.toContain('Central Park')
  })

  it('snaps an activity-state agent back to its target entrance', () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    let guard = 0
    while (e.agents[0].state !== 'Working' && guard++ < 500) e.step(1, acc)
    expect(e.agents[0].state).toBe('Working')
    const s = e.snapshot()
    s.agents[0].pos = { x: 10, y: 8 } // park entrance
    e.restore(s)
    const restored = e.agents[0]
    expect(restored.state).toBe('Working')
    expect(restored.pos).toEqual({ x: 14, y: 5 }) // office entrance
    drive(e, 120)
    expect(restored.recentActions.join(' ')).not.toContain('Central Park')
    expect(restored.recentActions.join(' ')).toContain('Work at Office Building')
  })

  it('leaves a real save untouched: activity agent stays put', () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    let guard = 0
    while (e.agents[0].state !== 'Working' && guard++ < 500) e.step(1, acc)
    const before = { ...e.agents[0].pos }
    const s = e.snapshot()
    e.restore(s)
    const restored = e.agents[0]
    expect(restored.state).toBe('Working')
    expect(restored.pos).toEqual(before)
    expect((restored as any)._target).toBeDefined()
  })
})
