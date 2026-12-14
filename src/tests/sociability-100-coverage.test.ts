import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

// Regression: dragging the inspector's sociability slider to 100 made
// Work and Shop mathematically unwinnable for part of the city.
// Socialize's floor at sociability 100 is 80 (100 * 0.8, before its
// mood and loneliness bonuses), above Work's daytime maximum for
// routine <= 33 (70 + routine * 0.3) and Shop's maximum for
// curiosity <= 43 (curiosity * 0.8 + the 45 cap on its time bonus).
// In 30k-minute probes with one slider at 100, Diana (routine 30)
// and Tara (25) spent 0 minutes Working, and Ethan, Ian, Leo and
// Sam (curiosity 30-40) spent 0 minutes Shopping — the dead-goal
// failure the loneliness/shopping/commuting bonuses fixed at seed
// traits, reopened by the one trait the user can change. Socialize
// now carries a satiation penalty after an outing (12, decaying
// over six hours), dropping its floor to 68 right after social
// time so work and shopping win the next spare hours. The whole
// city at 100 is the compact form of the probe: on the unfixed code
// Diana and Tara never work and Ethan, Ian, Leo and Sam never shop
// in this run either.
describe('sociability slider at 100 keeps every goal reachable', () => {
  it('every agent still works, shops, commutes and converses', () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    for (const a of e.agents) e.setSociability(a.id, 100)
    const minutes = new Map<string, Map<string, number>>()
    for (let i = 0; i < 30000; i++) {
      e.step(1, acc)
      for (const a of e.agents) {
        let m = minutes.get(a.id); if (!m) { m = new Map(); minutes.set(a.id, m) }
        m.set(a.state, (m.get(a.state) ?? 0) + 1)
      }
    }
    const report: string[] = []
    for (const a of e.agents) {
      const m = minutes.get(a.id)!
      for (const state of ['Working', 'Shopping', 'Commuting', 'Conversing']) {
        if ((m.get(state) ?? 0) === 0) report.push(`${a.name} never ${state}`)
      }
    }
    expect(report).toEqual([])
  }, 120000)
})
