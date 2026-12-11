import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

// restore() validated that stats are finite, but not that they are in
// range: a hand-edited save with energy 500 / sociability 500 passed,
// the inspector then showed "Energy: 350%" after 600 sim-minutes, and
// the sociability-500 agent picked Socialize at every decision for
// 3,000 minutes — its utility (500 * 0.8) outbid even a critical-
// hunger meal — never working or eating. Live operation keeps every
// bounded stat in [0, 100]; a restored agent must be clamped to it.
describe('restore() clamps out-of-range stats', () => {
  it('a save with out-of-range stats and traits loads with every value in [0, 100]', () => {
    const src = new SimEngine(42)
    drive(src, 3000)
    const snap: any = src.snapshot()
    // Forge the stats on an agent with a real relationship, so the
    // score clamp assertion below rides on a genuine mirrored pair.
    const a0 = snap.agents.find((a: any) => Object.keys(a.relationships).length > 0)
    const otherId = Object.keys(a0.relationships)[0]
    const other = snap.agents.find((a: any) => a.id === otherId)
    const c = Math.max(...['episodic', 'relationship'].flatMap(t => [snap.memories.filter((m: any) => m.type === t && m.ownerId === a0.id && m.agentIds[0] === otherId).length, snap.memories.filter((m: any) => m.type === t && m.ownerId === otherId && m.agentIds[0] === a0.id).length]))
    a0.energy = 500; a0.hunger = -50; a0.mood = 999; a0.confidence = -20
    a0.personality.sociability = 500; a0.personality.curiosity = -100
    a0.sociability = 500
    // A real mirrored pair, so the clamp assertion survives the
    // relationship-key repair (restore-relationships.test.ts): the
    // 999 clamps to 100, matching the mirror, and the NaN entry
    // names no agent and is dropped either way. The score then
    // settles to the value the pair's surviving history proves
    // (restore-relationship-score-lattice.test.ts).
    a0.relationships = { [otherId]: 999, nobody: Number.NaN }
    other.relationships = { [a0.id]: 100 }
    const e = new SimEngine(7)
    e.restore(snap)
    const a = e.agents.find(x => x.id === a0.id)!
    expect(a.energy).toBe(100); expect(a.hunger).toBe(0); expect(a.mood).toBe(100); expect(a.confidence).toBe(0)
    expect(a.personality.sociability).toBe(100); expect(a.personality.curiosity).toBe(0)
    expect(a.sociability).toBe(100)
    expect(a.relationships).toEqual({ [otherId]: Math.min(100, 50 + 8 * Math.max(c, 1)) })
    // And the values stay in range as the world runs: before the fix
    // energy was still 350 after 600 minutes of drain.
    drive(e, 600)
    for (const ag of e.agents) {
      for (const v of [ag.energy, ag.hunger, ag.mood, ag.confidence, ag.sociability, ag.personality.sociability, ag.personality.energyNeed, ag.personality.curiosity, ag.personality.routine]) {
        expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(100)
      }
    }
  })
  it('a clamped agent picks varied goals instead of only Socialize', () => {
    const src = new SimEngine(42)
    const snap: any = src.snapshot()
    snap.agents[0].personality.sociability = 500
    snap.agents[0].sociability = 500
    const e = new SimEngine(7)
    e.restore(snap)
    const a = e.agents[0]
    const picked = new Set<string>()
    const acc = { v: 0 }
    let last = ''
    for (let i = 0; i < 3000; i++) { e.step(1, acc); if (a.goal !== last && a.goal !== 'Settle in') { picked.add(a.goal); last = a.goal } }
    // Before the fix the set was exactly {Socialize, Commute}: the
    // agent never worked or ate in 3,000 minutes.
    expect(picked.has('Work')).toBe(true)
    expect(picked.has('Eat')).toBe(true)
  })
  it('a well-formed save keeps its stats unchanged', () => {
    const src = new SimEngine(42)
    drive(src, 200)
    const snap: any = src.snapshot()
    const before = snap.agents.map((a: any) => [a.energy, a.hunger, a.mood, a.confidence, a.personality.sociability])
    const e = new SimEngine(7)
    e.restore(snap)
    expect(e.agents.map(a => [a.energy, a.hunger, a.mood, a.confidence, a.personality.sociability])).toEqual(before)
  })
  it('a save whose display sociability disagrees with personality loads with the two in sync', () => {
    const src = new SimEngine(42)
    const snap: any = src.snapshot()
    snap.agents[0].sociability = 20
    snap.agents[0].personality.sociability = 80
    const e = new SimEngine(7)
    e.restore(snap)
    // Personality is the value pickGoal reads; the inspector shows the
    // top-level copy. Before the fix the copy kept its edited 20 while
    // the agent behaved as an 80.
    expect(e.agents[0].sociability).toBe(80)
    expect(e.agents[0].personality.sociability).toBe(80)
  })
  it('a save with a non-boolean paused flag loads with a real boolean and the agent runs', () => {
    const src = new SimEngine(42)
    const snap: any = src.snapshot()
    snap.agents[0].paused = 'yes'
    const e = new SimEngine(7)
    e.restore(snap)
    expect(e.agents[0].paused).toBe(false)
    // Before the fix the truthy string froze the agent: step() skips
    // any agent whose paused flag is truthy, so it sat Idle forever.
    drive(e, 120)
    expect(e.agents[0].state).not.toBe('Idle')
  })
})
