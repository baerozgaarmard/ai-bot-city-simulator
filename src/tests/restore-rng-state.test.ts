import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { WorldSchema } from '../persistence/db'

// Regression: snapshot() saved the seed and restore() restored it, but
// the RNG's actual state was never saved — a loaded world continued
// with whatever sequence the receiving engine happened to be on. The
// RNG decides Socialize's park/cafe split on every pickGoal and an
// added agent's colour, so loading the same save twice (or loading it
// instead of playing on) produced different futures from identical
// state: in a probe, the original run and a restored copy diverged to
// 92 vs 86 interactions over the next 3,000 minutes, and two loads of
// one save diverged from each other. Every other piece of private
// engine state (convPairs, lastTalk, the lastSocial/lastShop/
// lastCommute clocks) is already saved for exactly this continuity;
// the RNG state now is too. Saves from before the field existed still
// load, keeping the receiving engine's sequence as they always did.
describe('restore() restores the RNG state, not just the seed', () => {
  const drive = (e: SimEngine, minutes: number) => {
    const acc = { v: 0 }
    for (let i = 0; i < minutes; i++) e.step(1, acc)
  }
  // Continue a world the same way and record everything the RNG can
  // influence: the added agent's colour, then states/positions (the
  // park/cafe split shows up here) and the counters.
  const continueRun = (e: SimEngine) => {
    const added = e.addAgent({ name: 'Probe', role: 'Plumber', personality: { sociability: 60, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })
    const trace = [`color=${added.color}`]
    const acc = { v: 0 }
    for (let i = 0; i < 3000; i++) {
      e.step(1, acc)
      if (i % 100 === 0) trace.push(e.agents.map(a => `${a.state[0]}${Math.round(a.pos.x)},${Math.round(a.pos.y)}`).join('|'))
    }
    trace.push(`interactions=${e.interactions} completed=${e.completed}`)
    return trace.join('\n')
  }

  it('a restored world continues exactly as the original would have', () => {
    const src = new SimEngine(42)
    drive(src, 2000)
    // Through WorldSchema, the way saveWorld/loadWorld carry it: zod
    // strips unknown keys, so the field must be declared there too.
    const snap = WorldSchema.parse(JSON.parse(JSON.stringify(src.snapshot())))
    const original = continueRun(src)

    const loaded = new SimEngine(999)
    drive(loaded, 500) // consume a different amount of RNG first
    loaded.restore(JSON.parse(JSON.stringify(snap)))
    expect(continueRun(loaded)).toBe(original)

    // And loading the same save again gives the same future again.
    const loadedAgain = new SimEngine(1)
    loadedAgain.restore(JSON.parse(JSON.stringify(snap)))
    expect(continueRun(loadedAgain)).toBe(original)
  })

  it('a save from before rngState existed still loads', () => {
    const src = new SimEngine(42)
    drive(src, 100)
    const snap: any = src.snapshot()
    delete snap.rngState
    const e = new SimEngine(7)
    e.restore(snap)
    expect(e.agents.length).toBe(src.agents.length)
    expect(e.seed).toBe(42)
    drive(e, 100)
    expect(e.tick).toBe(src.tick + 100)
  })
})
