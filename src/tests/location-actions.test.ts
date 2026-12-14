import { describe, it, expect } from 'vitest'
import { SimEngine, AGENT_STATES } from '../simulation/engine'
import { LOCATIONS } from '../simulation/map'

// Regression: the Locations view prints each location's `actions`
// list, but the lists did not describe what happens there. Central
// Park claimed 'Resting' — Rest always goes to the Residential
// District, so nobody ever rests in the park — and the Bus Stop
// claimed 'Waiting', a state live operation never sets (the Commute
// activity is 'Waiting for the bus', state 'Commuting'). Meanwhile
// Working was missing from five of the seven workplaces: in a
// 30,000-minute probe on three seeds it was the most common state
// at the cafe, the park and the bus stop, and the second most
// common at the shop and restaurant, yet none of those lists
// mentioned it. The cafe list also mixed goal names ('Eat',
// 'Socialize') with a state name ('Conversing') while every other
// list used state names.
describe('location actions', () => {
  it('lists exactly the activity states that occur at each entrance', () => {
    const expected: Record<string, string[]> = {
      cafe: ['Eating', 'Socializing', 'Conversing', 'Working'],
      park: ['Socializing', 'Conversing', 'Working'],
      residential: ['Resting', 'Sleeping'],
      townhall: ['Working'],
      shop: ['Shopping', 'Working'],
      office: ['Working'],
      restaurant: ['Eating', 'Working'],
      bus: ['Commuting', 'Working'],
    }
    for (const loc of LOCATIONS) {
      expect([...loc.actions].sort(), loc.id).toEqual([...expected[loc.id]].sort())
      for (const action of loc.actions) expect(AGENT_STATES).toContain(action)
    }
  })

  it('every listed action is observed live, and no unlisted activity occurs there', () => {
    const e = new SimEngine(42); const acc = { v: 0 }
    const seen = new Map<string, Set<string>>(LOCATIONS.map(l => [l.id, new Set<string>()]))
    for (let i = 0; i < 20000; i++) {
      e.step(1, acc)
      for (const a of e.agents) {
        if (a.path.length || a.state === 'Idle') continue
        const loc = LOCATIONS.find(l => l.entrance.x === Math.round(a.pos.x) && l.entrance.y === Math.round(a.pos.y))
        if (loc) seen.get(loc.id)!.add(a.state)
      }
    }
    for (const loc of LOCATIONS) {
      // No dead entries (the park's 'Resting', the bus stop's
      // 'Waiting') and no missing ones (Working at five workplaces).
      expect([...seen.get(loc.id)!].sort(), loc.id).toEqual([...loc.actions].sort())
    }
  }, 120000)
})
