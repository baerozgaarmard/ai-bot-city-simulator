import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

const socialCount = (events: any[]) => events.filter(ev => ev.category === 'SOCIAL').length

// tryPair writes a conversation's history as one indivisible quartet:
// one SOCIAL event and exactly four memories linking to it (episodic
// and relationship, for each participant). While fewer than 1000
// memories survive the cap never pruned one, and log(), clearEvents()
// and snapshot() all spare referenced events — so in a complete
// history every SOCIAL event still carries all four memories, and
// every memory's quartet is whole. restore() checked each row's
// coherence individually but never the quartet, so a hand-edited save
// that deleted three of a conversation's four memories loaded the
// survivor as a one-sided history — one participant remembered the
// relationship improving, the other had no memory of the talk at
// all — and a SOCIAL event stripped of all four memories still
// counted toward the exact interactions total. restore() now drops
// an incomplete conversation whole (its surviving memories and its
// event) while the history is complete; at the 1000-memory cap
// pruning legitimately leaves partial quartets, so nothing is
// dropped there. A real save is never touched: its quartets are
// whole below the cap and its partial ones sit at the cap.
describe('restore() drops incomplete conversation quartets from a complete history', () => {
  it('a conversation missing three of its four memories is dropped whole', () => {
    const src = new SimEngine(42)
    drive(src, 3000)
    const snap: any = src.snapshot()
    expect(snap.memories.length).toBeLessThan(1000)
    const social = snap.events.filter((ev: any) => ev.category === 'SOCIAL')
    expect(social.length).toBeGreaterThan(1)
    const victim = social[0]
    const quartet = snap.memories.filter((m: any) => m.sourceEventId === victim.id)
    expect(quartet.length).toBe(4)
    // Keep only one relationship memory of the conversation.
    const kept = quartet.find((m: any) => m.type === 'relationship')
    snap.memories = snap.memories.filter((m: any) => m.sourceEventId !== victim.id || m.id === kept.id)
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    expect(e.events.some(ev => ev.id === victim.id)).toBe(false)
    expect(e.memories.some(m => m.sourceEventId === victim.id)).toBe(false)
    expect(e.memories.length).toBe(snap.memories.length - 1)
    expect(e.interactions).toBe(social.length - 1)
    // No resurrection through a re-save.
    const e2 = new SimEngine(9)
    e2.restore(e.snapshot())
    expect(e2.events.some(ev => ev.id === victim.id)).toBe(false)
    expect(e2.interactions).toBe(social.length - 1)
  })

  it('a SOCIAL event stripped of all four memories does not count as an interaction', () => {
    const src = new SimEngine(42)
    drive(src, 3000)
    const snap: any = src.snapshot()
    const social = snap.events.filter((ev: any) => ev.category === 'SOCIAL')
    expect(social.length).toBeGreaterThan(1)
    const victim = social[0]
    snap.memories = snap.memories.filter((m: any) => m.sourceEventId !== victim.id)
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    expect(e.events.some(ev => ev.id === victim.id)).toBe(false)
    expect(socialCount(e.events)).toBe(social.length - 1)
    expect(e.interactions).toBe(social.length - 1)
  })

  it('at the memory cap, pruned partial quartets are kept', () => {
    const src = new SimEngine(42)
    drive(src, 30000)
    const snap: any = src.snapshot()
    expect(snap.memories.length).toBe(1000)
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    expect(e.memories.length).toBe(1000)
    expect(socialCount(e.events)).toBe(socialCount(snap.events))
    expect(e.interactions).toBe(snap.interactions)
  })

  it('a genuine save round-trips with its quartets untouched', () => {
    for (const seed of [42, 777]) {
      const src = new SimEngine(seed)
      drive(src, 3000)
      src.clearEvents()
      drive(src, 500)
      const snap: any = src.snapshot()
      expect(snap.memories.length).toBeLessThan(1000)
      expect(snap.memories.length % 4).toBe(0)
      const e = new SimEngine(7)
      e.restore(JSON.parse(JSON.stringify(snap)))
      expect(e.memories.length).toBe(snap.memories.length)
      expect(socialCount(e.events)).toBe(socialCount(snap.events))
      expect(e.interactions).toBe(snap.interactions)
    }
  })
})
