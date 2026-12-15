import { describe, it, expect } from 'vitest'
import { tileSlotOffset } from '../city/sprites'
import { SimEngine } from '../simulation/engine'
import { LOCATIONS } from '../simulation/map'

// Regression: PhaserScene.update drew every agent at iso(pos) with no
// per-agent offset. Activities stand agents exactly on their entrance
// tile, so agents sharing an entrance — the office shift, sleepers at
// home, a conversing pair, the 8am bus queue — rendered at the
// identical screen position with identical depth: one sprite hid the
// rest (79.9% of stationary agent-minutes in a 60k-minute probe, up
// to all 24 agents stacked on one tile). Stationary agents sharing a
// tile now get distinct tileSlotOffset slots around that tile.
const iso = (x: number, y: number) => ({ sx: 480 + (x - y) * 32, sy: 80 + (x + y) * 16 })

describe('co-located stationary agents', () => {
  it('a lone agent gets no offset', () => {
    expect(tileSlotOffset(0, 1)).toEqual({ dx: 0, dy: 0 })
  })
  it('every slot in a shared tile is distinct and stays within one tile', () => {
    for (let count = 2; count <= 40; count++) {
      const seen = new Set<string>()
      for (let slot = 0; slot < count; slot++) {
        const { dx, dy } = tileSlotOffset(slot, count)
        expect(Math.abs(dx)).toBeLessThanOrEqual(32)
        expect(Math.abs(dy)).toBeLessThanOrEqual(16)
        const k = `${dx},${dy}`
        expect(seen.has(k)).toBe(false)
        seen.add(k)
      }
    }
  })
  it('a conversing pair stands side by side, not on one spot', () => {
    const a = tileSlotOffset(0, 2), b = tileSlotOffset(1, 2)
    expect(a.dx).toBeLessThan(0)
    expect(b.dx).toBeGreaterThan(0)
    expect(b.dx - a.dx).toBeGreaterThanOrEqual(16)
  })
  it('the rush-hour bus queue renders as distinct agents, not one sprite', () => {
    // Seed 42 starts at 08:00: most of the city picks Commute at spawn
    // and stands on the bus entrance tile together.
    const e = new SimEngine(42)
    const acc = { v: 0 }
    for (let i = 0; i < 10; i++) e.step(1, acc)
    const groups = new Map<string, string[]>()
    for (const a of e.agents) {
      if (a.path.length) continue
      const k = `${Math.round(a.pos.x)},${Math.round(a.pos.y)}`
      const g = groups.get(k) ?? []
      g.push(a.id); groups.set(k, g)
    }
    const busEntrance = LOCATIONS.find(l => l.id === 'bus')!.entrance
    const busQueue = groups.get(`${busEntrance.x},${busEntrance.y}`) ?? []
    expect(busQueue.length).toBeGreaterThanOrEqual(10)
    // Apply the renderer's grouping (id-sorted slots per tile) and
    // check no two stationary agents share a screen position.
    const screen = new Set<string>()
    for (const [k, ids] of groups) {
      const [x, y] = k.split(',').map(Number)
      const { sx, sy } = iso(x, y)
      ids.sort().forEach((id, slot) => {
        const { dx, dy } = tileSlotOffset(slot, ids.length)
        const pos = `${sx + dx},${sy + dy}`
        expect(screen.has(pos)).toBe(false)
        screen.add(pos)
      })
    }
  })
  it('scene update applies the slot offset to sprite, shadow, ring and label', async () => {
    // NOTE: PhaserScene.ts cannot be imported in node (Phaser needs
    // window), so this checks the actual update() source, as
    // frame-delta.test.ts does for the delta clamp.
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'city', 'PhaserScene.ts'), 'utf8')
    const update = src.slice(src.indexOf('update(_time'))
    expect(update).toMatch(/tileSlotOffset\(slot, group\.length\)/)
    expect(update).toMatch(/o\.sprite\.setPosition\(gx, gy \+ bounce\)/)
    expect(update).toMatch(/o\.shadow\.setPosition\(gx, gy\)/)
    expect(update).toMatch(/o\.ring\.setPosition\(gx, gy\)/)
    // Labels follow the slot position plus their own label-grid
    // offset (labelSlotOffset), so co-located names do not cover
    // each other the way they did at the bare slot position. The
    // label geometry is precomputed per agent (labelGeom) because
    // the stack anchors to the group's top sprite row and a label
    // overlapping a sprite drops behind it (see
    // label-sprite-coverage.test.ts).
    expect(update).toMatch(/o\.label\.setPosition\(lg\.lx, lg\.ly\)/)
    expect(update).toMatch(/o\.label\.setDepth\(lg\.depth\)/)
    // Walking agents are in the tile groups too — same-tick walkers
    // move in exact lockstep (see co-located-walking-agents.test.ts),
    // so excluding them stacked whole walking groups on one sprite.
    expect(update).toMatch(/const tileGroups = new Map/)
    expect(update).not.toMatch(/if \(a\.path\.length\) continue/)
  })
})
