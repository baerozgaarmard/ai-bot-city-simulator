import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

// Regression: a newly added agent's display disagreed with every other
// targetless Idle agent and did not survive a save/load. addAgent set
// intention to 'Settle in', duplicating its goal, while seedAgents,
// complete(), resetAgent() and restore()'s display repair all pair
// goal 'Settle in' with intention 'Find a routine' — so the inspector
// showed "Goal: Settle in · Intention: Settle in" for every added
// agent until its first decision tick, indefinitely when the user
// adds an agent while the sim is paused. And restore()'s display
// repair did not know addAgent's 'Arriving' / 'New in Smallville.'
// pair, so saving and loading before that first tick rewrote the new
// agent's activity and thought to 'Deciding what to do next' — a
// genuine save was not restored untouched. Found in the 2026-12-09
// run-6 bug hunt by a frame-level display-coherence probe that
// checked the fields immediately after each UI operation.
describe('add agent display', () => {
  it('a new agent carries the neutral idle display', () => {
    const e = new SimEngine(42)
    const a = e.addAgent({ name: 'Zed', role: 'Chef', personality: { sociability: 50, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })
    expect(a.state).toBe('Idle')
    expect(a.goal).toBe('Settle in')
    expect(a.intention).toBe('Find a routine')
    expect(a.activity).toBe('Arriving')
    expect(a.thought).toBe('New in Smallville.')
  })

  it('an immediate save/load leaves a new agent untouched', () => {
    const e = new SimEngine(42)
    const a = e.addAgent({ name: 'Zed', role: 'Chef', personality: { sociability: 50, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })
    const e2 = new SimEngine(7)
    e2.restore(JSON.parse(JSON.stringify(e.snapshot())))
    const b = e2.agents.find(x => x.id === a.id)!
    expect(b.state).toBe(a.state)
    expect(b.activity).toBe(a.activity)
    expect(b.thought).toBe(a.thought)
    expect(b.goal).toBe(a.goal)
    expect(b.intention).toBe(a.intention)
  })
})
