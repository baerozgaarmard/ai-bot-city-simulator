import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

// Regression (2026-12-11 run-1 bug hunt): restore() deduped history
// rows by id only. Live operation also keeps history content-unique
// — an agent arrives, completes a goal or starts one conversation
// at most once per decision tick, and tryPair writes each owner
// exactly one episodic and one relationship memory per SOCIAL
// event — so a hand-edited save that re-issued the same event and
// memory rows under fresh ids loaded them as duplicated history:
// the Event Log showed one conversation three times, the
// inspector's Recent Memories listed one memory three times, and
// relevantMemories returned the copies in place of real memories.
// restore() now dedupes events by content and memories by
// (owner, type, source event); a genuine save is untouched.
describe('restore duplicate history rows', () => {
  const genuineSnap = () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    for (let i = 0; i < 4000; i++) e.step(1, acc)
    return JSON.parse(JSON.stringify(e.snapshot()))
  }

  it('drops event and memory rows duplicated under fresh ids', () => {
    const snap = genuineSnap()
    const social = snap.events.find((ev: any) => ev.category === 'SOCIAL')
    const mem = snap.memories[0]
    expect(social).toBeTruthy()
    expect(mem).toBeTruthy()
    snap.events.unshift({ ...social, id: 'ev-forged-1' }, { ...social, id: 'ev-forged-2' })
    snap.memories.unshift({ ...mem, id: 'mem-forged-1' }, { ...mem, id: 'mem-forged-2' })
    const e = new SimEngine(7)
    e.restore(snap)
    const keptEvents = e.events.filter(ev => ev.category === social.category && ev.agentId === social.agentId && ev.locationId === social.locationId && ev.tick === social.tick && ev.message === social.message)
    expect(keptEvents).toHaveLength(1)
    // The surviving copy is the original the memories link to, not a re-issued id.
    expect(keptEvents[0].id).toBe(social.id)
    expect(e.memories.filter(m => m.ownerId === mem.ownerId && m.type === mem.type && m.sourceEventId === mem.sourceEventId)).toHaveLength(1)
    // The inspector's Recent Memories and relevance list hold the memory once.
    const recent = e.memories.filter(m => m.ownerId === mem.ownerId).slice(0, 5)
    expect(recent.filter(m => m.summary === mem.summary && m.sourceEventId === mem.sourceEventId)).toHaveLength(1)
    const relKeys = e.relevantMemories(mem.ownerId).map(m => `${m.ownerId}|${m.type}|${m.sourceEventId}`)
    expect(new Set(relKeys).size).toBe(relKeys.length)
    // The surviving memory still links to a surviving event.
    expect(e.events.some(ev => ev.id === mem.sourceEventId)).toBe(true)
  })

  it('duplicates do not resurrect through a re-save', () => {
    const snap = genuineSnap()
    const social = snap.events.find((ev: any) => ev.category === 'SOCIAL')
    snap.events.unshift({ ...social, id: 'ev-forged-1' })
    const e = new SimEngine(7)
    e.restore(snap)
    const e2 = new SimEngine(9)
    e2.restore(JSON.parse(JSON.stringify(e.snapshot())))
    expect(e2.events.filter(ev => ev.tick === social.tick && ev.message === social.message)).toHaveLength(1)
  })

  it('a genuine save is restored untouched', () => {
    const snap = genuineSnap()
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    expect(e.events.map(ev => ev.id)).toEqual(snap.events.map((ev: any) => ev.id))
    expect(e.memories.map(m => m.id)).toEqual(snap.memories.map((m: any) => m.id))
  })
})
