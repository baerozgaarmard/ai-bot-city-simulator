import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { LOCATIONS } from '../simulation/map'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

// Two conversations can share one entrance: every Socializing agent
// stands on the entrance tile itself, so a second pair forms beside
// the first (seed 42 holds four Conversing agents at Central Park
// 760 minutes in). restore() used to accept a genuine pair only as
// a group of exactly two, so all four loaded as "lone" and were
// demoted to Socializing — both real conversations dissolved at
// load, the split window blocked only the original partners, and
// the pairing retry cross-paired the strangers within minutes,
// manufacturing interactions, memories and relationship boosts no
// conversation earned. Compatible Conversing agents at each
// entrance are now paired up (saved convPairs partners first), so
// both conversations survive the load with their saved timers, and
// a convPairs row naming agents who are not Conversing together no
// longer blocks a pair that never talked.
describe('restore() keeps two conversations sharing one entrance', () => {
  const park = LOCATIONS.find(l => l.id === 'park')!
  const stageSocial = (eng: SimEngine, ag: any) => {
    ag.pos = { ...park.entrance }; ag.state = 'Socializing'; ag.goal = 'Socialize'; ag.activity = 'Socializing'; ag.path = []; ag.dest = { ...park.entrance }
    ag.activityUntil = eng.simMinutes + 40; ag.cooldownUntil = 0
    ag._target = { loc: park, state: 'Socializing', activity: 'Socializing', durationMin: 40 }
  }
  const stageTwoPairs = () => {
    const src = new SimEngine(77)
    const [a, b, c, d] = src.agents
    for (const ag of [a, b, c, d]) stageSocial(src, ag)
    ;(src as any).arrive(a) // pairs a-b
    ;(src as any).arrive(c) // pairs c-d beside them
    expect([a, b, c, d].map(x => x.state)).toEqual(['Conversing', 'Conversing', 'Conversing', 'Conversing'])
    return src
  }

  it('keeps both pairs Conversing on their saved timers, releases them without manufacturing a conversation, and blocks the original partners', () => {
    const src = stageTwoPairs()
    const snap: any = src.snapshot()
    expect(snap.convPairs).toHaveLength(2)
    const e = new SimEngine(7)
    e.restore(snap)
    const [a2, b2, c2, d2] = e.agents
    expect([a2, b2, c2, d2].map(x => x.state)).toEqual(['Conversing', 'Conversing', 'Conversing', 'Conversing'])
    // Park everyone else so the wait for the saved timers measures
    // these two conversations, not a passer-by's.
    for (const o of e.agents.slice(4)) o.paused = true
    drive(e, 3) // still talking: the load resumed both timers, not split them
    expect([a2, b2, c2, d2].map(x => x.state)).toEqual(['Conversing', 'Conversing', 'Conversing', 'Conversing'])
    drive(e, 8) // past the 10-minute timers; the 5-minute break prevents any re-pairing
    expect([a2, b2, c2, d2].map(x => x.state)).toEqual(['Idle', 'Idle', 'Idle', 'Idle'])
    expect(e.interactions).toBe(snap.interactions)
    stageSocial(e, a2); stageSocial(e, b2); (e as any).arrive(a2)
    expect(a2.state).toBe('Socializing') // blocked: the original partners just split
    expect(b2.state).toBe('Socializing')
  })

  it('keeps both pairs Conversing in a save from before convPairs existed', () => {
    const snap: any = stageTwoPairs().snapshot()
    delete snap.convPairs
    const e = new SimEngine(7)
    e.restore(snap)
    const four = e.agents.slice(0, 4)
    expect(four.map(x => x.state)).toEqual(['Conversing', 'Conversing', 'Conversing', 'Conversing'])
    drive(e, 1)
    expect(four.map(x => x.state)).toEqual(['Idle', 'Idle', 'Idle', 'Idle'])
  })

  it('ignores a convPairs row naming agents who are not conversing together', () => {
    const src = new SimEngine(77)
    const [a, b] = src.agents
    stageSocial(src, a); stageSocial(src, b)
    const snap: any = src.snapshot()
    snap.convPairs = [[a.id, b.id]] // forged: neither agent is Conversing
    const e = new SimEngine(7)
    e.restore(snap)
    const [a2, b2] = e.agents
    ;(e as any).arrive(a2)
    expect(a2.state).toBe('Conversing') // not blocked by a conversation that never happened
    expect(b2.state).toBe('Conversing')
  })
})
