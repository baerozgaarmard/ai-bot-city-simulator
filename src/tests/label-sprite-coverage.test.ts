import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { spritePixels, tileSlotOffset, labelSlotOffset } from '../city/sprites'

// Regression: name labels covered co-located agents' sprites.
// labelSlotOffset centred its rows on each agent (dy symmetric
// about 0) and PhaserScene anchored each label to its own gy - 86,
// so southern label rows descended into the sprite band (sprite
// top at gy - 74): a 24-agent group's bottom label row sat at
// gy - 26 with an opaque background over heads and torsos. The
// label-overlap test only ever measured label against label. In a
// 20k-minute probe 72% of stationary group-minutes had a
// label-covered sprite, up to 74% of one sprite's opaque pixels,
// every group of 3+ affected — the office shift, sleepers and the
// bus queue rendered with names plastered over their bodies.
// Labels now stack upward from the group's top sprite row
// (anchor topGy - 88), and a label whose rect overlaps a sprite
// rect drops behind that sprite, which also covers the
// neighbouring-entrance case (the residential label stack
// reaches the shop entrance 80px north). This test measures
// label-vs-sprite coverage with PhaserScene.update's geometry.

const iso = (x: number, y: number) => ({ sx: 480 + (x - y) * 32, sy: 80 + (x + y) * 16 })
// Conservative label size: 10px font, 7px/char upper bound (as in
// label-overlap.test.ts); two-line height 26.
const estW = (name: string, state: string) => Math.max(name.length, state.length) * 7 + 6
const LABEL_H = 26

interface Item { name: string; role: string; index: number; gx: number; gy: number; lx: number; ly: number; lw: number; ldepth: number; sdepth: number }

function buildItems(e: SimEngine): Item[] {
  const groups = new Map<string, typeof e.agents>()
  for (const a of e.agents) {
    if (a.path.length) continue
    const k = `${Math.round(a.pos.x)},${Math.round(a.pos.y)}`
    const g = groups.get(k) ?? []; g.push(a); groups.set(k, g)
  }
  const items: Item[] = []
  for (const [k, g] of groups) {
    const [ex, ey] = k.split(',').map(Number)
    const en = iso(ex, ey)
    const sorted = [...g].sort((x, y) => (x.id < y.id ? -1 : 1))
    const maxW = Math.max(...sorted.map(a => estW(a.name, a.state)))
    const topGy = Math.min(...sorted.map((_, slot) => en.sy + tileSlotOffset(slot, sorted.length).dy))
    sorted.forEach((a, slot) => {
      const so = tileSlotOffset(slot, sorted.length)
      const lo = labelSlotOffset(slot, sorted.length, maxW, LABEL_H)
      const gx = en.sx + so.dx, gy = en.sy + so.dy
      items.push({ name: a.name, role: a.role, index: e.agents.indexOf(a), gx, gy, lx: gx + lo.dx, ly: topGy - 88 + lo.dy, lw: estW(a.name, a.state), ldepth: gy + 3, sdepth: gy + 2 })
    })
  }
  for (const a of e.agents) {
    if (!a.path.length) continue
    const p = iso(a.pos.x, a.pos.y)
    items.push({ name: a.name, role: a.role, index: e.agents.indexOf(a), gx: p.sx, gy: p.sy, lx: p.sx, ly: p.sy - 88, lw: estW(a.name, a.state), ldepth: p.sy + 3, sdepth: p.sy + 2 })
  }
  // Depth cap, as in PhaserScene.update: a label overlapping a
  // sprite rect (48x64 frame at scale 1.15) drops behind it.
  for (const o of items) {
    for (const it of items) {
      if (it === o || it.sdepth >= o.ldepth) continue
      const overlapX = Math.min(o.lx + o.lw / 2, it.gx + 27.6) - Math.max(o.lx - o.lw / 2, it.gx - 27.6) > 0
      const overlapY = Math.min(o.ly + LABEL_H / 2, it.gy) - Math.max(o.ly - LABEL_H / 2, it.gy - 73.6) > 0
      if (overlapX && overlapY) o.ldepth = Math.min(o.ldepth, it.sdepth - 0.5)
    }
  }
  return items
}

function worstCoverage(items: Item[]): { frac: number; desc: string } {
  let worst = { frac: 0, desc: '' }
  for (const it of items) {
    const { rows } = spritePixels(it.role, 'down', 'idle', it.index)
    let total = 0, covered = 0
    for (let r = 0; r < 32; r++) for (let c = 0; c < 24; c++) {
      if (rows[r][c] === '.') continue
      total++
      const cx = it.gx + (c * 2 - 24) * 1.15 + 1.15
      const cy = it.gy + (r * 2 - 64) * 1.15 + 1.15
      for (const o of items) {
        if (o.ldepth <= it.sdepth) continue
        if (cx >= o.lx - o.lw / 2 && cx <= o.lx + o.lw / 2 && cy >= o.ly - LABEL_H / 2 && cy <= o.ly + LABEL_H / 2) { covered++; break }
      }
    }
    const frac = covered / total
    if (frac > worst.frac) worst = { frac, desc: `${it.name} at ${it.gx},${it.gy}` }
  }
  return worst
}

describe('name labels never cover sprites', () => {
  it('label rows stack upward, bottom row at dy 0', () => {
    for (const count of [3, 4, 5, 8, 16, 24]) {
      const dys = Array.from({ length: count }, (_, slot) => labelSlotOffset(slot, count, 70, 26).dy)
      expect(Math.max(...dys), `count ${count} has a downward row`).toBe(0)
      expect(Math.min(...dys), `count ${count} never stacks up`).toBeLessThan(0)
    }
  })

  it('no label covers any sprite in a live 12k-minute run', () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    let groupMinutes = 0
    for (let i = 0; i < 12000; i++) {
      e.step(1, acc)
      const items = buildItems(e)
      const worst = worstCoverage(items)
      expect(worst.frac, `t${e.simMinutes} ${worst.desc}`).toBe(0)
      const groups = new Map<string, number>()
      for (const a of e.agents) if (!a.path.length) groups.set(`${Math.round(a.pos.x)},${Math.round(a.pos.y)}`, (groups.get(`${Math.round(a.pos.x)},${Math.round(a.pos.y)}`) ?? 0) + 1)
      if ([...groups.values()].some(n => n >= 2)) groupMinutes++
    }
    expect(groupMinutes).toBeGreaterThan(1000)
  }, 300000)
})
