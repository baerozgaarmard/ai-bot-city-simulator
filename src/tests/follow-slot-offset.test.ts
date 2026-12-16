import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { tileSlotOffset } from '../city/sprites'

// Regression: "Follow in City" centred the camera on the followed
// agent's bare tile centre (iso(pos)), but the sprite is drawn at its
// tile-slot offset — co-located agents are spread by tileSlotOffset
// so they do not stack into one sprite. The offset reaches 32px
// horizontally and 16px vertically, and it is the common case, not
// the exception: in a 20,000-minute probe on seed 42, 90.7% of
// agent-minutes were slot-offset (activities stand every agent on a
// shared entrance tile, and lockstep walkers share tiles too), so
// the followed agent sat off centre almost all of the time and
// jumped sideways whenever its group grew or shrank and its slot
// changed. The ring, shadow, label and path line already anchor to
// the slot-offset feet (gx, gy); the follow camera now centres
// there too, reading the same per-frame geometry (geomById).
//
// NOTE: PhaserScene.ts cannot be imported in node (Phaser needs
// window), so the wiring check reads the scene source, as
// follow-camera.test.ts does.
describe('follow camera slot offset', () => {
  it('most agents are slot-offset from their tile centre', () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    let agentMinutes = 0, offsetMinutes = 0, maxDx = 0
    for (let i = 0; i < 20000; i++) {
      e.step(1, acc)
      const groups = new Map<string, string[]>()
      for (const a of e.agents) {
        const k = `${Math.round(a.pos.x)},${Math.round(a.pos.y)}`
        const g = groups.get(k) ?? []
        g.push(a.id); groups.set(k, g)
      }
      for (const g of groups.values()) {
        g.sort()
        g.forEach((_, slot) => {
          const o = tileSlotOffset(slot, g.length)
          agentMinutes++
          if (o.dx || o.dy) offsetMinutes++
          maxDx = Math.max(maxDx, Math.abs(o.dx))
        })
      }
    }
    // The premise: centring the tile centre misses the sprite for
    // the overwhelming majority of agent-minutes, by up to 32px.
    expect(offsetMinutes / agentMinutes).toBeGreaterThan(0.8)
    expect(maxDx).toBe(32)
  }, 120000)

  it('the follow block centres the slot-offset sprite, not the tile', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'city', 'PhaserScene.ts'), 'utf8')
    const update = src.slice(src.indexOf('update(_time'))
    // geomById carries gx/gy with the slot offset included (see
    // spriteGeom); the follow block must centre on those.
    expect(update).toMatch(/const g = geomById\.get\(this\.followId\); if \(!g\) this\.followId = null; else this\.cameras\.main\.centerOn\(g\.gx, g\.gy\)/)
    expect(update).not.toMatch(/centerOn\(sx, sy\)/)
  })
})
