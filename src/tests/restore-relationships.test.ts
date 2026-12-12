import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}

// tryPair is the only writer of relationship scores, and it always
// writes both participants together — same +8, starting from the same
// 50 default — so in live operation every entry names another live
// agent and is mirrored by an equal entry on that agent (0
// violations across 436 entries in a 3-seed x 5,000-minute probe).
// restore() clamped the scores but never checked the keys, so a
// hand-edited save loaded with a relationship to an agent who does
// not exist ("ghost-agent-999: 90/100" in the inspector), a
// relationship with the agent itself ("Alice: 88/100" in Alice's
// own list), and a one-sided score the partner's inspector
// contradicted with "No relationships yet" — all three still there
// 600 sim-minutes later, because nothing ever prunes the map and a
// later conversation only widens a one-sided gap (74 -> 82 against
// a fresh 58). Drop entries live operation cannot produce, the way
// the history repair drops memories owned by agents who do not
// exist; a real save is never touched.
describe('restore() drops relationship entries live operation cannot produce', () => {
  it('drops ghost and self entries, keeps a real mirrored pair', () => {
    const src = new SimEngine(42)
    drive(src, 1500)
    const snap: any = src.snapshot()
    // A real pair, backed by its conversation memories: a mirrored
    // entry with no history behind it is dropped while the history
    // is complete (restore-relationship-no-history.test.ts), and
    // score values against history are pinned in
    // restore-relationship-score-lattice.test.ts.
    const a0 = snap.agents.find((a: any) => Object.keys(a.relationships).length > 0)
    const a1 = snap.agents.find((a: any) => a.id === Object.keys(a0.relationships)[0])
    const score = a0.relationships[a1.id]
    a0.relationships = { 'ghost-agent-999': 90, [a0.id]: 88, [a1.id]: score }
    const e = new SimEngine(7)
    e.restore(snap)
    expect(e.agents.find(a => a.id === a0.id)!.relationships).toEqual({ [a1.id]: score })
    expect(e.agents.find(a => a.id === a1.id)!.relationships[a0.id]).toBe(score)
  })

  it('drops a one-sided entry so neither inspector contradicts the other', () => {
    const src = new SimEngine(42)
    const snap: any = src.snapshot()
    const a0 = snap.agents[0]
    const a1 = snap.agents[1]
    a0.relationships = { [a1.id]: 74 }
    a1.relationships = {}
    const e = new SimEngine(7)
    e.restore(snap)
    expect(e.agents[0].relationships).toEqual({})
    expect(e.agents[1].relationships).toEqual({})
  })

  it('drops a pair whose mirrored scores disagree', () => {
    const src = new SimEngine(42)
    const snap: any = src.snapshot()
    const a0 = snap.agents[0]
    const a1 = snap.agents[1]
    a0.relationships = { [a1.id]: 90 }
    a1.relationships = { [a0.id]: 58 }
    const e = new SimEngine(7)
    e.restore(snap)
    expect(e.agents[0].relationships).toEqual({})
    expect(e.agents[1].relationships).toEqual({})
  })

  it('the invariant holds as the restored world runs', () => {
    const src = new SimEngine(42)
    const snap: any = src.snapshot()
    snap.agents[0].relationships = { 'ghost-agent-999': 90, [snap.agents[0].id]: 88, [snap.agents[1].id]: 74 }
    snap.agents[1].relationships = {}
    const e = new SimEngine(7)
    e.restore(snap)
    drive(e, 600)
    for (const a of e.agents) {
      for (const [id, v] of Object.entries(a.relationships)) {
        const other = e.agents.find(x => x.id === id)
        expect(other, `${a.id} lists a relationship with ${id}`).toBeDefined()
        expect(id).not.toBe(a.id)
        expect(other!.relationships[a.id]).toBe(v)
      }
    }
  })

  it('leaves a real save untouched: every relationship already mirrors', () => {
    const e = new SimEngine(42)
    drive(e, 3000)
    const s = e.snapshot()
    const before = s.agents.map((a: any) => ({ ...a.relationships }))
    expect(before.some((r: any) => Object.keys(r).length > 0)).toBe(true)
    e.restore(s)
    expect(e.agents.map(a => a.relationships)).toEqual(before)
  })
})
