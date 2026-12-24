import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

// Regression: dragging the inspector's sociability slider low made
// Socialize mathematically unwinnable for curious agents — the
// mirror of the sociability-100 dead goals. Socialize's ceiling was
// sociability * 0.8 + the 45-point loneliness cap, but Shop's floor
// is curiosity * 0.8 (64 for Alice, 76 for Diana/Quinn), so below a
// sociability of ~24 Alice's Socialize (max 61 at 20) could never
// outbid Shop in a spare hour, and the low-mood +20 never rescued
// her (105 low-mood minutes in the probe). In 30k-minute probes
// Alice at sociability 0, 10 and 20 spent 0 minutes Socializing or
// Conversing and formed no relationships — "No relationships yet"
// forever — and an added agent at sociability 0 (curiosity 60, Shop
// floor 48 > 45) never socialized either. The loneliness cap is now
// 80, above every Shop floor, so days alone eventually outbid
// shopping whatever the slider says; it still self-limits, because
// the bonus only grows while the agent goes without social time and
// one outing resets it.
describe('low sociability keeps Socialize reachable', () => {
  it('agents at sociability 0 still socialize and converse', () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    const targets = ['Alice', 'Diana', 'Quinn'].map(name => e.agents.find(a => a.name === name)!)
    for (const a of targets) e.setSociability(a.id, 0)
    // The Add Agent form reaches sociability 0 too, with curiosity 60.
    targets.push(e.addAgent({ name: 'Zed', role: 'Janitor', personality: { sociability: 0, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 }))
    const minutes = new Map<string, Map<string, number>>()
    for (let i = 0; i < 30000; i++) {
      e.step(1, acc)
      for (const a of targets) {
        let m = minutes.get(a.id); if (!m) { m = new Map(); minutes.set(a.id, m) }
        m.set(a.state, (m.get(a.state) ?? 0) + 1)
      }
    }
    const report: string[] = []
    for (const a of targets) {
      const m = minutes.get(a.id)!
      for (const state of ['Socializing', 'Conversing']) {
        if ((m.get(state) ?? 0) === 0) report.push(`${a.name} never ${state}`)
      }
      if (Object.keys(a.relationships).length === 0) report.push(`${a.name} formed no relationships`)
    }
    expect(report).toEqual([])
  }, 120000)
})
