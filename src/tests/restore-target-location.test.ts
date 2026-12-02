import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { LOCATIONS } from '../simulation/map'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}
const loc = (id: string) => LOCATIONS.find(l => l.id === id)!
const savedLoc = (id: string) => JSON.parse(JSON.stringify(loc(id)))

// restore() checked that a saved activity target's goal and state
// agree with the agent carrying it, but never that the target's
// location suits the activity. Live operation only ever builds a
// target where pickGoal puts that activity (Work at the agent's
// workplace, Eat at the restaurant/cafe, Rest/Sleep at home,
// Socialize at the park/cafe, Shop at the shop, Commute at the bus
// stop), so a hand-edited save could restore an office worker
// "Working" at Central Park and complete() banked the shift there —
// "Work at Central Park" in recentActions, confidence and all — and
// an Eating target at the office banked a meal's hunger reward at a
// desk. The target's location must agree like its goal and state do.
describe('restore() drops an activity target at a location the activity never happens', () => {
  it('a Working target at the park on an office worker does not bank a shift there', () => {
    const src = new SimEngine(42)
    drive(src, 100)
    const snap: any = src.snapshot()
    const a = snap.agents[0]
    a.workplace = 'office'
    a.state = 'Working'; a.goal = 'Work'; a.intention = 'Work'
    a.activity = 'Working at Central Park'; a.thought = 'Working at Central Park at Central Park.'
    a.pos = { ...loc('park').entrance }; a.dest = { ...loc('park').entrance }; a.path = []
    a.activityUntil = snap.simMinutes + 30; a.cooldownUntil = 0; a.energy = 80
    a._target = { loc: savedLoc('park'), state: 'Working', activity: 'Working at Central Park', durationMin: 90 }
    const e = new SimEngine(7)
    e.restore(snap)
    const restored = e.agents[0]
    expect((restored as any)._target).toBeUndefined()
    expect(restored.state).toBe('Idle')
    drive(e, 40)
    expect(restored.recentActions).not.toContain('Work at Central Park')
  })

  it('an Eating target at the office does not bank a meal there', () => {
    const src = new SimEngine(42)
    drive(src, 100)
    const snap: any = src.snapshot()
    const a = snap.agents[1]
    a.state = 'Eating'; a.goal = 'Eat'; a.intention = 'Eat'
    a.activity = 'Eating'; a.thought = 'Eating at Office Building.'
    a.pos = { ...loc('office').entrance }; a.dest = { ...loc('office').entrance }; a.path = []
    a.activityUntil = snap.simMinutes + 20; a.cooldownUntil = 0; a.hunger = 90; a.energy = 80
    a._target = { loc: savedLoc('office'), state: 'Eating', activity: 'Eating', durationMin: 30 }
    const e = new SimEngine(7)
    e.restore(snap)
    const restored = e.agents[1]
    expect((restored as any)._target).toBeUndefined()
    expect(restored.state).toBe('Idle')
    // No phantom meal: hunger is still where the save left it (it only
    // rises until the agent walks to a real meal).
    expect(restored.hunger).toBe(90)
    drive(e, 30)
    expect(restored.recentActions).not.toContain('Eat at Office Building')
  })

  it('a Walking agent heading to a mismatched target arrives with nothing to bank', () => {
    const src = new SimEngine(42)
    drive(src, 100)
    const snap: any = src.snapshot()
    const a = snap.agents[0]
    a.workplace = 'office'
    a.state = 'Walking'; a.goal = 'Work'; a.intention = 'Work'
    a.activity = 'Walking to Central Park'; a.thought = 'Heading to Central Park to work.'
    a.pos = { x: 10, y: 7 }; a.dest = { ...loc('park').entrance }; a.path = [{ x: 10, y: 8 }]
    a.activityUntil = 0; a.cooldownUntil = 0; a.energy = 80
    a._target = { loc: savedLoc('park'), state: 'Working', activity: 'Working at Central Park', durationMin: 90 }
    const e = new SimEngine(7)
    e.restore(snap)
    const restored = e.agents[0]
    expect((restored as any)._target).toBeUndefined()
    drive(e, 40)
    expect(restored.recentActions).not.toContain('Work at Central Park')
    // It may legitimately be Working by now — but only at its office,
    // under a fresh target, never under the dropped park one.
    const t: any = (restored as any)._target
    if (restored.state === 'Working') expect(t?.loc.id).toBe('office')
  })

  it('targets at locations the activity belongs survive, including a park worker at the park', () => {
    const src = new SimEngine(42)
    drive(src, 100)
    const snap: any = src.snapshot()
    // Charlie's workplace is the park, so Working there is his real shift.
    const charlie = snap.agents.find((x: any) => x.name === 'Charlie')
    charlie.state = 'Working'; charlie.goal = 'Work'; charlie.intention = 'Work'
    charlie.activity = 'Working at Central Park'; charlie.thought = 'Working at Central Park at Central Park.'
    charlie.pos = { ...loc('park').entrance }; charlie.dest = { ...loc('park').entrance }; charlie.path = []
    charlie.activityUntil = snap.simMinutes + 30; charlie.cooldownUntil = 0; charlie.energy = 80
    charlie._target = { loc: savedLoc('park'), state: 'Working', activity: 'Working at Central Park', durationMin: 90 }
    // A cafe meal is a real Eat target.
    const eater = snap.agents[1]
    eater.state = 'Eating'; eater.goal = 'Eat'; eater.intention = 'Eat'
    eater.activity = 'Eating'; eater.thought = 'Eating at Neural Cafe.'
    eater.pos = { ...loc('cafe').entrance }; eater.dest = { ...loc('cafe').entrance }; eater.path = []
    eater.activityUntil = snap.simMinutes + 20; eater.cooldownUntil = 0; eater.hunger = 90; eater.energy = 80
    eater._target = { loc: savedLoc('cafe'), state: 'Eating', activity: 'Eating', durationMin: 30 }
    const e = new SimEngine(7)
    e.restore(snap)
    const restoredCharlie = e.agents.find(x => x.name === 'Charlie')!
    const restoredEater = e.agents[1]
    expect((restoredCharlie as any)._target?.loc.id).toBe('park')
    expect(restoredCharlie.state).toBe('Working')
    expect((restoredEater as any)._target?.loc.id).toBe('cafe')
    expect(restoredEater.state).toBe('Eating')
    drive(e, 40)
    expect(restoredCharlie.recentActions).toContain('Work at Central Park')
    expect(restoredEater.recentActions).toContain('Eat at Neural Cafe')
  })

  it('a well-formed save keeps every target intact', () => {
    const src = new SimEngine(42)
    drive(src, 3000)
    const snap: any = src.snapshot()
    const targets = snap.agents.map((x: any) => x._target ? `${x._target.state}@${x._target.loc.id}` : null)
    const e = new SimEngine(7)
    e.restore(snap)
    expect(e.agents.map(x => (x as any)._target ? `${(x as any)._target.state}@${(x as any)._target.loc.id}` : null)).toEqual(targets)
  })
})
