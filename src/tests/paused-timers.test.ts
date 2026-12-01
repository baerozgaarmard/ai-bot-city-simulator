import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { LOCATIONS } from '../simulation/map'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

// Pausing from the inspector is meant to freeze the agent, but its
// activity window, cooldown and goal clocks are absolute simMinutes
// timestamps — so the body froze while the timeline ran on. A Resting
// agent paused for 600 minutes resumed with its window long past and
// instantly banked the +40 rest recovery (energy 20 -> 59 within 3
// minutes, "Rest at Residential District" recorded) without resting a
// minute; a paused Working agent collected full shift credit (+5
// confidence) for a shift spent frozen; and the loneliness bonus
// accrued 10 hours through the freeze. step() now shifts a paused
// agent's live timers by each elapsed minute, so resume continues
// where pause left off.
describe('a paused agent\'s timers freeze with it', () => {
  it('a paused Resting agent resumes its rest instead of instantly completing it', () => {
    const e = new SimEngine(42)
    drive(e, 5)
    const home = LOCATIONS.find(l => l.id === 'residential')!
    const a = e.agents[0]
    a.pos = { ...home.entrance }
    a.state = 'Resting'
    a.goal = 'Rest'
    a.activity = 'Resting at home'
    a.activityUntil = e.simMinutes + 60
    a.cooldownUntil = 0
    a.path = []
    a.dest = { ...home.entrance }
    a.energy = 20
    a.hunger = 20
    ;(a as any)._target = { loc: home, state: 'Resting', activity: 'Resting at home', durationMin: 60 }
    a.paused = true
    drive(e, 600)
    a.paused = false
    drive(e, 3)
    // Still resting: 57 of the 60 minutes remain, so no recovery yet
    // and no completion recorded (energy only drained ~0.75).
    expect(a.state).toBe('Resting')
    expect(a.energy).toBeLessThan(21)
    expect(a.recentActions).not.toContain('Rest at Residential District')
    // The rest completes after its remaining minutes, with the +40.
    drive(e, 60)
    expect(a.recentActions).toContain('Rest at Residential District')
    expect(a.energy).toBeGreaterThan(40)
  })

  it('a paused Working agent earns no shift credit while frozen', () => {
    const e = new SimEngine(42)
    drive(e, 5)
    const office = LOCATIONS.find(l => l.id === 'office')!
    const a = e.agents[0]
    a.pos = { ...office.entrance }
    a.state = 'Working'
    a.goal = 'Work'
    a.activity = 'Working at Office Building'
    a.activityUntil = e.simMinutes + 90
    a.cooldownUntil = 0
    a.path = []
    a.dest = { ...office.entrance }
    a.energy = 80
    a.confidence = 50
    ;(a as any)._target = { loc: office, state: 'Working', activity: 'Working at Office Building', durationMin: 90 }
    a.paused = true
    drive(e, 600)
    a.paused = false
    drive(e, 3)
    // Still on shift: no +5 confidence, no completion recorded.
    expect(a.state).toBe('Working')
    expect(a.confidence).toBeLessThan(52)
    expect(a.recentActions).not.toContain('Work at Office Building')
    drive(e, 90)
    expect(a.recentActions).toContain('Work at Office Building')
  })

  it('goal clocks do not accrue bonuses while paused', () => {
    const e = new SimEngine(42)
    drive(e, 5)
    const a = e.agents[0]
    const offset = () => e.simMinutes - (e as any).lastSocial.get(a.id)
    const before = offset()
    a.paused = true
    drive(e, 600)
    // The loneliness offset is unchanged by the freeze, so resume
    // does not hand the agent a maxed Socialize bonus.
    expect(offset()).toBe(before)
    expect((e as any).lastShop.get(a.id)).toBe(e.simMinutes - before)
    expect((e as any).lastCommute.get(a.id)).toBe(e.simMinutes - before)
  })

  it('a paused agent\'s post-conversation cooldown is preserved, not expired', () => {
    const e = new SimEngine(42)
    drive(e, 5)
    const a = e.agents[0]
    a.state = 'Idle'
    a.activity = 'Finished conversation'
    a.activityUntil = 0
    a.cooldownUntil = e.simMinutes + 5
    a.path = []
    a.dest = null
    ;(a as any)._target = undefined
    a.paused = true
    drive(e, 600)
    expect(a.cooldownUntil - e.simMinutes).toBe(5)
  })
})
