import { describe, it, expect } from 'vitest'
import { labelSlotOffset, tileSlotOffset } from '../city/sprites'
import { SimEngine } from '../simulation/engine'

// Regression: name labels sat at the sprite's tile-slot position
// (tileSlotOffset spreads co-located sprites at most 22px apart
// horizontally and 11px vertically), but a label is a two-line text
// block ~55-80px wide and ~26px tall with an opaque background.
// A conversing pair's labels therefore sat 22px apart against
// ~60px of text, one label's background hiding part of the other's
// name — and in a 20k-minute probe on two seeds every sampled
// stationary group (1,509/1,509 group-minutes, groups of 2-24:
// conversing pairs, office shifts, sleepers, the bus queue) had
// overlapping labels. Labels now spread on their own grid
// (labelSlotOffset), spaced by the widest/tallest label in the
// group, while sprites keep their tight tile slots.
const overlaps = (a: { x0: number; x1: number; y0: number; y1: number }, b: typeof a) =>
  Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0

describe('co-located name labels', () => {
  it('a lone agent label gets no offset', () => {
    expect(labelSlotOffset(0, 1, 70, 26)).toEqual({ dx: 0, dy: 0 })
  })

  it('label rects never overlap in any group size, even when every label is the widest', () => {
    for (let count = 2; count <= 24; count++) {
      for (const [w, h] of [[24, 13], [55, 26], [70, 26], [90, 26], [120, 26]] as const) {
        const rects = Array.from({ length: count }, (_, slot) => {
          const { dx, dy } = labelSlotOffset(slot, count, w, h)
          return { x0: dx - w / 2, x1: dx + w / 2, y0: dy - h / 2, y1: dy + h / 2 }
        })
        for (let i = 0; i < count; i++) for (let j = i + 1; j < count; j++) {
          expect(overlaps(rects[i], rects[j]), `count ${count} w${w} h${h} slots ${i}/${j}`).toBe(false)
        }
      }
    }
  })

  it('a conversing pair labels clear each other where the sprite slots did not', () => {
    // Sprite slots put a pair 22px apart; a two-line label is wider.
    const spriteGap = tileSlotOffset(1, 2).dx - tileSlotOffset(0, 2).dx
    expect(spriteGap).toBe(22)
    const labelGap = labelSlotOffset(1, 2, 62, 26).dx - labelSlotOffset(0, 2, 62, 26).dx
    expect(labelGap).toBeGreaterThanOrEqual(62)
  })

  it('live stationary groups render non-overlapping labels', () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    // Conservative label size: 10px font, 7px/char upper bound.
    const estW = (a: { name: string; state: string }) => Math.max(a.name.length, a.state.length) * 7 + 6
    let sampledGroups = 0
    for (let i = 0; i < 5000; i++) {
      e.step(1, acc)
      if (i % 100 !== 99) continue
      const groups = new Map<string, typeof e.agents>()
      for (const a of e.agents) {
        if (a.path.length) continue
        const k = `${Math.round(a.pos.x)},${Math.round(a.pos.y)}`
        const g = groups.get(k) ?? []; g.push(a); groups.set(k, g)
      }
      for (const g of groups.values()) {
        if (g.length < 2) continue
        sampledGroups++
        const sorted = [...g].sort((x, y) => x.id < y.id ? -1 : 1)
        const maxW = Math.max(...sorted.map(estW))
        const rects = sorted.map((a, slot) => {
          const { dx, dy } = labelSlotOffset(slot, sorted.length, maxW, 26)
          const w = estW(a)
          return { x0: dx - w / 2, x1: dx + w / 2, y0: dy - 13, y1: dy + 13 }
        })
        for (let x = 0; x < rects.length; x++) for (let y = x + 1; y < rects.length; y++) {
          expect(overlaps(rects[x], rects[y]), `t${e.simMinutes} group of ${g.length} slots ${x}/${y}`).toBe(false)
        }
      }
    }
    expect(sampledGroups).toBeGreaterThan(20)
  }, 120000)

  it('scene update spaces labels by their measured size', async () => {
    // PhaserScene.ts cannot be imported in node (Phaser needs
    // window), so check the update() source, as the co-located
    // sprite test does for tileSlotOffset.
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'city', 'PhaserScene.ts'), 'utf8')
    const update = src.slice(src.indexOf('update(_time'))
    expect(update).toMatch(/labelSlotOffset\(slot, group\.length, maxW, maxH\)/)
    expect(update).toMatch(/label\.width/)
    expect(update).toMatch(/label\.height/)
    // The label stack anchors to the group's top sprite row
    // (topGy - 88 + lo.dy, rows stacking upward), so the lowest
    // label clears every sprite top in the group; anchoring to
    // each agent's own gy let southern rows cover sprites (see
    // label-sprite-coverage.test.ts).
    expect(update).toMatch(/labelAnchorY\.get\(s\.id\) \?\? s\.gy\) - 88 \+ lo\.dy/)
    expect(update).toMatch(/o\.label\.setPosition\(lg\.lx, lg\.ly\)/)
    // Labels keep depth gy + 3 (in front of the building at their
    // tile) unless their rect overlaps a sprite, when they drop
    // behind it (sDepth - 0.5) so no label hides an agent.
    expect(update).toMatch(/lg\.depth = Math\.min\(lg\.depth, sDepth - 0\.5\)/)
    expect(update).toMatch(/o\.label\.setDepth\(lg\.depth\)/)
  })
})
