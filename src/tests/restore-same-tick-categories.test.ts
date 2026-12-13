import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { LOCATIONS } from '../simulation/map'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

// The categories one agent holds in one tick are fixed, not just
// the count per category: arrive() sets an activity window of at
// least 15 minutes, complete() a cooldown, a conversation runs 10
// minutes before either participant can talk again, and a join is
// followed by a decision tick before the agent can arrive,
// complete or talk. Live operation therefore only ever writes a
// single category for an agent in a tick, or MOVEMENT+SOCIAL when
// an arrival pairs (a 20k-minute probe on five seeds, adds,
// resets, pauses and clears included, held exactly those sets,
// SOCIAL counting both participants). restore()'s dedupes keyed
// each category separately, so a hand-edited save issuing one
// agent a GOAL and a MOVEMENT row at each of 60 ticks loaded both
// rows every tick — 60 forged completions inflating Completed
// against a saved 0 — and a GOAL beside that minute's
// conversation, or an arrival and a completion in the minute the
// agent joined, loaded the same way. The row whose loss costs
// least goes: a GOAL against any same-tick MOVEMENT, SOCIAL or
// SYSTEM, a MOVEMENT against a join, a join against a
// conversation. A real save is never touched.
const GOALS: Array<[string, string]> = [['work', 'office'], ['eat', 'restaurant'], ['eat', 'cafe'], ['rest', 'residential'], ['sleep', 'residential'], ['socialize', 'park'], ['socialize', 'cafe'], ['shop', 'shop'], ['commute', 'bus']]

const forgeConversation = (snap: any, a: any, b: any, tick: number, id: string) => {
  snap.events.unshift({ id, tick, time: '08:00', category: 'SOCIAL', agentId: a.id, agentName: a.name, locationId: 'park', message: `${a.name} and ${b.name} talked at Central Park about their day.` })
  a.relationships[b.id] = 58; b.relationships[a.id] = 58
  const summary = `${a.name} and ${b.name} talked at Central Park about their day.`
  snap.memories.unshift(
    { id: `${id}-m1`, ownerId: a.id, type: 'episodic', tick, agentIds: [b.id], locationId: 'park', summary, importance: 7, valence: 1, sourceEventId: id, tags: ['social', 'park'] },
    { id: `${id}-m2`, ownerId: b.id, type: 'episodic', tick, agentIds: [a.id], locationId: 'park', summary, importance: 7, valence: 1, sourceEventId: id, tags: ['social', 'park'] },
    { id: `${id}-m3`, ownerId: a.id, type: 'relationship', tick, agentIds: [b.id], locationId: 'park', summary: `Relationship with ${b.name} improved after talking at Central Park.`, importance: 5, valence: 1, sourceEventId: id, tags: ['relationship'] },
    { id: `${id}-m4`, ownerId: b.id, type: 'relationship', tick, agentIds: [a.id], locationId: 'park', summary: `Relationship with ${a.name} improved after talking at Central Park.`, importance: 5, valence: 1, sourceEventId: id, tags: ['relationship'] },
  )
}

const cleanSocialSnap = () => {
  const src = new SimEngine(42)
  drive(src, 500)
  const snap: any = src.snapshot()
  // No surviving rows at all: a forged conversation's participants
  // must not hold a predecessor row live operation cannot precede
  // a conversation with (see restore-event-sequence).
  snap.events = []
  snap.memories = []
  for (const a of snap.agents) a.relationships = {}
  snap.interactions = 0
  return snap
}

describe('restore() keeps only live category sets per agent per tick', () => {
  it('GOAL rows sharing a tick with MOVEMENT rows all go', () => {
    const src = new SimEngine(42)
    drive(src, 3000)
    const snap: any = src.snapshot()
    const alice = snap.agents[0]
    let n = 0
    for (let tick = snap.tick - 60; tick < snap.tick; tick++) {
      for (const [goal, locId] of GOALS) {
        const loc = LOCATIONS.find(l => l.id === locId)!
        snap.events.unshift({ id: `forge-goal-${n}`, tick, time: '08:00', category: 'GOAL', agentId: alice.id, agentName: alice.name, locationId: locId, message: `${alice.name} completed ${goal}.` })
        snap.events.unshift({ id: `forge-move-${n}`, tick, time: '08:00', category: 'MOVEMENT', agentId: alice.id, agentName: alice.name, locationId: locId, message: `${alice.name} arrived at ${loc.name} to ${goal}.` })
        n++
      }
    }
    snap.completed = 0
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    expect(e.events.filter(ev => ev.id.startsWith('forge-goal'))).toHaveLength(0)
    expect(e.events.filter(ev => ev.id.startsWith('forge-move'))).toHaveLength(60)
    // Completed counts only the genuine GOAL rows that survive.
    expect(e.completed).toBe(e.events.filter(ev => ev.category === 'GOAL').length)
    expect(e.events.filter(ev => ev.category === 'GOAL' && !ev.id.startsWith('forge')).length).toBeGreaterThan(0)
    // No resurrection through a re-save.
    const e2 = new SimEngine(9)
    e2.restore(e.snapshot())
    expect(e2.events.filter(ev => ev.id.startsWith('forge-goal'))).toHaveLength(0)
    expect(e2.completed).toBe(e.completed)
  })

  it('a GOAL beside a conversation goes, for both participants', () => {
    const snap = cleanSocialSnap()
    const [alice, bob] = snap.agents
    const tick = snap.tick - 10
    forgeConversation(snap, alice, bob, tick, 'forge-social')
    snap.events.unshift({ id: 'forge-goal-a', tick, time: '08:00', category: 'GOAL', agentId: alice.id, agentName: alice.name, locationId: 'office', message: `${alice.name} completed work.` })
    snap.events.unshift({ id: 'forge-goal-b', tick, time: '08:00', category: 'GOAL', agentId: bob.id, agentName: bob.name, locationId: 'restaurant', message: `${bob.name} completed work.` })
    snap.completed = 0
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    expect(e.events.some(ev => ev.id === 'forge-social')).toBe(true)
    expect(e.events.some(ev => ev.id === 'forge-goal-a')).toBe(false)
    expect(e.events.some(ev => ev.id === 'forge-goal-b')).toBe(false)
    expect(e.interactions).toBe(1)
    expect(e.memories).toHaveLength(4)
  })

  it('nothing arrives or completes in the minute an agent joins', () => {
    const src = new SimEngine(42)
    drive(src, 500)
    const zed = src.addAgent({ name: 'Zed', role: 'Chef', personality: { sociability: 60, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })
    const snap: any = src.snapshot()
    const join = snap.events.find((ev: any) => ev.category === 'SYSTEM')
    snap.events.unshift({ id: 'forge-move', tick: join.tick, time: '08:00', category: 'MOVEMENT', agentId: zed.id, agentName: 'Zed', locationId: 'restaurant', message: 'Zed arrived at Restaurant to work.' })
    snap.events.unshift({ id: 'forge-goal', tick: join.tick, time: '08:00', category: 'GOAL', agentId: zed.id, agentName: 'Zed', locationId: 'restaurant', message: 'Zed completed work.' })
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    expect(e.events.some(ev => ev.id === join.id)).toBe(true)
    expect(e.events.some(ev => ev.id === 'forge-move')).toBe(false)
    expect(e.events.some(ev => ev.id === 'forge-goal')).toBe(false)
  })

  it('a join beside a conversation goes, but an arrival pairing keeps both rows', () => {
    const snap = cleanSocialSnap()
    const [alice, bob] = snap.agents
    const tick = snap.tick - 10
    forgeConversation(snap, alice, bob, tick, 'forge-social')
    snap.events.unshift({ id: 'forge-join', tick, time: '08:00', category: 'SYSTEM', agentId: alice.id, agentName: alice.name, locationId: 'cafe', message: `${alice.name} joined Smallville as ${alice.role}.` })
    snap.events.unshift({ id: 'forge-move', tick, time: '08:00', category: 'MOVEMENT', agentId: alice.id, agentName: alice.name, locationId: 'park', message: `${alice.name} arrived at Central Park to socialize.` })
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    expect(e.events.some(ev => ev.id === 'forge-social')).toBe(true)
    expect(e.events.some(ev => ev.id === 'forge-move')).toBe(true)
    expect(e.events.some(ev => ev.id === 'forge-join')).toBe(false)
    expect(e.interactions).toBe(1)
    expect(e.memories).toHaveLength(4)
  })

  it('a genuine save round-trips untouched', () => {
    const src = new SimEngine(777)
    drive(src, 3000)
    src.addAgent({ name: 'Zed', role: 'Chef', personality: { sociability: 60, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })
    drive(src, 500)
    const snap: any = src.snapshot()
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    expect(e.events.map(ev => ev.id)).toEqual(snap.events.map((ev: any) => ev.id))
    expect(e.completed).toBe(snap.completed)
    expect(e.interactions).toBe(snap.interactions)
    expect(e.memories.map(m => m.id)).toEqual(snap.memories.map((m: any) => m.id))
  })
})
