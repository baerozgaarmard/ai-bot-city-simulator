import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { LOCATIONS } from '../simulation/map'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

// One agent's completions are spaced, not just unique per tick:
// complete() sets a 2-minute cooldown and the shortest activity
// (Commute) runs 15 minutes, so GOAL rows for one agent sit at
// least 17 ticks apart — 16 when a Reset clears the cooldown and
// the agent re-picks Commute at the bus stop on the next decision
// tick. restore()'s dedupes only collapsed GOAL rows sharing a
// tick (or a tick with another category), so a hand-edited save
// issuing one agent a GOAL row at each of 60 consecutive ticks
// loaded 59 of them — 59 completions in an hour no agent can
// work, inflating Completed against a saved 0 and persisting
// across every later save. restore() now keeps the earliest row
// of each 16-tick run per agent; a real save, whose GOAL rows
// already sit further apart, is never touched.
const cleanSnap = () => {
  const src = new SimEngine(42)
  drive(src, 3000)
  const snap: any = src.snapshot()
  const alice = snap.agents[0]
  // Strip Alice's own history so forged rows are the only ones
  // spacing can drop; everyone else's genuine rows stay.
  snap.events = snap.events.filter((ev: any) => ev.agentId !== alice.id)
  snap.completed = 0
  return { snap, alice }
}

const forgeGoal = (snap: any, agent: any, tick: number) =>
  snap.events.unshift({ id: `forge-goal-${agent.id}-${tick}`, tick, time: '08:00', category: 'GOAL', agentId: agent.id, agentName: agent.name, locationId: agent.workplace, message: `${agent.name} completed work.` })

// A completion follows its arrival (see restore-event-sequence),
// so a spacing fixture that wants its GOAL rows judged on spacing
// alone forges the matching arrival the tick before each one.
const forgeArrival = (snap: any, agent: any, tick: number) => {
  const locName = LOCATIONS.find(l => l.id === agent.workplace)!.name
  snap.events.unshift({ id: `forge-move-${agent.id}-${tick}`, tick, time: '08:00', category: 'MOVEMENT', agentId: agent.id, agentName: agent.name, locationId: agent.workplace, message: `${agent.name} arrived at ${locName} to work.` })
}

describe('restore() keeps one agent\'s GOAL rows at live spacing', () => {
  it('a GOAL row every tick for 60 ticks collapses to the first', () => {
    const { snap, alice } = cleanSnap()
    for (let tick = snap.tick - 60; tick < snap.tick; tick++) forgeGoal(snap, alice, tick)
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    const kept = e.events.filter(ev => ev.id.startsWith('forge-goal')).map(ev => ev.tick).sort((x, y) => x - y)
    // Spacing alone kept every 16th row; with no arrivals between
    // them the sequence rule (restore-event-sequence) keeps only
    // the first, whose arrival may legitimately be pruned.
    expect(kept).toEqual([snap.tick - 60])
    // Completed counts only the GOAL rows that survive.
    expect(e.completed).toBe(e.events.filter(ev => ev.category === 'GOAL').length)
    // No resurrection through a re-save.
    const e2 = new SimEngine(9)
    e2.restore(e.snapshot())
    expect(e2.events.filter(ev => ev.id.startsWith('forge-goal'))).toHaveLength(1)
    expect(e2.completed).toBe(e.completed)
  })

  it('rows 16 ticks apart keep, rows closer than that go, per agent', () => {
    const { snap, alice } = cleanSnap()
    const bob = snap.agents[1]
    snap.events = snap.events.filter((ev: any) => ev.agentId !== bob.id)
    const t = snap.tick - 100
    for (const tick of [t, t + 15, t + 16, t + 32]) { forgeArrival(snap, alice, tick - 1); forgeGoal(snap, alice, tick) }
    // Bob's rows at the same ticks are his own spacing, not Alice's.
    for (const tick of [t, t + 16]) { forgeArrival(snap, bob, tick - 1); forgeGoal(snap, bob, tick) }
    const e = new SimEngine(7)
    e.restore(JSON.parse(JSON.stringify(snap)))
    expect(e.events.filter(ev => ev.agentId === alice.id && ev.category === 'GOAL').map(ev => ev.tick).sort((x, y) => x - y))
      .toEqual([t, t + 16, t + 32])
    expect(e.events.filter(ev => ev.agentId === bob.id && ev.category === 'GOAL')).toHaveLength(2)
  })

  it('a genuine save round-trips untouched, resets included', () => {
    const src = new SimEngine(777)
    drive(src, 3000)
    src.addAgent({ name: 'Zed', role: 'Chef', personality: { sociability: 60, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'bus', energy: 80, mood: 70 })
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
    expect(e.completed).toBe(snap.completed)
    expect(e.interactions).toBe(snap.interactions)
  })
})
