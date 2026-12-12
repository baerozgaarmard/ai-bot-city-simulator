import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

// tryPair builds a conversation's SOCIAL event and its four
// memories from the same two agents: the message names the pair
// ("Alice and Bob talked at Central Park about their day.") and
// each memory's one participant is the other member of that pair.
// restore()'s coherence filter checked that the event's agent is
// exactly one of the memory's pair and that the pair holds a
// relationship entry, but never that the memory's pair is the
// pair the event's message names. A hand-edited save could
// therefore re-point a memory at a third agent the owner happens
// to have a relationship with — sourced from Alice's conversation
// with Bob, Alice's memory now named Charlie: the summary
// re-derivation rewrote it as "Alice and Charlie talked at
// Central Park about their day.", so the Memories view and the
// inspector's Recent Memories contradicted the Event Log's own
// record of the same conversation, Charlie collected the
// relevantMemories participant bonus and relationship-floor
// credit for a conversation she never had, and the forged row
// persisted across every later save. The bystander case in
// restore-history-coherence only drops because that bystander
// holds no relationship entry with the owner; a related bystander
// passed. A genuine save is never touched: tryPair's message and
// memories always name the same pair.
describe('restore() requires a memory pair to match its source event pair', () => {
  const genuineSave = () => {
    const e = new SimEngine(42)
    drive(e, 6000)
    const s = e.snapshot()
    expect(s.memories.length).toBeGreaterThan(8)
    return s
  }
  const load = (base: any, mutate: (s: any) => void) => {
    const s = JSON.parse(JSON.stringify(base))
    mutate(s)
    const e = new SimEngine(7)
    e.restore(s)
    return e
  }
  // A memory whose owner authored its source event and also holds
  // a relationship with a third agent — the substitution the old
  // filter let through. (When the event's agent is the memory's
  // participant instead, re-pointing the participant already
  // fails the event-agent-is-one-of-the-pair check.)
  const fixture = (base: any) => {
    for (const m of base.memories) {
      const ev = base.events.find((x: any) => x.id === m.sourceEventId)
      if (!ev || ev.agentId !== m.ownerId) continue
      const owner = base.agents.find((a: any) => a.id === m.ownerId)
      const third = base.agents.find((a: any) => a.id !== m.ownerId && a.id !== m.agentIds[0] && owner.relationships[a.id] !== undefined)
      if (third) return { victim: m, owner, third }
    }
    throw new Error('fixture: no memory with a related bystander')
  }

  it('drops a memory re-pointed at a related bystander', () => {
    const base = genuineSave()
    const { victim, owner, third } = fixture(base)
    const e = load(base, s => { s.memories.find((m: any) => m.id === victim.id).agentIds = [third.id] })
    expect(e.memories.some(m => m.id === victim.id)).toBe(false)
    // Below the memory cap the quartet must be whole, so dropping
    // the forged row drops its conversation entire (see
    // restore-conversation-quartet): a SOCIAL event whose memories
    // were pruned is live state only at the cap.
    expect(e.events.some(ev => ev.id === victim.sourceEventId)).toBe(false)
    expect(e.memories.some(m => m.sourceEventId === victim.sourceEventId)).toBe(false)
    // No relevance hijack and no fabricated summary for the pair.
    expect(e.relevantMemories(owner.id, third.id).some(m => m.id === victim.id)).toBe(false)
    expect(e.memories.some(m => m.ownerId === owner.id && m.sourceEventId === victim.sourceEventId && m.agentIds[0] === third.id)).toBe(false)
  })

  it('drops a memory whose owner is the bystander', () => {
    const base = genuineSave()
    const { victim, owner, third } = fixture(base)
    // Same source event, but the memory now belongs to the third
    // agent, naming the original owner as its participant.
    const e = load(base, s => {
      const m = s.memories.find((x: any) => x.id === victim.id)
      m.ownerId = third.id; m.agentIds = [owner.id]
    })
    expect(e.memories.some(m => m.id === victim.id)).toBe(false)
  })

  it('the forged pair collects no relationship-floor credit', () => {
    const base = genuineSave()
    const { victim, owner, third } = fixture(base)
    const before = owner.relationships[third.id]
    const e = load(base, s => { s.memories.find((m: any) => m.id === victim.id).agentIds = [third.id] })
    const restoredOwner = e.agents.find(a => a.id === owner.id)!
    // The score may only move if the pair's surviving genuine
    // memories justify it; the dropped forgery adds nothing.
    const genuine = load(base, () => {})
    expect(restoredOwner.relationships[third.id]).toBe(genuine.agents.find(a => a.id === owner.id)!.relationships[third.id])
    expect(restoredOwner.relationships[third.id]).toBe(before)
  })

  it('a genuine save round-trips untouched and the drop does not resurrect', () => {
    const base = genuineSave()
    const genuine = load(base, () => {})
    expect(genuine.memories.length).toBe(base.memories.length)
    expect(genuine.snapshot().memories).toEqual(base.memories)
    const { victim, third } = fixture(base)
    const e = load(base, s => { s.memories.find((m: any) => m.id === victim.id).agentIds = [third.id] })
    const again = new SimEngine(9)
    again.restore(e.snapshot())
    expect(again.memories.some(m => m.id === victim.id)).toBe(false)
  })
})
