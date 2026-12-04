import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { LOCATIONS } from '../simulation/map'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

// restore() checked that an agent's id, name and role are strings, but
// not that they are usable identities. Live ids are generated
// (`agent-<i>-<name>` for seeds, nid() for added agents), so they are
// never blank and never collide with Object.prototype member names —
// but relationships are a plain object keyed by agent id, and tryPair
// reads `relationships[other.id] ?? 50` before adding 8. A hand-edited
// id of 'constructor' or 'toString' reads back as the inherited
// function, so the first conversation stored NaN as the score
// (function + 8 is a string, Math.min(100, NaN) is NaN) and it stayed
// NaN forever; '__proto__' was worse — the assignment is swallowed by
// the prototype setter, so one side of the pair kept a 58/100
// relationship the other side never had. An empty id broke selection
// instead: selectedAgent() treats '' as "no selection" and shows the
// first agent, so the empty-id agent could never be inspected. Blank
// names and roles are likewise impossible in live operation (the Add
// Agent form trims and requires both), yet loaded as blank registry
// rows, blank city labels and a hashed fallback sprite. Reject the
// unusable identities like any other malformed entry, and canonicalize
// the role spelling the way addAgent does, so 'chef' loads as 'Chef'
// instead of missing the role's palette.
describe('restore() validates agent identity strings', () => {
  const snapWith = (mutate: (snap: any) => void) => {
    const src = new SimEngine(42)
    drive(src, 100)
    const snap: any = src.snapshot()
    mutate(snap)
    return snap
  }

  it('refuses blank agent ids', () => {
    for (const id of ['', '   ']) {
      const e = new SimEngine(7)
      expect(() => e.restore(snapWith(s => { s.agents[3].id = id }))).toThrow('malformed agent entry')
    }
  })

  it('refuses ids that collide with Object.prototype members', () => {
    for (const id of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
      const e = new SimEngine(7)
      expect(() => e.restore(snapWith(s => { s.agents[1].id = id }))).toThrow('malformed agent entry')
    }
  })

  it('refuses blank names and roles', () => {
    const e = new SimEngine(7)
    expect(() => e.restore(snapWith(s => { s.agents[0].name = '  ' }))).toThrow('malformed agent entry')
    expect(() => e.restore(snapWith(s => { s.agents[0].role = '' }))).toThrow('malformed agent entry')
  })

  it('the refused load leaves the live world untouched and running', () => {
    const e = new SimEngine(7)
    const before = e.agents.map(a => a.id)
    const completedBefore = e.completed
    expect(() => e.restore(snapWith(s => { s.agents[1].id = '__proto__' }))).toThrow('malformed agent entry')
    expect(e.agents.map(a => a.id)).toEqual(before)
    drive(e, 100)
    expect(e.completed).toBeGreaterThan(completedBefore)
  })

  it('canonicalizes role spelling and trims the name, like addAgent', () => {
    const e = new SimEngine(7)
    e.restore(snapWith(s => { s.agents[1].role = ' chef '; s.agents[1].name = '  Bob  ' }))
    expect(e.agents[1].role).toBe('Chef')
    expect(e.agents[1].name).toBe('Bob')
  })

  it('a well-formed save still loads and conversations form symmetric relationships', () => {
    const park = LOCATIONS.find(l => l.id === 'park')!
    const e = new SimEngine(7)
    e.restore(snapWith(() => {}))
    expect(e.agents.length).toBe(24)
    const [a, b] = e.agents
    for (const x of [a, b]) {
      x.pos = { ...park.entrance }; x.state = 'Socializing'; x.goal = 'Socialize'; x.path = []; x.dest = { ...park.entrance }
      x.activityUntil = e.simMinutes + 40; x.cooldownUntil = 0; x.paused = false; x.energy = 90
      ;(x as any)._target = { loc: park, state: 'Socializing', activity: 'Socializing', durationMin: 40 }
    }
    drive(e, 2)
    expect(a.state).toBe('Conversing'); expect(b.state).toBe('Conversing')
    expect(a.relationships[b.id]).toBe(58)
    expect(b.relationships[a.id]).toBe(58)
  })
})
