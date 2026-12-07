import { describe, it, expect } from 'vitest'
import { conversingFacing, tileSlotOffset, type Dir } from '../city/sprites'
import { SimEngine } from '../simulation/engine'

// Regression: a conversing agent kept the facing of its last walk
// step, because PhaserScene only changed facing while the agent was
// moving. Arrivals at the park/cafe entrances are mostly northbound
// walks, so the kept facing was usually 'up' — the back of the head:
// in a 30k-minute probe on three seeds, 83-86% of conversation
// pair-minutes had neither agent facing the other and 60-67% of
// conversing agent-minutes showed a back, so chats read as two
// agents bouncing back-to-back. A conversing agent now faces its
// partner (the one the engine's conv map names) by screen x.
const iso = (x: number, y: number) => ({ sx: 480 + (x - y) * 32, sy: 80 + (x + y) * 16 })

describe('conversing facing', () => {
  it('faces the partner by screen x, down when sharing a column', () => {
    expect(conversingFacing(100, 122)).toBe('right')
    expect(conversingFacing(122, 100)).toBe('left')
    expect(conversingFacing(100, 100)).toBe('down')
  })

  it('the engine names each conversing agent\'s partner, symmetrically', () => {
    const e = new SimEngine(42)
    const acc = { v: 0 }
    let sawConversation = false
    for (let m = 0; m < 5000 && !sawConversation; m++) {
      e.step(1, acc)
      for (const a of e.agents) {
        const partnerId = e.conversationPartner(a.id)
        if (a.state === 'Conversing') {
          sawConversation = true
          expect(partnerId, `${a.name} conversing`).not.toBeNull()
          expect(e.conversationPartner(partnerId!)).toBe(a.id)
        } else {
          expect(partnerId, `${a.name} not conversing`).toBeNull()
        }
      }
    }
    expect(sawConversation).toBe(true)
  })

  it('conversing agents face each other for a whole long run', () => {
    // Replicates PhaserScene's facing rules: movement sets facing
    // from the walk delta, a conversation overrides it toward the
    // partner. The old rules (no override) are tracked alongside to
    // prove the run really contains the back-to-back chats.
    const e = new SimEngine(42)
    const acc = { v: 0 }
    const prev = new Map<string, { x: number; y: number }>()
    const facing = new Map<string, Dir>()
    const oldFacing = new Map<string, Dir>()
    for (const a of e.agents) { prev.set(a.id, { x: a.pos.x, y: a.pos.y }); facing.set(a.id, 'down'); oldFacing.set(a.id, 'down') }
    let convMinutes = 0, oldBackMinutes = 0
    for (let m = 0; m < 30000; m++) {
      e.step(1, acc)
      const groups = new Map<string, string[]>()
      for (const a of e.agents) {
        if (a.path.length) continue
        const k = `${Math.round(a.pos.x)},${Math.round(a.pos.y)}`
        const g = groups.get(k) ?? []; g.push(a.id); groups.set(k, g)
      }
      const gxById = new Map<string, number>()
      for (const a of e.agents) {
        const group = groups.get(`${Math.round(a.pos.x)},${Math.round(a.pos.y)}`)
        const off = group && !a.path.length ? tileSlotOffset([...group].sort().indexOf(a.id), group.length) : { dx: 0, dy: 0 }
        gxById.set(a.id, iso(a.pos.x, a.pos.y).sx + off.dx)
      }
      for (const a of e.agents) {
        const p = prev.get(a.id)!
        const dx = a.pos.x - p.x, dy = a.pos.y - p.y
        if (Math.abs(dx) + Math.abs(dy) > 0.001) {
          const f: Dir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up')
          facing.set(a.id, f); oldFacing.set(a.id, f)
        }
        prev.set(a.id, { x: a.pos.x, y: a.pos.y })
        if (a.state === 'Conversing') {
          const partnerId = e.conversationPartner(a.id)
          const partnerGx = partnerId ? gxById.get(partnerId) : undefined
          if (partnerGx !== undefined) facing.set(a.id, conversingFacing(gxById.get(a.id)!, partnerGx))
        }
      }
      for (const a of e.agents) {
        if (a.state !== 'Conversing') continue
        const partnerId = e.conversationPartner(a.id)
        if (!partnerId) continue
        convMinutes++
        if (oldFacing.get(a.id) === 'up') oldBackMinutes++
        expect(facing.get(a.id), `${a.name} at minute ${m}`).toBe(conversingFacing(gxById.get(a.id)!, gxById.get(partnerId)!))
        expect(facing.get(a.id), `${a.name} at minute ${m}`).not.toBe('up')
      }
    }
    expect(convMinutes).toBeGreaterThan(1000)
    // The old movement-only facing really did show backs mid-chat.
    expect(oldBackMinutes).toBeGreaterThan(1000)
  }, 300000)

  it('the scene faces conversing agents at their partner', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'city', 'PhaserScene.ts'), 'utf8')
    expect(src).toMatch(/engine\.conversationPartner\(a\.id\)/)
    expect(src).toMatch(/o\.facing = conversingFacing\(gx, partnerGx\)/)
  })
})
