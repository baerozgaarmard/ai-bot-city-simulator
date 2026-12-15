import { describe, it, expect } from 'vitest'
import { tileSlotOffset, labelSlotOffset } from '../city/sprites'
import { SimEngine } from '../simulation/engine'

// Regression: PhaserScene.update grouped only stationary agents for
// the tileSlotOffset/labelSlotOffset spread, excluding walking agents
// on the assumption they only share a tile in passing. They do not:
// agents who start the same walk on the same tick — same origin,
// same destination, same speed — move in exact lockstep for the
// whole walk. At spawn all 24 agents stand on the residential
// entrance and split into two such groups (18 commuting to the bus
// stop, 6 shopping), and in a 20k-minute probe on three
// seeds 13.5-14.2% of walking agent-minutes were spent at a position
// another walking agent occupied exactly, in groups of up to 18.
// Those groups rendered as one sprite with one name label, the rest
// hidden underneath and unclickable, until they arrived and the
// stationary grouping suddenly spread them out. Walking agents now
// join the same rounded-tile groups as stationary ones.
const iso = (x: number, y: number) => ({ sx: 480 + (x - y) * 32, sy: 80 + (x + y) * 16 })

// The renderer's grouping: every agent, keyed by rounded tile,
// id-sorted slots.
function screenPositions(e: SimEngine) {
  const groups = new Map<string, string[]>()
  for (const a of e.agents) {
    const k = `${Math.round(a.pos.x)},${Math.round(a.pos.y)}`
    const g = groups.get(k) ?? []
    g.push(a.id); groups.set(k, g)
  }
  const pos = new Map<string, string>()
  for (const ids of groups.values()) {
    ids.sort().forEach((id, slot) => {
      const a = e.agents.find(x => x.id === id)!
      const { sx, sy } = iso(a.pos.x, a.pos.y)
      const { dx, dy } = tileSlotOffset(slot, ids.length)
      pos.set(id, `${sx + dx},${sy + dy}`)
    })
  }
  return pos
}

describe('co-located walking agents', () => {
  it('the spawn stack renders as distinct sprites, not one stack', () => {
    const e = new SimEngine(42)
    // Everyone is walking at spawn, all on the residential entrance,
    // splitting into an 18-agent Commute lockstep group and a
    // 6-agent Shop one.
    expect(e.agents.every(a => a.path.length > 0)).toBe(true)
    expect(new Set(e.agents.map(a => `${a.pos.x},${a.pos.y}`)).size).toBe(1)
    expect(e.agents.filter(a => a.goal === 'Commute').length).toBe(18)
    expect(e.agents.filter(a => a.goal === 'Shop').length).toBe(6)
    // With tile grouping, no two of the 24 share a screen position.
    const screen = screenPositions(e)
    expect(new Set(screen.values()).size).toBe(e.agents.length)
  })

  it('exact-position walking groups keep distinct slots over a long run', () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    let stackedAgentMinutes = 0
    for (let i = 0; i < 5000; i++) {
      e.step(1, acc)
      const exact = new Map<string, string[]>()
      for (const a of e.agents) {
        if (!a.path.length) continue
        const k = `${a.pos.x},${a.pos.y}`
        const g = exact.get(k) ?? []
        g.push(a.id); exact.set(k, g)
      }
      const screen = screenPositions(e)
      for (const ids of exact.values()) {
        if (ids.length < 2) continue
        stackedAgentMinutes += ids.length
        const positions = ids.map(id => screen.get(id))
        expect(new Set(positions).size).toBe(ids.length)
      }
    }
    // The lockstep stacking is common, not a spawn-only curiosity.
    expect(stackedAgentMinutes).toBeGreaterThan(500)
  }, 120000)

  it('walking group labels spread on the label grid like stationary ones', () => {
    // A pair at the sprite slots would overlap (~60px labels, 22px
    // apart); the label grid the renderer now applies to walking
    // groups too keeps them clear.
    const a = labelSlotOffset(0, 2, 62, 26), b = labelSlotOffset(1, 2, 62, 26)
    expect(b.dx - a.dx).toBeGreaterThanOrEqual(62)
  })

  it('scene update groups walking agents and starts the path line at the sprite', async () => {
    // PhaserScene.ts cannot be imported in node (Phaser needs
    // window), so check the update() source, as the stationary
    // co-location test does.
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'city', 'PhaserScene.ts'), 'utf8')
    const update = src.slice(src.indexOf('update(_time'))
    const grouping = update.slice(update.indexOf('const tileGroups'), update.indexOf('const labelOffsets'))
    expect(grouping).not.toMatch(/a\.path\.length/)
    expect(update).toMatch(/for \(const group of tileGroups\.values\(\)\) \{\n      if \(group\.length < 2\) continue/)
    // The selected agent's path line starts at its slot-offset feet.
    expect(update).toMatch(/this\.pathG\.moveTo\(gx, gy\)/)
  })
})
