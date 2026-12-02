import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { LOCATIONS } from '../simulation/map'

const run = (e: SimEngine, minutes: number) => { const acc = { v: 0 }; for (let i = 0; i < minutes; i++) e.step(1, acc) }

// Regression: tryPair recorded the conversation symmetrically — an
// episodic memory for each participant, and +8 on both sides of the
// relationship score — but wrote the "Relationship with X improved"
// memory for only one of them: whichever agent happened to trigger
// the pairing (the second to arrive, or the first the decision tick
// visited). The other participant never remembered the relationship
// improving, so the inspector's Recent Memories and the Memories view
// told the story from one side only, and relevantMemories(other)
// could never surface a relationship memory for the pair. In a
// 6,000-minute probe all 110 relationship memories were one-sided
// (110/110 without a mirror), against 220 episodic memories —
// exactly two per conversation.
describe('relationship memory symmetry', () => {
  it('both participants remember the relationship improving', () => {
    const e = new SimEngine(1234)
    const park = LOCATIONS.find(l => l.id === 'park')!
    const [a, b] = e.agents
    // Park everyone else so no third agent can pair with a or b while
    // the pair under test is being staged.
    for (const o of e.agents.slice(2)) { o.paused = true; o.pos = { x: 0, y: 0 }; o.state = 'Idle'; o.path = [] }
    for (const agent of [b, a]) {
      agent.pos = { ...park.entrance }; agent.state = 'Idle'; agent.path = []; agent.dest = null
      agent.activityUntil = 0; agent.cooldownUntil = 0
      ;(e as any).setGoal(agent, 'Socialize', park, 'Socializing', 'Socializing', 40)
    }
    expect(a.state).toBe('Conversing'); expect(b.state).toBe('Conversing')
    expect(a.relationships[b.id]).toBe(b.relationships[a.id])
    const relFor = (ownerId: string, otherId: string) =>
      e.memories.filter(m => m.type === 'relationship' && m.ownerId === ownerId && m.agentIds.includes(otherId))
    expect(relFor(a.id, b.id)).toHaveLength(1)
    expect(relFor(b.id, a.id)).toHaveLength(1)
    // Both memories describe the same conversation: same tick, same
    // source event, mirrored summaries.
    const [ma] = relFor(a.id, b.id); const [mb] = relFor(b.id, a.id)
    expect(mb.tick).toBe(ma.tick)
    expect(mb.sourceEventId).toBe(ma.sourceEventId)
    expect(ma.summary).toContain(b.name); expect(mb.summary).toContain(a.name)
  })

  it('no one-sided relationship memories over a long run', () => {
    const e = new SimEngine(42)
    run(e, 6000)
    const relMems = e.memories.filter(m => m.type === 'relationship')
    expect(relMems.length).toBeGreaterThan(0)
    // Two per conversation, like the episodic pair.
    expect(relMems.length).toBe(2 * e.interactions)
    for (const m of relMems) {
      const mirror = relMems.some(x => x.ownerId === m.agentIds[0] && x.agentIds.includes(m.ownerId) && x.tick === m.tick)
      expect(mirror, `${m.ownerId} -> ${m.agentIds[0]} at tick ${m.tick} has no mirror`).toBe(true)
    }
  })
})
