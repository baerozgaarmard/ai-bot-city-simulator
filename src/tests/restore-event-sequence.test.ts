import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { LOCATIONS } from '../simulation/map'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

// Surviving history has a sequence, not just well-formed rows.
// Retention keeps a newest-first suffix plus the SOCIAL rows live
// memories reference, and Clear drops every unreferenced row, so
// between two surviving unreferenced rows for one agent nothing
// unreferenced can have been pruned or cleared away: a GOAL row's
// next-older surviving row is the MOVEMENT arrival for that goal
// at that location (or a SOCIAL row — a conversation release
// completes Socialize, and a referenced SOCIAL row can outlive a
// Clear that dropped the rows between it and a later GOAL), a
// SOCIAL row's next-older row for either participant is their
// Socialize arrival at that location or an earlier conversation
// they resumed from, and a SYSTEM join has no older row at all.
// Eating, Resting and Sleeping are never exhaustion-interrupted,
// so those GOAL rows also sit at least their full activity
// (30/60/120) after the arrival. restore() checked each row and
// each tick in isolation, so a hand-edited save loaded a GOAL
// every 16 ticks with no arrivals at all, a meal completed five
// minutes after arriving to eat it, and a conversation for an
// agent whose previous row was a completed shift — forged
// history inflating Completed/Interactions and persisting across
// every later save. A real save is never touched (five seeds at
// 30k minutes with resets, pauses, adds and clears held the
// sequence live, in snapshots and after restore).
const cleanSnap = () => {
  const src = new SimEngine(42)
  drive(src, 3000)
  const snap: any = src.snapshot()
  const alice = snap.agents[0]
  snap.events = snap.events.filter((ev: any) => ev.agentId !== alice.id)
  snap.completed = 0
  return { snap, alice }
}

const forge = (snap: any, id: string, tick: number, category: string, agent: any, locationId: string, message: string) =>
  snap.events.unshift({ id, tick, time: '08:00', category, agentId: agent.id, agentName: agent.name, locationId, message })

const forgeConversation = (snap: any, a: any, b: any, tick: number, id: string) => {
  forge(snap, id, tick, 'SOCIAL', a, 'park', `${a.name} and ${b.name} talked at Central Park about their day.`)
  a.relationships[b.id] = 58; b.relationships[a.id] = 58
  const summary = `${a.name} and ${b.name} talked at Central Park about their day.`
  snap.memories.unshift(
    { id: `${id}-m1`, ownerId: a.id, type: 'episodic', tick, agentIds: [b.id], locationId: 'park', summary, importance: 7, valence: 1, sourceEventId: id, tags: ['social', 'park'] },
    { id: `${id}-m2`, ownerId: b.id, type: 'episodic', tick, agentIds: [a.id], locationId: 'park', summary, importance: 7, valence: 1, sourceEventId: id, tags: ['social', 'park'] },
    { id: `${id}-m3`, ownerId: a.id, type: 'relationship', tick, agentIds: [b.id], locationId: 'park', summary: `Relationship with ${b.name} improved after talking at Central Park.`, importance: 5, valence: 1, sourceEventId: id, tags: ['relationship'] },
    { id: `${id}-m4`, ownerId: b.id, type: 'relationship', tick, agentIds: [a.id], locationId: 'park', summary: `Relationship with ${a.name} improved after talking at Central Park.`, importance: 5, valence: 1, sourceEventId: id, tags: ['relationship'] },
  )
}

describe('restore() keeps only live event sequences per agent', () => {
  it('GOAL rows with no arrivals between them collapse to the first', () => {
    const { snap, alice } = cleanSnap()
    const t = snap.tick - 200
    for (let i = 0; i < 10; i++)
      forge(snap, `forge-goal-${i}`, t + i * 16, 'GOAL', alice, alice.workplace, `${alice.name} completed work.`)
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    // The first row's arrival may legitimately be pruned; every
    // later completion needs an arrival after the previous one.
    expect(e.events.filter(ev => ev.id.startsWith('forge-goal')).map(ev => ev.tick)).toEqual([t])
    expect(e.completed).toBe(e.events.filter(ev => ev.category === 'GOAL').length)
    const e2 = new SimEngine(9)
    e2.restore(e.snapshot())
    expect(e2.events.filter(ev => ev.id.startsWith('forge-goal'))).toHaveLength(1)
    expect(e2.completed).toBe(e.completed)
  })

  it('a completion must follow its own arrival, restorative goals in full', () => {
    const { snap, alice } = cleanSnap()
    const t = snap.tick - 300
    const cafe = LOCATIONS.find(l => l.id === 'cafe')!
    forge(snap, 'forge-arrive-eat', t, 'MOVEMENT', alice, 'cafe', `${alice.name} arrived at ${cafe.name} to eat.`)
    forge(snap, 'forge-goal-early', t + 5, 'GOAL', alice, 'cafe', `${alice.name} completed eat.`)
    forge(snap, 'forge-goal-meal', t + 30, 'GOAL', alice, 'cafe', `${alice.name} completed eat.`)
    forge(snap, 'forge-goal-again', t + 60, 'GOAL', alice, 'cafe', `${alice.name} completed eat.`)
    forge(snap, 'forge-arrive-social', t + 100, 'MOVEMENT', alice, 'park', `${alice.name} arrived at Central Park to socialize.`)
    forge(snap, 'forge-goal-work', t + 130, 'GOAL', alice, alice.workplace, `${alice.name} completed work.`)
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    const kept = e.events.filter(ev => ev.id.startsWith('forge-')).map(ev => ev.id)
    expect(kept).toContain('forge-arrive-eat')
    expect(kept).not.toContain('forge-goal-early')
    expect(kept).toContain('forge-goal-meal')
    expect(kept).not.toContain('forge-goal-again')
    expect(kept).toContain('forge-arrive-social')
    expect(kept).not.toContain('forge-goal-work')
  })

  it('a conversation needs a Socialize arrival (or earlier talk) for both sides', () => {
    const src = new SimEngine(42)
    drive(src, 500)
    const snap: any = src.snapshot()
    const [alice, bob] = snap.agents
    snap.events = snap.events.filter((ev: any) => ev.agentId !== alice.id && ev.agentId !== bob.id)
    snap.memories = []
    for (const a of snap.agents) a.relationships = {}
    snap.interactions = 0; snap.completed = 0
    const t = snap.tick - 100
    forge(snap, 'forge-goal', t, 'GOAL', alice, alice.workplace, `${alice.name} completed work.`)
    forgeConversation(snap, alice, bob, t + 10, 'forge-social-bad')
    forge(snap, 'forge-arrive-a', t + 20, 'MOVEMENT', alice, 'park', `${alice.name} arrived at Central Park to socialize.`)
    forge(snap, 'forge-arrive-b', t + 21, 'MOVEMENT', bob, 'park', `${bob.name} arrived at Central Park to socialize.`)
    forgeConversation(snap, alice, bob, t + 22, 'forge-social-good')
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    expect(e.events.some(ev => ev.id === 'forge-social-bad')).toBe(false)
    expect(e.events.some(ev => ev.id === 'forge-social-good')).toBe(true)
    expect(e.interactions).toBe(1)
    expect(e.memories).toHaveLength(4)
    expect(e.memories.every(m => m.sourceEventId === 'forge-social-good')).toBe(true)
  })

  it('a join after the agent already has history goes', () => {
    const { snap, alice } = cleanSnap()
    const t = snap.tick - 100
    forge(snap, 'forge-arrive', t, 'MOVEMENT', alice, 'park', `${alice.name} arrived at Central Park to socialize.`)
    forge(snap, 'forge-join', t + 10, 'SYSTEM', alice, 'cafe', `${alice.name} joined Smallville as ${alice.role}.`)
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    expect(e.events.some(ev => ev.id === 'forge-arrive')).toBe(true)
    expect(e.events.some(ev => ev.id === 'forge-join')).toBe(false)
  })

  it('a genuine save round-trips untouched, clears and resets included', () => {
    const src = new SimEngine(777)
    drive(src, 3000)
    src.addAgent({ name: 'Zed', role: 'Chef', personality: { sociability: 60, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'park', energy: 80, mood: 70 })
    drive(src, 500)
    src.clearEvents()
    drive(src, 500)
    src.resetAgent(src.agents[0].id)
    src.agents[1].paused = true
    drive(src, 500)
    src.agents[1].paused = false
    drive(src, 500)
    const snap: any = src.snapshot()
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    expect(e.events.map(ev => ev.id)).toEqual(snap.events.map((ev: any) => ev.id))
    expect(e.memories.map(m => m.id)).toEqual(snap.memories.map((m: any) => m.id))
    expect(e.completed).toBe(snap.completed)
    expect(e.interactions).toBe(snap.interactions)
  })
})
