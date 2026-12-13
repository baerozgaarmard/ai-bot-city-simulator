import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

// Regression: dragging the inspector's sociability slider to 100 on a
// high-routine seed agent trapped it in low mood forever. Socialize's
// floor at sociability 100 is 80 + 20 low-mood bonus = 120, above
// Work's daytime maximum for routine >= 85, Rest's 110 maximum and
// Sleep's usual ~110 at night, so Eat and Rest only won once
// hunger/energy were already critical. The hunger >= 80 /
// energy <= 10 mood dent became the agent's normal state, holding
// mood under 50 — and Socialize's floor in place — permanently; the
// +3 completed-outing lift could not outpace the dent. Leo
// (routine 95) spent 28,889 of 30,000 probe minutes below mood 50
// ending at 9, Ethan 27,307, Alice 24,486, Fiona 19,585, and an
// all-traits-100 added agent 29,026. Mia (routine 70) escaped,
// which is why the outing lift alone looked sufficient. While mood
// is low, the need bonuses in pickGoal now trigger before the dent
// zone (meal from hunger 55, rest from energy 40, night sleep from
// energy 50), fixing the cause of the low mood before prescribing
// the outing; the bonuses are mood-gated because servicing every
// agent's needs that early pinned city mood at 100 for 44-67% of
// agent-minutes.
describe('low-mood agent services needs before socializing', () => {
  it('sociability slider at 100 does not trap high-routine seed agents', () => {
    for (const name of ['Leo', 'Fiona']) {
      const e = new SimEngine(42)
      const acc = { v: 0 }
      const a = e.agents.find(x => x.name === name)!
      e.setSociability(a.id, 100)
      let moodLow = 0
      for (let i = 0; i < 30000; i++) {
        e.step(1, acc)
        if (a.mood < 50) moodLow++
      }
      // Before the fix: Leo 28,889 and Fiona 19,585 low-mood minutes.
      expect(moodLow).toBeLessThan(10000)
    }
  }, 120000)

  it('an all-traits-100 added agent escapes the low-mood trap', () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    const a = e.addAgent({ name: 'Probe', role: 'Wizard', personality: { sociability: 100, energyNeed: 100, curiosity: 100, routine: 100 }, locationId: 'cafe', energy: 80, mood: 70 })
    let moodLow = 0
    for (let i = 0; i < 30000; i++) {
      e.step(1, acc)
      if (a.mood < 50) moodLow++
    }
    // Before the fix: 29,026 low-mood minutes, ending mood 13.
    expect(moodLow).toBeLessThan(10000)
  }, 120000)
})
