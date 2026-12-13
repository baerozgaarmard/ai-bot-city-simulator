import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { LOCATIONS } from '../simulation/map'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

// log() is called once per happening, and an agent arrives, completes
// a goal or starts one conversation at most once per tick: arrive()
// sets an activity window of at least 15 minutes, complete() sets a
// cooldown, and a conversation runs 10 minutes before either
// participant can talk again (a 20k-minute probe on five seeds held
// max 1 per category per agent per tick, SOCIAL counting both
// participants). restore()'s content dedupe keyed events by
// category, agent, location, tick and message, so it only collapsed
// copies sharing a location and message: a hand-edited save issuing
// one agent all 9 goal/location pairs as GOAL and MOVEMENT rows at
// each of 60 ticks loaded 249 GOAL and 250 MOVEMENT rows for her,
// crowding every genuine GOAL row out of the 500-row retention cut
// and inflating Completed to 249 against a saved 0; 23 SOCIAL rows
// naming her against every other agent at one tick, each with its
// memory quartet, loaded whole — 23 interactions, 92 memories and
// 23 relationships from a single minute. GOAL and MOVEMENT rows now
// dedupe by category, agent and tick, and a SOCIAL row survives only
// if neither participant already holds a conversation that tick. A
// real save is never touched: its rows already obey both rules, and
// disjoint pairs talking in the same minute all keep their rows.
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

describe('restore() keeps at most one event per agent per tick', () => {
  it('GOAL/MOVEMENT rows re-issued across locations collapse to one per tick', () => {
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
    const perTick = new Map<string, number>()
    for (const ev of e.events) {
      if (ev.category === 'SOCIAL' || ev.category === 'SYSTEM') continue
      const k = `${ev.category}|${ev.agentId}|${ev.tick}`
      perTick.set(k, (perTick.get(k) ?? 0) + 1)
    }
    expect(Math.max(...perTick.values())).toBe(1)
    // At most one forged row per tick survives, so genuine history
    // is no longer crowded out of retention wholesale. The forged
    // GOAL rows share their ticks with the forged MOVEMENT rows,
    // and one agent never holds both categories in a tick (see
    // restore-same-tick-categories), so the GOAL rows all go.
    expect(e.events.filter(ev => ev.id.startsWith('forge-goal'))).toHaveLength(0)
    expect(e.events.filter(ev => ev.id.startsWith('forge-move'))).toHaveLength(60)
    expect(e.events.filter(ev => ev.category === 'GOAL' && !ev.id.startsWith('forge')).length).toBeGreaterThan(0)
    expect(e.completed).toBe(e.events.filter(ev => ev.category === 'GOAL').length)
    // No resurrection through a re-save.
    const e2 = new SimEngine(9)
    e2.restore(e.snapshot())
    expect(e2.events.filter(ev => ev.id.startsWith('forge-goal'))).toHaveLength(0)
    expect(e2.completed).toBe(e.completed)
  })

  it('one agent cannot hold 23 conversations in a single tick', () => {
    const snap = cleanSocialSnap()
    const alice = snap.agents[0]
    snap.agents.slice(1).forEach((other: any, i: number) => forgeConversation(snap, alice, other, snap.tick - 10, `forge-social-${i}`))
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    expect(e.events.filter(ev => ev.category === 'SOCIAL')).toHaveLength(1)
    expect(e.interactions).toBe(1)
    expect(e.memories).toHaveLength(4)
    const loaded = e.agents.find(a => a.id === alice.id)!
    expect(Object.keys(loaded.relationships)).toHaveLength(1)
    // No resurrection through a re-save.
    const e2 = new SimEngine(9)
    e2.restore(e.snapshot())
    expect(e2.events.filter(ev => ev.category === 'SOCIAL')).toHaveLength(1)
    expect(e2.interactions).toBe(1)
  })

  it('the partner side counts too, but disjoint pairs in one tick all keep their rows', () => {
    const snap = cleanSocialSnap()
    const [alice, bob, charlie, diana, ethan] = snap.agents
    const tick = snap.tick - 10
    // Alice is the named partner in both rows; initiators differ.
    forgeConversation(snap, bob, alice, tick, 'forge-a')
    forgeConversation(snap, charlie, alice, tick, 'forge-b')
    // A disjoint pair in the same minute is genuine-shaped.
    forgeConversation(snap, diana, ethan, tick, 'forge-c')
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    const social = e.events.filter(ev => ev.category === 'SOCIAL')
    expect(social).toHaveLength(2)
    expect(social.some(ev => ev.id === 'forge-c')).toBe(true)
    expect(e.interactions).toBe(2)
    expect(e.memories).toHaveLength(8)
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
