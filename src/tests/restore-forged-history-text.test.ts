import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { LOCATIONS } from '../simulation/map'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}
const locName = (id: string) => LOCATIONS.find(l => l.id === id)!.name

// restore() re-derives the history fields log()/tryPair compute —
// an event's time and agentName, a memory's tags — but the two
// displayed text fields were still trusted verbatim: an event's
// message and a memory's summary. Both are fixed templates in
// live operation (MOVEMENT/GOAL name a goal that happens at the
// event's location for that agent, SOCIAL names the other
// conversationalist, SYSTEM names the role the agent joined as,
// and every log() call passes a real agent at a real location),
// so a hand-edited save loaded forged history the Event Log,
// console, Memories view and inspector displayed as fact: a
// "completed work" GOAL at Central Park for an office worker, an
// "arrived at Office Building to eat" MOVEMENT, a null-agent
// SYSTEM row, arbitrary SOCIAL text, and memory summaries like
// "Relationship with the Moon worsened after a betrayal" on
// otherwise coherent rows. A 20k-minute probe on three seeds
// (chaos operations included) held every template with no
// null-agent or null-location event, so a genuine save is never
// touched: event rows whose message log() could not have
// written are dropped, and memory summaries are re-derived the
// way tryPair builds them.
describe('restore() does not load forged history text', () => {
  const genuineSave = () => {
    const e = new SimEngine(42)
    drive(e, 2500)
    // A genuine SYSTEM row for the template checks below.
    e.addAgent({ name: 'Zed', role: 'Chef', personality: { sociability: 50, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })
    const s = e.snapshot()
    expect(s.memories.length).toBeGreaterThan(4)
    expect(s.events.some((x: any) => x.category === 'SYSTEM')).toBe(true)
    return s
  }
  const load = (base: any, mutate: (s: any) => void) => {
    const s = JSON.parse(JSON.stringify(base))
    mutate(s)
    const e = new SimEngine(7)
    e.restore(s)
    return e
  }

  it('re-derives forged memory summaries instead of displaying them', () => {
    const base = genuineSave()
    const rel = base.memories.find((m: any) => m.type === 'relationship')
    const epi = base.memories.find((m: any) => m.type === 'episodic')
    const e = load(base, s => {
      s.memories.find((m: any) => m.id === rel.id).summary = 'Relationship with the Moon worsened after a betrayal at Central Park.'
      s.memories.find((m: any) => m.id === epi.id).summary = 'Forged: Alice stole the moon and blamed Bob.'
    })
    const otherName = base.agents.find((a: any) => a.id === rel.agentIds[0]).name
    expect(e.memories.find(m => m.id === rel.id)!.summary).toBe(`Relationship with ${otherName} improved after talking at ${locName(rel.locationId)}.`)
    // The episodic text names the source event's agent first, and
    // matches the event's own message, exactly as tryPair wrote it.
    const keptEpi = e.memories.find(m => m.id === epi.id)!
    expect(keptEpi.summary).toBe(epi.summary)
    expect(keptEpi.summary).toBe(e.events.find(x => x.id === epi.sourceEventId)!.message)
  })

  it('drops events whose message names a goal that cannot happen there', () => {
    const base = genuineSave()
    const goal = base.events.find((x: any) => x.category === 'GOAL')
    const goalAgent = base.agents.find((a: any) => a.id === goal.agentId)
    const e1 = load(base, s => {
      const row = s.events.find((x: any) => x.id === goal.id)
      row.message = `${goalAgent.name} completed work.`; row.locationId = 'park'
    })
    // Work at the park is genuine only for a park worker; pick a
    // location the goal cannot happen at for this agent either way.
    if (goalAgent.workplace === 'park') {
      const e1b = load(base, s => {
        const row = s.events.find((x: any) => x.id === goal.id)
        row.message = `${goalAgent.name} completed work.`; row.locationId = 'office'
      })
      expect(e1b.events.some(x => x.id === goal.id)).toBe(false)
    } else {
      expect(e1.events.some(x => x.id === goal.id)).toBe(false)
    }
    const mov = base.events.find((x: any) => x.category === 'MOVEMENT')
    const movAgent = base.agents.find((a: any) => a.id === mov.agentId)
    const e2 = load(base, s => {
      const row = s.events.find((x: any) => x.id === mov.id)
      row.message = `${movAgent.name} arrived at Office Building to eat.`; row.locationId = 'office'
    })
    expect(e2.events.some(x => x.id === mov.id)).toBe(false)
    // Free text in place of a template is dropped the same way.
    const e3 = load(base, s => { s.events.find((x: any) => x.id === mov.id).message = 'something happened' })
    expect(e3.events.some(x => x.id === mov.id)).toBe(false)
  })

  it('drops SOCIAL rows naming a ghost, the agent itself, or free text — and their memories', () => {
    const base = genuineSave()
    const epi = base.memories.find((m: any) => m.type === 'episodic')
    const ev = base.events.find((x: any) => x.id === epi.sourceEventId)
    const evAgent = base.agents.find((a: any) => a.id === ev.agentId)
    for (const message of [
      `${evAgent.name} and Ghosty talked at ${locName(ev.locationId)} about their day.`,
      `${evAgent.name} and ${evAgent.name} talked at ${locName(ev.locationId)} about their day.`,
      'Forged social event text!!!',
    ]) {
      const e = load(base, s => { s.events.find((x: any) => x.id === ev.id).message = message })
      expect(e.events.some(x => x.id === ev.id)).toBe(false)
      // The memories sourced from the dropped row go with it.
      expect(e.memories.some(m => m.id === epi.id)).toBe(false)
      const evIds = new Set(e.events.map(x => x.id))
      for (const m of e.memories) expect(evIds.has(m.sourceEventId)).toBe(true)
    }
  })

  it('drops null-agent and forged-role SYSTEM rows', () => {
    const base = genuineSave()
    const sys = base.events.find((x: any) => x.category === 'SYSTEM')
    const e1 = load(base, s => { s.events.unshift({ id: 'ev-forged-null', tick: s.tick, time: '08:00', category: 'SYSTEM', agentId: null, agentName: 'System', locationId: null, message: 'System: the city was deleted.' }) })
    expect(e1.events.some(x => x.id === 'ev-forged-null')).toBe(false)
    const e2 = load(base, s => { s.events.find((x: any) => x.id === sys.id).message = 'Zed joined Smallville as Supreme Ruler.' })
    expect(e2.events.some(x => x.id === sys.id)).toBe(false)
    // A null location on any category is a row log() never writes.
    const e3 = load(base, s => { s.events.find((x: any) => x.id === sys.id).locationId = null })
    expect(e3.events.some(x => x.id === sys.id)).toBe(false)
  })

  it('leaves a genuine save untouched', () => {
    const base = genuineSave()
    const before = JSON.parse(JSON.stringify(base))
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(base)))
    expect(e.memories).toEqual(before.memories)
    expect(e.events).toEqual(before.events)
    expect(() => drive(e, 2000)).not.toThrow()
  })
})
