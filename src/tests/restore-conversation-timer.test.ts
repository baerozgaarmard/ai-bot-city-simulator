import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { LOCATIONS } from '../simulation/map'
import { WorldSchema } from '../persistence/db'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

// snapshot() recorded a mid-conversation pair's ids but not the minute
// their conversation ends, so restore() could only treat the load as
// the moment they split: a conversation saved two minutes in ended on
// the first tick after the load instead of running its remaining
// eight, and the pair resumed Socializing separately while the
// original world was still talking. It was the one live timer a
// save/load truncated — activity windows, cooldowns, goal clocks,
// no-repeat windows and the RNG sequence all survive exactly. The
// expiry now travels with the pair; saves from before it was recorded
// (two-element rows) split at the load as they always did, and a
// forged expiry outside the conversation's own 10-minute span is
// dropped to that same split instead of stranding the pair.
describe('restore() resumes a saved conversation timer', () => {
  const park = LOCATIONS.find(l => l.id === 'park')!
  const stagePair = (e: SimEngine) => {
    const [a, b] = e.agents
    for (const ag of [a, b]) {
      ag.pos = { ...park.entrance }; ag.state = 'Socializing'; ag.goal = 'Socialize'; ag.activity = 'Socializing'
      ag.path = []; ag.dest = { ...park.entrance }; ag.activityUntil = e.simMinutes + 40; ag.cooldownUntil = 0
      ;(ag as any)._target = { loc: park, state: 'Socializing', activity: 'Socializing', durationMin: 40 }
    }
    ;(e as any).arrive(a)
    expect(a.state).toBe('Conversing'); expect(b.state).toBe('Conversing')
    return [a, b]
  }
  const savedMidChat = () => {
    const src = new SimEngine(77)
    stagePair(src)
    drive(src, 2) // two minutes into the 10-minute conversation
    // Through WorldSchema, the way saveWorld/loadWorld carry it: zod
    // strips unknown keys, so the expiry must be declared there too.
    return WorldSchema.parse(JSON.parse(JSON.stringify(src.snapshot())))
  }

  it('a conversation saved two minutes in runs its remaining eight after the load', () => {
    const snap: any = savedMidChat()
    expect(snap.convPairs).toEqual([[snap.agents[0].id, snap.agents[1].id, snap.simMinutes + 8]])
    const e = new SimEngine(99)
    e.restore(JSON.parse(JSON.stringify(snap)))
    const [a, b] = e.agents
    drive(e, 7)
    expect(a.state).toBe('Conversing'); expect(b.state).toBe('Conversing')
    drive(e, 1) // the saved expiry: the natural release, with its break
    expect(a.state).toBe('Idle'); expect(b.state).toBe('Idle')
    expect(a.activity).toBe('Finished conversation')
    expect(e.interactions).toBe(snap.interactions) // resumed, not re-formed
    // The release sets the no-repeat window, as a live split does.
    for (const ag of [a, b]) {
      ag.state = 'Socializing'; ag.activityUntil = e.simMinutes + 40; ag.cooldownUntil = 0
      ;(ag as any)._target = { loc: park, state: 'Socializing', activity: 'Socializing', durationMin: 40 }
    }
    ;(e as any).arrive(a)
    expect(a.state).toBe('Socializing'); expect(b.state).toBe('Socializing')
  })

  it('a save from before the expiry was recorded still splits at the load', () => {
    const snap: any = savedMidChat()
    snap.convPairs = snap.convPairs.map(([a, b]: string[]) => [a, b])
    const e = new SimEngine(99)
    e.restore(JSON.parse(JSON.stringify(snap)))
    drive(e, 1)
    expect(e.agents[0].state).toBe('Idle'); expect(e.agents[1].state).toBe('Idle')
  })

  it('a forged expiry outside the 10-minute span splits instead of stranding the pair', () => {
    for (const offset of [-5, 0, 0.5, 100]) {
      const snap: any = savedMidChat()
      snap.convPairs[0][2] = snap.simMinutes + offset
      const e = new SimEngine(99)
      e.restore(JSON.parse(JSON.stringify(snap)))
      drive(e, 1)
      expect(e.agents[0].state).toBe('Idle'); expect(e.agents[1].state).toBe('Idle')
    }
  })
})
