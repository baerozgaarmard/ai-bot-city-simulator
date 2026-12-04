import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { LOCATIONS } from '../simulation/map'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

const clockOf = (snap: any, field: string, id: string) => snap[field].find((r: any) => r[0] === id)?.[1]

// Live operation only ever writes whole-minute clock timestamps on
// the simMinutes timeline (480 up to the current minute), keyed by
// live agents, and no-repeat windows between two different live
// agents. restore() bounded the clocks only from above and
// destructured each saved row unchecked, so a hand-edited save
// broke that in three ways at once: a lastSocial of -100000 loaded
// and handed the agent the maximum +45 loneliness bonus on the
// first decision tick (the bonus is simMinutes - at, capped) —
// the load-time rush the clock comments claim to prevent; ghost
// ids and self-pairs were kept and re-saved forever; and a null
// row threw a TypeError after the agents and counters had already
// been replaced, leaving a half-loaded world behind the "was not
// loaded" alert. Drop rows live operation cannot produce, the way
// the history repair drops malformed memory rows; a real save is
// never touched.
describe('restore() validates saved goal-clock rows', () => {
  it('drops negative, fractional and infinite clock timestamps so no bonus is maxed at load', () => {
    const src = new SimEngine(42)
    const snap: any = src.snapshot()
    const id = snap.agents[0].id
    snap.lastSocial = [[id, -100000]]
    snap.lastShop = [[id, snap.simMinutes - 0.5]]
    snap.lastCommute = [[id, -Infinity]]
    const e = new SimEngine(7)
    e.restore(snap)
    const out: any = e.snapshot()
    expect(clockOf(out, 'lastSocial', id)).toBe(snap.simMinutes)
    expect(clockOf(out, 'lastShop', id)).toBe(snap.simMinutes)
    expect(clockOf(out, 'lastCommute', id)).toBe(snap.simMinutes)
  })

  it('drops clock entries for agents who do not exist and keeps real ones', () => {
    const src = new SimEngine(42)
    const snap: any = src.snapshot()
    const id = snap.agents[0].id
    snap.lastSocial = [[id, snap.simMinutes - 120], ['ghost-999', snap.simMinutes - 120]]
    const e = new SimEngine(7)
    e.restore(snap)
    const out: any = e.snapshot()
    expect(clockOf(out, 'lastSocial', id)).toBe(snap.simMinutes - 120)
    expect(clockOf(out, 'lastSocial', 'ghost-999')).toBeUndefined()
    expect(out.lastSocial).toHaveLength(snap.agents.length)
  })

  it('loads a save with malformed clock rows instead of throwing half-way through the load', () => {
    const src = new SimEngine(42)
    const snap: any = src.snapshot()
    snap.lastSocial = [null, 5, 'x']
    snap.lastTalk = [null, [snap.agents[0].id, [null, 5]]]
    snap.convPairs = [null, 5]
    const e = new SimEngine(7)
    drive(e, 300)
    const tickBefore = e.tick
    expect(() => e.restore(snap)).not.toThrow()
    expect(e.tick).toBe(snap.tick)
    expect(e.tick).not.toBe(tickBefore)
    drive(e, 120)
    expect(e.simMinutes).toBe(snap.simMinutes + 120)
  })

  it('drops ghost and self no-repeat windows, keeps a real pair and the convPairs window', () => {
    const src = new SimEngine(42)
    const snap: any = src.snapshot()
    const a0 = snap.agents[0].id
    const a1 = snap.agents[1].id
    const a2 = snap.agents[2].id
    const until = snap.simMinutes + 10
    snap.lastTalk = [
      ['ghost-999', [[a0, until]]],
      [a0, [[a0, until], ['ghost-999', until], [a1, until]]],
    ]
    snap.convPairs = [[a0, a0], ['ghost-999', a1], [a1, a2]]
    // The [a1, a2] row is the real pair: snapshot() only writes a
    // convPairs row for agents mid-conversation together, so stage
    // them Conversing at one entrance the way a real save holds them.
    const park = LOCATIONS.find(l => l.id === 'park')!
    for (const ag of [snap.agents[1], snap.agents[2]]) {
      ag.pos = { ...park.entrance }; ag.state = 'Conversing'; ag.goal = 'Socialize'; ag.activity = 'Socializing'; ag.path = []; ag.dest = { ...park.entrance }
      ag.activityUntil = snap.simMinutes + 30; ag.cooldownUntil = 0
      ag._target = { loc: park, state: 'Socializing', activity: 'Socializing', durationMin: 40 }
    }
    const e = new SimEngine(7)
    e.restore(snap)
    const out: any = e.snapshot()
    const talk = new Map<string, Map<string, number>>(out.lastTalk.map(([id, entries]: any) => [id, new Map<string, number>(entries)]))
    expect(talk.has('ghost-999')).toBe(false)
    expect(talk.get(a0)?.get(a0)).toBeUndefined()
    expect(talk.get(a0)?.get('ghost-999')).toBeUndefined()
    expect(talk.get(a0)?.get(a1)).toBe(until)
    expect(talk.get(a1)?.get(a2)).toBe(snap.simMinutes + 30)
    expect(talk.get(a2)?.get(a1)).toBe(snap.simMinutes + 30)
  })

  it('leaves a real save untouched: clocks and windows round-trip exactly', () => {
    const e = new SimEngine(42)
    drive(e, 3000)
    const s: any = e.snapshot()
    // The round-trip only proves something if the clocks hold real
    // history, not just the spawn defaults.
    expect(s.lastSocial.some(([, at]: any) => at < s.simMinutes)).toBe(true)
    const sorted = (rows: any[]) => [...rows].sort((x, y) => String(x[0]).localeCompare(String(y[0])))
    const before = {
      lastSocial: sorted(s.lastSocial),
      lastShop: sorted(s.lastShop),
      lastCommute: sorted(s.lastCommute),
      lastTalk: sorted(s.lastTalk.map(([id, entries]: any) => [id, sorted(entries)])),
    }
    e.restore(s)
    const out: any = e.snapshot()
    expect(sorted(out.lastSocial)).toEqual(before.lastSocial)
    expect(sorted(out.lastShop)).toEqual(before.lastShop)
    expect(sorted(out.lastCommute)).toEqual(before.lastCommute)
    // Snapshot keeps expired windows too; restore drops those by
    // design, so compare only the live ones.
    const live = before.lastTalk
      .map(([id, entries]: any) => [id, entries.filter(([, until]: any) => until > s.simMinutes)])
      .filter(([, entries]: any) => entries.length)
    expect(sorted(out.lastTalk.map(([id, entries]: any) => [id, sorted(entries)]))).toEqual(live)
  })
})
