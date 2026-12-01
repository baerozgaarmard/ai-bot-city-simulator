import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { LOCATIONS } from '../simulation/map'

function drive(e: SimEngine, minutes: number) {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

// restore() repaired a stale destination only on the path repairs:
// the stray-path loop clears an Idle agent's dest when it drops a
// saved route, and the stale-path repair re-routes a Walking agent.
// An agent saved with an EMPTY path skipped both, so its dest was
// trusted as-is. Live operation never leaves an Idle agent with a
// destination (complete(), the conversation release and resetAgent()
// all clear it) and never leaves an active agent pointing anywhere
// but its own entrance — but a hand-edited save (or one from an
// older build) could: a restored Idle agent showed "Destination:
// (10, 8)" while standing still, indefinitely when the save also
// held it paused, and a restored Idle agent carrying a Working
// target logged a phantom "Work at Central Park" completion when
// the saved window passed. restore() now normalizes dest (and an
// Idle agent's target) for agents with no route, the same way the
// phantom-activity repair normalizes their state and position.
describe('restore() normalizes destinations of agents with no route', () => {
  it('drops a stale destination from a restored Idle agent', () => {
    const e = new SimEngine(42)
    const s = e.snapshot()
    const a = s.agents[0]
    a.state = 'Idle'
    a.path = []
    a.dest = { x: 10, y: 8 } // park entrance; the agent is heading nowhere
    a.activityUntil = 0
    a.cooldownUntil = s.simMinutes + 10
    delete (a as any)._target
    e.restore(s)
    expect(e.agents[0].dest).toBeNull()
  })

  it('does not leave a paused Idle agent showing a destination forever', () => {
    const e = new SimEngine(42)
    const s = e.snapshot()
    const a = s.agents[0]
    a.state = 'Idle'
    a.path = []
    a.dest = { x: 10, y: 8 }
    a.paused = true
    a.activityUntil = 0
    a.cooldownUntil = 0
    delete (a as any)._target
    e.restore(s)
    drive(e, 30)
    // Paused agents never pick a goal, so nothing downstream would
    // ever clear a dest restore() left behind.
    expect(e.agents[0].state).toBe('Idle')
    expect(e.agents[0].dest).toBeNull()
  })

  it('does not complete a Working target carried by a restored Idle agent', () => {
    const e = new SimEngine(42)
    const s = e.snapshot()
    const a = s.agents[0]
    const office = LOCATIONS.find(l => l.id === 'office')!
    a.state = 'Idle'
    a.goal = 'Work'
    a.activity = 'Deciding what to do next'
    a.path = []
    a.dest = { x: 10, y: 8 }
    a.pos = { x: 10, y: 8 } // standing at the park, not the office
    // The window passes during the cooldown — the one ordering in
    // which the decision tick completes an Idle agent's target
    // instead of overwriting it with a fresh goal (the ordering the
    // conversation release produces for a Socializing target).
    a.activityUntil = s.simMinutes + 5
    a.cooldownUntil = s.simMinutes + 10
    ;(a as any)._target = { loc: office, state: 'Working', activity: 'Working at Office Building', durationMin: 90 }
    e.restore(s)
    drive(e, 15)
    // The saved window passed during the drive: without the repair
    // complete() logged "Work at Central Park" for a shift never worked.
    expect(e.agents[0].recentActions.join(' ')).not.toContain('Work at Central Park')
    expect(e.events.filter(ev => ev.agentId === e.agents[0].id && ev.message.includes('completed work'))).toHaveLength(0)
  })

  it('points a restored active agent at its own entrance, not a stale dest', () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    let guard = 0
    while (e.agents[0].state !== 'Working' && guard++ < 500) e.step(1, acc)
    expect(e.agents[0].state).toBe('Working')
    const s = e.snapshot()
    s.agents[0].dest = { x: 10, y: 8 } // park entrance, while working at the office
    e.restore(s)
    const restored = e.agents[0]
    expect(restored.state).toBe('Working')
    expect(restored.dest).toEqual({ x: 14, y: 5 }) // office entrance
  })

  it('leaves a real save untouched: post-conversation Idle keeps its Socializing target', () => {
    const e = new SimEngine(42)
    const s = e.snapshot()
    const a = s.agents[0]
    const park = LOCATIONS.find(l => l.id === 'park')!
    // Exactly what the conversation release leaves behind: Idle at the
    // entrance, dest cleared, Socializing target and window intact.
    a.state = 'Idle'
    a.goal = 'Socialize'
    a.activity = 'Finished conversation'
    a.path = []
    a.dest = null
    a.pos = { ...park.entrance }
    a.activityUntil = s.simMinutes + 20
    a.cooldownUntil = s.simMinutes + 5
    ;(a as any)._target = { loc: park, state: 'Socializing', activity: 'Socializing', durationMin: 40 }
    e.restore(s)
    const restored = e.agents[0]
    expect(restored.dest).toBeNull()
    expect((restored as any)._target?.state).toBe('Socializing')
    drive(e, 6)
    // After the 5-minute break the outing resumes, as in live operation.
    expect(restored.state).toBe('Socializing')
    expect(restored.dest).toEqual(park.entrance)
  })
})
