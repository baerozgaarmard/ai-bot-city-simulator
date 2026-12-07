import { describe, it, expect } from 'vitest'
import { spritePixels, spritePixelOpaque, tileSlotOffset, ROLE_PALETTES, type Dir, type Frame } from '../city/sprites'
import { SimEngine } from '../simulation/engine'

// Regression: agent sprites used Phaser's default hit area — the whole
// 48x64 texture frame, transparent corners included. Slot-offset
// co-located sprites overlap those frames heavily (55px-wide bounds on
// 22px slot spacing), so clicking one agent's visible arm or face
// selected whichever neighbour's bounds also covered the point and sat
// higher in depth order: 51.7% of visible-pixel sample points in an
// 8-agent group picked the wrong agent in a probe, and empty ground
// inside a frame selected its agent too. The hit test now reads the
// same pixel grid the sprite is drawn from (spritePixelOpaque), so the
// topmost visible pixel wins and transparent pixels fall through.
const DIRS: Dir[] = ['down', 'up', 'left', 'right']
const FRAMES: Frame[] = ['idle', 'idleB', 'walkA', 'walkB']
const iso = (x: number, y: number) => ({ sx: 480 + (x - y) * 32, sy: 80 + (x + y) * 16 })
const W = 48 * 1.15, H = 64 * 1.15

describe('sprite pixel hit test', () => {
  it('hits opaque cells and misses transparent and out-of-frame points', () => {
    for (const role of Object.keys(ROLE_PALETTES)) for (const dir of DIRS) for (const frame of FRAMES) {
      const { rows } = spritePixels(role, dir, frame, 0)
      // Face centre (col 12, row 10 -> frame px 24, 20) is skin/hair in every view.
      expect(spritePixelOpaque(rows, 24, 20), `${role} ${dir} ${frame} face`).toBe(true)
      // Frame corners are transparent in every sprite.
      expect(spritePixelOpaque(rows, 0, 0), `${role} ${dir} ${frame} corner`).toBe(false)
      expect(spritePixelOpaque(rows, 47, 63), `${role} ${dir} ${frame} corner`).toBe(false)
      // Out of frame misses without a separate bounds check.
      expect(spritePixelOpaque(rows, -1, 20)).toBe(false)
      expect(spritePixelOpaque(rows, 48, 20)).toBe(false)
      expect(spritePixelOpaque(rows, 24, 64)).toBe(false)
    }
  })

  it('clicking a co-located agent\'s visible pixels picks that agent', () => {
    const e = new SimEngine(42)
    const group = e.agents.slice(0, 8)
    const sorted = [...group].sort((a, b) => a.id < b.id ? -1 : 1)
    const tile = iso(14, 5)
    const placed = sorted.map((a, slot) => {
      const off = tileSlotOffset(slot, sorted.length)
      const gx = tile.sx + off.dx, gy = tile.sy + off.dy
      const index = e.agents.indexOf(a)
      const { rows } = spritePixels(a.role, 'down', 'idle', index)
      return { a, gx, gy, rows, depth: gy + 2, creation: index }
    })
    // Phaser's top-only picking with the pixel callback: highest depth
    // (tie: later creation, drawn later) whose grid is opaque at the point.
    const pick = (x: number, y: number) => placed
      .filter(p => spritePixelOpaque(p.rows, (x - (p.gx - W / 2)) / 1.15, (y - (p.gy - H)) / 1.15))
      .sort((m, n) => n.depth - m.depth || n.creation - m.creation)[0]
    let visiblePoints = 0, wrong = 0
    for (let x = tile.sx - 60; x <= tile.sx + 60; x += 1) for (let y = tile.sy - 90; y <= tile.sy; y += 1) {
      const hit = pick(x, y)
      if (!hit) continue
      visiblePoints++
      // The pick must be the agent whose opaque pixel is actually drawn
      // on top at this point — recompute the visible owner directly.
      const owner = placed
        .filter(p => {
          const fx = (x - (p.gx - W / 2)) / 1.15, fy = (y - (p.gy - H)) / 1.15
          return fx >= 0 && fy >= 0 && fx < 48 && fy < 64 && p.rows[Math.floor(fy / 2)][Math.floor(fx / 2)] !== '.'
        })
        .sort((m, n) => n.depth - m.depth || n.creation - m.creation)[0]
      if (!owner || owner.a.id !== hit.a.id) wrong++
    }
    expect(visiblePoints).toBeGreaterThan(1000)
    expect(wrong).toBe(0)
    // Empty ground inside a frame's bounds selects nobody: scan the
    // front sprite's frame for a point no agent's grid covers — the old
    // bounds hit test selected the front agent there.
    const front = placed[placed.length - 1]
    let emptyInsideFrame = 0
    for (let x = front.gx - W / 2; x <= front.gx + W / 2; x += 1) for (let y = front.gy - H; y <= front.gy; y += 1) {
      if (!pick(x, y)) emptyInsideFrame++
    }
    expect(emptyInsideFrame).toBeGreaterThan(0)
  })

  it('the scene wires the pixel callback instead of the default bounds hit area', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'city', 'PhaserScene.ts'), 'utf8')
    expect(src).toMatch(/sprite\.setInteractive\(new Phaser\.Geom\.Rectangle\(0, 0, 48, 64\),/)
    expect(src).toMatch(/return spritePixelOpaque\(rows, x, y\)/)
    expect(src).not.toMatch(/sprite\.setInteractive\(\)/)
  })
})
