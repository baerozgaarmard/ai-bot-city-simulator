import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { LOCATIONS } from '../simulation/map'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

// Conversing agents come in pairs: tryPair always sets both
// participants together at the same entrance, each holding the
// Socializing target the conversation interrupted. restore() never
// checked for the partner, so a hand-edited save holding a lone
// Conversing agent loaded as-is and the release guard treated a
// conversation that never happened as finished — with its
// Socializing window already passed it banked the completion on
// the first tick ("Socialize at Central Park", completed +1), and
// a paused one displayed "Finished conversation" indefinitely.
// A lone Conversing agent is now normalized at load: Socializing
// alone when its outing is still live at the entrance, otherwise
// dropped to a fresh goal like any other phantom activity. A
// genuine pair is kept Conversing for the guard to release, and
// gets the 30-minute no-repeat window even when the save carries
// no convPairs row for it.
describe('restore() repairs lone Conversing agents', () => {
  const park = LOCATIONS.find(l => l.id === 'park')!
  const stageLone = (snap: any, activityUntil: number) => {
    const a = snap.agents[0]
    a.pos = { ...park.entrance }
    a.state = 'Conversing'
    a.goal = 'Socialize'
    a.activity = 'Socializing'
    a.path = []
    a.dest = { ...park.entrance }
    a.activityUntil = activityUntil
    a.cooldownUntil = 0
    a._target = { loc: park, state: 'Socializing', activity: 'Socializing', durationMin: 40 }
    snap.convPairs = []
    return a
  }

  it('drops a lone Conversing agent whose window passed instead of banking the outing', () => {
    const snap: any = new SimEngine(42).snapshot()
    const a = stageLone(snap, snap.simMinutes - 5)
    const actionsBefore = [...a.recentActions]
    const e = new SimEngine(7)
    e.restore(snap)
    const restored = e.agents[0]
    expect(restored.state).toBe('Idle')
    expect((restored as any)._target).toBeUndefined()
    expect(restored.activityUntil).toBe(0)
    drive(e, 3)
    expect(e.completed).toBe(snap.completed)
    expect(restored.recentActions).toEqual(actionsBefore)
  })

  it('keeps a live lone outing as Socializing, so it can pair with a partner at the entrance', () => {
    const snap: any = new SimEngine(42).snapshot()
    stageLone(snap, snap.simMinutes + 30)
    const partner = snap.agents[1]
    partner.pos = { ...park.entrance }
    partner.state = 'Socializing'
    partner.goal = 'Socialize'
    partner.activity = 'Socializing'
    partner.path = []
    partner.dest = { ...park.entrance }
    partner.activityUntil = snap.simMinutes + 30
    partner.cooldownUntil = 0
    partner._target = { loc: park, state: 'Socializing', activity: 'Socializing', durationMin: 40 }
    const e = new SimEngine(7)
    e.restore(snap)
    expect(e.agents[0].state).toBe('Socializing')
    expect((e.agents[0] as any)._target).toBeDefined()
    drive(e, 2)
    expect(e.agents[0].state).toBe('Conversing')
    expect(e.agents[1].state).toBe('Conversing')
  })

  it('does not show a paused lone Conversing agent as having finished a conversation', () => {
    const snap: any = new SimEngine(42).snapshot()
    const a = stageLone(snap, snap.simMinutes + 30)
    a.paused = true
    const e = new SimEngine(7)
    e.restore(snap)
    drive(e, 3)
    expect(e.agents[0].state).toBe('Socializing')
    expect(e.agents[0].activity).toBe('Socializing')
  })

  it('still releases a genuine pair and blocks re-forming, even without a convPairs row', () => {
    const src = new SimEngine(77)
    const [a, b] = src.agents
    const stage = (eng: SimEngine, ag: any) => {
      ag.pos = { ...park.entrance }; ag.state = 'Socializing'; ag.goal = 'Socialize'; ag.path = []; ag.dest = null
      ag.activityUntil = eng.simMinutes + 40; ag.cooldownUntil = 0
      ag._target = { loc: park, state: 'Socializing', activity: 'Socializing', durationMin: 40 }
    }
    stage(src, a); stage(src, b); (src as any).arrive(a)
    expect(a.state).toBe('Conversing'); expect(b.state).toBe('Conversing')
    const snap: any = src.snapshot()
    delete snap.convPairs // a save from before the field existed
    const e = new SimEngine(7)
    e.restore(snap)
    const [a2, b2] = e.agents
    expect(a2.state).toBe('Conversing'); expect(b2.state).toBe('Conversing')
    drive(e, 1) // the guard releases the cut-short pair
    expect(a2.state).toBe('Idle'); expect(b2.state).toBe('Idle')
    stage(e, a2); stage(e, b2); (e as any).arrive(a2)
    expect(a2.state).toBe('Socializing') // blocked: the load split them
    expect(b2.state).toBe('Socializing')
  })
})
