import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { LOCATIONS } from '../simulation/map'

function drive(e: SimEngine, minutes: number) {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

// An Idle agent holding a Socializing target is live only inside
// the 5-minute post-conversation cooldown: the release sets
// cooldownUntil five minutes out and the decision tick resolves
// the outing — resume or complete — in the tick the cooldown is
// reached, so a genuine save always holds the pair with
// cooldownUntil 1-5 minutes ahead, an integer window, and a window
// that cannot have passed before the cooldown started (4,655-4,735
// Idle-with-target ticks per 30k-minute probe on three seeds, every
// one inside that shape). restore() used to keep any Idle
// Socializing target at its entrance, so a hand-edited save with
// an expired window and no cooldown banked the outing on the
// first tick: "Socialize at Central Park" recorded and completed
// +1 within 3 minutes of the load — the phantom completion the
// expired-window repair closed for Socializing agents, reached
// through the Idle state that repair must exempt. A fractional
// window completed the same way, and a forged 30-minute cooldown
// only delayed the phantom. restore() now drops a target outside
// the genuine shape; the agent picks a fresh goal instead.
function stagedIdleOuting(mutate: (a: any, s: any) => void) {
  const e = new SimEngine(42)
  drive(e, 600)
  const s = e.snapshot()
  const a = s.agents[0]
  const park = LOCATIONS.find(l => l.id === 'park')!
  a.state = 'Idle'
  a.pos = { ...park.entrance }
  a.path = []
  a.dest = null
  a.goal = 'Socialize'
  a.intention = 'Socialize'
  a.activity = 'Finished conversation'
  a.thought = 'Finished conversation.'
  a.recentActions = []
  ;(a as any)._target = { loc: park, state: 'Socializing', activity: 'Socializing', durationMin: 40 }
  mutate(a, s)
  const completedBefore = s.completed
  e.restore(s)
  return { e, restored: e.agents[0], completedBefore }
}

describe('restore() repairs Idle agents holding a Socializing target outside the post-conversation cooldown', () => {
  it('drops an expired window with no cooldown instead of banking the outing', () => {
    const { e, restored } = stagedIdleOuting((a, s) => {
      a.activityUntil = s.simMinutes - 5
      a.cooldownUntil = 0
    })
    expect((restored as any)._target).toBeUndefined()
    expect(restored.activityUntil).toBe(0)
    drive(e, 3)
    expect(restored.recentActions).toEqual([])
  })

  it('drops a fractional window live timelines never produce', () => {
    const { e, restored } = stagedIdleOuting((a, s) => {
      a.activityUntil = s.simMinutes + 0.5
      a.cooldownUntil = 0
    })
    expect((restored as any)._target).toBeUndefined()
    drive(e, 3)
    expect(restored.recentActions).toEqual([])
  })

  it('drops a forged 30-minute cooldown instead of delaying the phantom', () => {
    const { e, restored } = stagedIdleOuting((a, s) => {
      a.activityUntil = s.simMinutes - 1
      a.cooldownUntil = s.simMinutes + 30
    })
    expect((restored as any)._target).toBeUndefined()
    drive(e, 35)
    expect(restored.recentActions).not.toContain('Socialize at Central Park')
  })

  it('drops a window that passed long before its mimicked cooldown started', () => {
    const { e, restored } = stagedIdleOuting((a, s) => {
      a.activityUntil = s.simMinutes - 100
      a.cooldownUntil = s.simMinutes + 3
    })
    expect((restored as any)._target).toBeUndefined()
    drive(e, 5)
    expect(restored.recentActions).toEqual([])
  })

  it('still completes the genuine case: window passed during the cooldown', () => {
    const { e, restored } = stagedIdleOuting((a, s) => {
      a.activityUntil = s.simMinutes - 1
      a.cooldownUntil = s.simMinutes + 3
    })
    expect((restored as any)._target).toBeDefined()
    drive(e, 3)
    expect(restored.recentActions[0]).toContain('Socialize at')
  })

  it('still resumes the genuine case: window still open when the cooldown ends', () => {
    const { e, restored } = stagedIdleOuting((a, s) => {
      a.activityUntil = s.simMinutes + 20
      a.cooldownUntil = s.simMinutes + 5
      // Pin a rested agent: the staged snapshot can catch Alice at 0
      // energy mid-meal, and a resumed outing at 0 energy is ended
      // by the exhaustion interrupt a tick after resuming — correct
      // live behaviour, but a different path from the phantom
      // completion this test isolates.
      a.energy = 80
    })
    expect((restored as any)._target).toBeDefined()
    drive(e, 6)
    // Resumed the outing: Socializing again, or already paired into
    // a conversation by the pairing retry — either way it did not
    // complete anything on the spot.
    expect(['Socializing', 'Conversing']).toContain(restored.state)
    expect(restored.recentActions).toEqual([])
  })

  it('leaves a real post-conversation save untouched', () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    let holder: any = null
    for (let i = 0; i < 5000 && !holder; i++) {
      e.step(1, acc)
      holder = e.agents.find(a => a.state === 'Idle' && (a as any)._target)
    }
    expect(holder).not.toBeNull()
    const s = e.snapshot()
    const saved = s.agents.find((a: any) => a.id === holder.id)
    e.restore(s)
    const restored = e.agents.find(a => a.id === holder.id)!
    expect((restored as any)._target).toBeDefined()
    expect(restored.activityUntil).toBe(saved.activityUntil)
    expect(restored.cooldownUntil).toBe(saved.cooldownUntil)
  })
})
