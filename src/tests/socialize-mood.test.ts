import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

// Regression: a completed Socialize paid nothing back — Eating restores
// hunger/energy, Resting/Sleeping restore energy, Working lifts
// confidence, but the outing pickGoal prescribes for low mood
// (the mood < 50 bonus) never lifted mood. At seed sociability
// (<= 85) step()'s fed-and-rested recovery covers it, but the Add
// Agent form and the inspector slider both reach sociability 100,
// where the loop closed into the low-mood trap: Socialize's floor
// (100 * 0.8 + 20) beats Work's daytime maximum for most routines,
// the agent socialized through the night instead of sleeping, and
// the hunger/exhaustion dent held mood under 50 — and the bonus in
// place — forever. An added agent at sociability 100, energy 0,
// mood 0 spent all 30,000 probe minutes below mood 50 and never
// worked, shopped or commuted; Mia with her slider at 100 was below
// 50 for 29,262 of 30,000 minutes and ended at mood 0. A completed
// outing now lifts mood +3, like a completed shift lifts confidence.
describe('completed Socialize lifts mood', () => {
  it('a sociability-100 agent starting exhausted and glum escapes the low-mood trap', () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    const a = e.addAgent({ name: 'Probe', role: 'Wizard', personality: { sociability: 100, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 0, mood: 0 })
    const states = new Map<string, number>()
    let moodLow = 0
    for (let i = 0; i < 30000; i++) {
      e.step(1, acc)
      states.set(a.state, (states.get(a.state) ?? 0) + 1)
      if (a.mood < 50) moodLow++
    }
    // Before the fix: moodLow was 30,000 and Working/Shopping/Commuting
    // were all 0. With the +3 lift the agent recovers and holds a
    // normal routine (measured: ~3,100 low-mood minutes).
    expect(moodLow).toBeLessThan(10000)
    expect(states.get('Working') ?? 0).toBeGreaterThan(0)
    expect(states.get('Shopping') ?? 0).toBeGreaterThan(0)
    expect(states.get('Commuting') ?? 0).toBeGreaterThan(0)
    expect(a.mood).toBeGreaterThan(50)
  }, 120000)

  it('completing a Socializing window adds the mood lift', () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    let a = e.agents.find(x => x.state === 'Socializing')
    let guard = 0
    while (!a && guard++ < 5000) { e.step(1, acc); a = e.agents.find(x => x.state === 'Socializing') }
    expect(a).toBeDefined()
    a!.mood = 50; a!.hunger = 0; a!.energy = 90
    a!.activityUntil = e.simMinutes
    e.step(1, acc)
    // step()'s fed-and-rested recovery adds +0.09; the completion
    // lift is the other +3.
    expect(a!.mood).toBeGreaterThan(52.9)
    expect(a!.mood).toBeLessThan(53.2)
  })
})
