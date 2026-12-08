import { describe, it, expect } from 'vitest'
import { spritePixels } from '../city/sprites'
import { SimEngine } from '../simulation/engine'

// Regression: a city sprite's pixels are its role palette plus its
// list index (hair style, skin and hair colour, skirt — see
// spritePixels), and the textures are keyed by agent id with
// makeSpriteTextures skipping existing keys. ensureAgent returned
// early for any id it already held, so when restore() replaced
// engine.agents wholesale with a save whose Alice is a Chef (or
// whose agent order differs from the session's), the city kept
// drawing the pre-load sprite: Alice worked at the restaurant in a
// Software Developer's blue top while her registry avatar —
// rendered from the live role and index — wore the Chef's whites
// and hat, and the pixel hit test kept testing the captured
// pre-load agent's grid. The AgentObj now carries the role/index
// its textures were built from, ensureAgent regenerates the
// textures when either drifts, and the hit test reads the identity
// off the AgentObj instead of the captured agent.
//
// NOTE: PhaserScene.ts cannot be imported in node (Phaser needs
// window), so this checks the actual scene source, as
// camera-zoom-cursor.test.ts does, and verifies the identity
// invariant numerically through spritePixels. The e2e suite covers
// Phaser at runtime.
describe('sprite identity after load', () => {
  it('ensureAgent regenerates textures when role or index drifts', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'city', 'PhaserScene.ts'), 'utf8')
    const ensure = src.slice(src.indexOf('ensureAgent(id: string)'), src.indexOf('follow(id: string)'))
    // The drift check compares the stored identity against the live agent.
    expect(ensure).toMatch(/if \(existing\.role !== a\.role \|\| existing\.index !== index\)/)
    // Regeneration removes the old keys first (makeSpriteTextures skips
    // existing keys, so rebuilding without removal would keep the stale
    // pixels), rebuilds from the live agent, and clears the hit cache.
    expect(ensure).toMatch(/this\.textures\.remove\(key\)/)
    expect(ensure).toMatch(/this\.makeSpriteTextures\(a, index\)\s*\n\s*existing\.role = a\.role; existing\.index = index; existing\.hitRows\.clear\(\)/)
    // The early return must come after the drift check, not before it:
    // the old `if (this.agentObjs.has(id)) return` is gone.
    expect(ensure).not.toMatch(/if \(this\.agentObjs\.has\(id\)\) return/)
    // The hit test reads the AgentObj's identity, not the captured agent.
    expect(ensure).toMatch(/spritePixels\(o\.role, o\.facing, o\.frame, o\.index\)/)
    expect(ensure).not.toMatch(/spritePixels\(a\.role/)
  })

  it('role and index changes change the drawn sprite, so a stale texture is a different person', () => {
    const dev = spritePixels('Software Developer', 'down', 'idle', 0)
    const chef = spritePixels('Chef', 'down', 'idle', 0)
    // The Chef's hat is accessory pixels across rows 0-1; the
    // developer has hair there and a blue top against the Chef's whites.
    expect(chef.rows[0]).toContain('A')
    expect(dev.rows[0]).not.toContain('A')
    expect(chef.colors.T).not.toBe(dev.colors.T)
    // Index drives hair style, skin, hair colour and the skirt variant:
    // neighbouring indices draw observably different sprites.
    const i0 = spritePixels('Student', 'down', 'idle', 0)
    const i1 = spritePixels('Student', 'down', 'idle', 1)
    expect(i1.rows.join('')).not.toBe(i0.rows.join(''))
    const i3 = spritePixels('Student', 'down', 'idle', 3)
    expect(i3.rows.join('')).not.toBe(i0.rows.join(''))
  })

  it('restore can change the role and index the scene keys identity on', () => {
    // The premise of the drift check: a save whose Alice is a Chef,
    // restored over a session where she is a Software Developer at
    // index 0, changes both identity inputs under the same id.
    const live = new SimEngine(42)
    expect(live.agents[0].name).toBe('Alice')
    expect(live.agents[0].role).toBe('Software Developer')
    const acc = { v: 0 }
    for (let i = 0; i < 600; i++) live.step(1, acc)
    const save = JSON.parse(JSON.stringify(live.snapshot()))
    save.agents[0].role = 'Chef'
    save.agents.reverse()
    live.restore(save)
    const alice = live.agents.find(a => a.name === 'Alice')!
    expect(alice.role).toBe('Chef')
    expect(alice.workplace).toBe('restaurant')
    expect(live.agents.indexOf(alice)).toBe(23)
    // And the sprite the scene must draw for her is the Chef's, not
    // the developer sprite generated before the load.
    expect(spritePixels(alice.role, 'down', 'idle', live.agents.indexOf(alice)).rows[0]).toContain('A')
  })
})
