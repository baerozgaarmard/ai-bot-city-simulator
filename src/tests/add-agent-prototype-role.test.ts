import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { paletteFor, spritePixels } from '../city/sprites'

// Regression: the Add Agent occupation is free text, and the role
// lookups (ROLE_BY_LOWER, WORKPLACE_BY_ROLE, WORKPLACES_BY_ROLE,
// ROLE_PALETTES) were plain objects — so a role naming an
// Object.prototype member read back the inherited value instead of
// missing. 'Constructor' (a plausible occupation) lowercases to
// 'constructor', so canonicalRole stored the Object constructor
// function itself as the agent's role: spritePixels threw on it
// ('role is not iterable'), the registry tried to render a function
// as a React child, and snapshot()'s JSON round-trip dropped the
// role entirely, so the saved world then refused to load as
// malformed. 'toString' kept its spelling but WORKPLACE_BY_ROLE
// returned the inherited function as its workplace, and the first
// decision tick threw reading the name of the undefined location.
// '__proto__' stored Object.prototype as the role. restore()
// already rejects prototype-member agent ids for the same reason;
// role strings get the same protection. An unknown role keeps its
// typed spelling, works at the office, and gets a hashed palette,
// exactly like 'Plumber'.
describe('add agent with an Object.prototype role name', () => {
  it('stores the typed role, works at the office, steps, renders and round-trips', () => {
    for (const role of ['Constructor', 'toString', 'hasOwnProperty', '__proto__']) {
      const e = new SimEngine(42)
      const a = e.addAgent({ name: 'Zed', role, personality: { sociability: 60, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })
      expect(a.role).toBe(role)
      expect(a.workplace).toBe('office')
      const acc = { v: 0 }
      for (let i = 0; i < 500; i++) e.step(1, acc)
      expect(spritePixels(a.role, 'down', 'idle', 24).rows).toHaveLength(32)
      const e2 = new SimEngine(1)
      e2.restore(e.snapshot())
      const restored = e2.agents.find(x => x.name === 'Zed')!
      expect(restored.role).toBe(role)
      expect(restored.workplace).toBe('office')
      const acc2 = { v: 0 }
      for (let i = 0; i < 500; i++) e2.step(1, acc2)
    }
  })

  it('paletteFor falls back to a hashed palette instead of an inherited member', () => {
    for (const role of ['constructor', 'toString', '__proto__']) {
      const p = paletteFor(role)
      expect(typeof p.top).toBe('string')
      expect(['hat', 'cap', 'apron', 'coat', 'none']).toContain(p.accessoryKind)
      expect(spritePixels(role, 'down', 'idle', 24).rows).toHaveLength(32)
    }
  })

  it('known roles still canonicalize case-insensitively', () => {
    const e = new SimEngine(42)
    const a = e.addAgent({ name: 'Zed', role: ' chef ', personality: { sociability: 60, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: 'cafe', energy: 80, mood: 70 })
    expect(a.role).toBe('Chef')
    expect(a.workplace).toBe('restaurant')
  })
})
