import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { LOCATIONS } from '../simulation/map'

// Regression: resetting a conversing agent released its partner with
// the visible break and the no-repeat window, but not with the
// expired-window completion a natural release performs. A
// conversation can outlive the partner's 40-minute Socializing
// window; releaseConversation banks that outing on the spot, while
// the reset path only idled the partner and left the expired target
// to complete after the 5-minute cooldown. Live, the completion
// landed 5 minutes late — and a save taken inside that cooldown
// lost it outright, because restore() treats an Idle agent holding
// an expired Socializing target as a forged phantom (a natural
// release never leaves that shape) and drops it. In the probe the
// live partner banked "Socialize at Neural Cafe" (completed +16 over
// the control window) while the save/load partner never did (+15,
// no Socialize entry in recentActions). The reset partner release
// now banks the expired window the way the natural release does.
describe('reset partner with an expired Socializing window', () => {
  // Step until a conversation is running past one partner's
  // Socializing window — pairing late in the 40-minute window and
  // talking for 10 minutes crosses the window end mid-chat.
  const setup = () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    for (let i = 0; i < 30000; i++) {
      e.step(1, acc)
      const expired = e.agents.find(a => a.state === 'Conversing' && a.activityUntil > 0 && a.activityUntil <= e.simMinutes)
      if (expired) return { e, acc, expired, partnerId: e.conversationPartner(expired.id)! }
    }
    throw new Error('no conversation outlived a Socializing window in 30k minutes')
  }

  it('banks the outing at reset time, not after the cooldown', () => {
    const { e, expired, partnerId } = setup()
    const loc = LOCATIONS.find(l => l.entrance.x === Math.round(expired.pos.x) && l.entrance.y === Math.round(expired.pos.y))!
    const completedBefore = e.completed
    e.resetAgent(partnerId)
    // Banked immediately: the completion is recorded before any
    // further tick, and the partner keeps the visible break.
    expect(e.completed).toBe(completedBefore + 1)
    expect(expired.recentActions[0]).toBe(`Socialize at ${loc.name}`)
    expect(expired.state).toBe('Idle')
    expect(expired.activity).toBe('Finished conversation')
    expect(expired.cooldownUntil).toBe(e.simMinutes + 5)
    expect((expired as any)._target).toBeUndefined()
  })

  it('survives a save/load taken inside the post-reset cooldown', () => {
    const { e, expired, partnerId } = setup()
    const loc = LOCATIONS.find(l => l.entrance.x === Math.round(expired.pos.x) && l.entrance.y === Math.round(expired.pos.y))!
    e.resetAgent(partnerId)
    const e2 = new SimEngine(1)
    e2.restore(JSON.parse(JSON.stringify(e.snapshot())))
    const restored = e2.agents.find(a => a.id === expired.id)!
    expect(restored.recentActions[0]).toBe(`Socialize at ${loc.name}`)
    expect(restored.state).toBe('Idle')
    expect(restored.activity).toBe('Finished conversation')
    // And it is not banked twice when the cooldown passes.
    const acc2 = { v: 0 }
    for (let i = 0; i < 10; i++) e2.step(1, acc2)
    expect(restored.recentActions.filter(r => r === `Socialize at ${loc.name}`)).toHaveLength(1)
  })

  it('leaves a partner whose window is still live to resume after the cooldown', () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    let live: (typeof e.agents)[number] | undefined
    let partnerId = ''
    for (let i = 0; i < 30000 && !live; i++) {
      e.step(1, acc)
      live = e.agents.find(a => a.state === 'Conversing' && a.activityUntil > e.simMinutes + 5)
      if (live) partnerId = e.conversationPartner(live.id)!
    }
    if (!live) throw new Error('no conversation with a live window found')
    const completedBefore = e.completed
    e.resetAgent(partnerId)
    // No completion yet: the outing still has time left.
    expect(e.completed).toBe(completedBefore)
    expect(live.state).toBe('Idle')
    expect((live as any)._target?.state).toBe('Socializing')
    for (let i = 0; i < 6; i++) e.step(1, acc)
    expect(live.state).toBe('Socializing')
  })
})
