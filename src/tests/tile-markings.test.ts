import { describe, it, expect } from 'vitest'
import { buildAllTextures, manifestKeys } from '../city/textures'

// Capturing Phaser.Scene stand-in: records every painted cell per
// texture key (pixelTexture paints 2px cells via fillRect(x*2, y*2)).
const capturingScene = () => {
  const textures = new Map<string, Map<string, number>>()
  const graphics = () => {
    const cells = new Map<string, number>()
    let style = 0
    return {
      fillStyle: (c: number) => { style = c },
      fillRect: (x: number, y: number, w: number, h: number) => {
        for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) cells.set(`${Math.floor(xx / 2)},${Math.floor(yy / 2)}`, style)
      },
      fillEllipse: () => undefined,
      generateTexture: (key: string) => { textures.set(key, cells) },
      destroy: () => undefined,
    }
  }
  return { textures, scene: { textures: { exists: (k: string) => textures.has(k) }, add: { graphics } } as any }
}

// The tile diamond the ground loop clips to: a cell outside it belongs
// to a neighbouring tile's diamond on screen.
const inDiamond = (x: number, y: number) => Math.abs(x - 15.5) / 16 + Math.abs(y - 7.5) / 8 <= 1
const YELLOW = 0xfacc15, WHITE = 0xf8fafc

describe('road markings stay inside their tile diamond', () => {
  // Regression: the centreline and crosswalk painters run after the
  // diamond-clipped ground loop and painted without the clip, so road
  // tiles carried opaque cells outside their diamond (10 yellow cells
  // on asphalt-x/-y, 20 on asphalt-cross, 58 white on crosswalk; every
  // other tile kind has none). Those cells land on neighbouring tiles
  // — the centreline's west-end cells paint over the previous tile's
  // dash gap — and the dash phase (6 on / 6 off, period 12) cannot
  // continue across tiles anyway: the iso step between tiles is 16
  // cells, which 12 does not divide, so a shared texture's dashes
  // merged at every boundary (composited dashes ran 10 cells long
  // instead of 6, with the gap filled by the next tile's stray cells).
  // Markings now clip to the diamond and the dash period is 16
  // (8 on / 8 off), which the 16-cell step divides, so dashes run
  // evenly across tile boundaries.
  const { textures, scene } = capturingScene()
  buildAllTextures(scene)

  it('no tile texture paints a cell outside its diamond', () => {
    for (const key of manifestKeys().filter(k => k.startsWith('tile-'))) {
      const cells = textures.get(key)!
      expect(cells, key).toBeDefined()
      for (const k of cells.keys()) {
        const [x, y] = k.split(',').map(Number)
        expect(inDiamond(x, y), `${key} cell (${x},${y}) outside diamond`).toBe(true)
      }
    }
  })

  it('east-west centreline dashes run 8 on / 8 off across tile boundaries', () => {
    const cells = textures.get('tile-asphalt-x')!
    // Composite a row of tiles in screen-cell space: tile i's origin
    // sits at (16i, 8i) (iso step +32/+16 px = 16/8 cells), drawn in
    // depth order. The centreline parameter is the screen-cell x.
    const screen = new Map<string, number>()
    for (let i = 0; i < 4; i++) for (const [k, c] of cells) {
      const [lx, ly] = k.split(',').map(Number)
      screen.set(`${16 * i + lx},${8 * i + ly}`, c)
    }
    const xs = [...new Set([...screen].filter(([, c]) => c === YELLOW).map(([k]) => Number(k.split(',')[0])))].sort((a, b) => a - b)
    expect(xs.length).toBeGreaterThan(0)
    const runs: Array<[number, number]> = []
    let start = xs[0], prev = xs[0]
    for (const x of xs.slice(1)) { if (x === prev + 1) { prev = x; continue } runs.push([start, prev]); start = x; prev = x }
    runs.push([start, prev])
    for (const [s, e] of runs) expect(e - s + 1, `dash ${s}-${e}`).toBe(8)
    for (let i = 1; i < runs.length; i++) expect(runs[i][0] - runs[i - 1][1] - 1, `gap before dash ${runs[i][0]}`).toBe(8)
  })

  it('north-south centreline dashes run 8 on / 8 off across tile boundaries', () => {
    const cells = textures.get('tile-asphalt-y')!
    // Tile j's origin sits at (-16j, 8j) (iso step -32/+16 px); the
    // centreline parameter increases as screen x decreases.
    const screen = new Map<string, number>()
    for (let j = 0; j < 4; j++) for (const [k, c] of cells) {
      const [lx, ly] = k.split(',').map(Number)
      screen.set(`${-16 * j + lx},${8 * j + ly}`, c)
    }
    const ss = [...new Set([...screen].filter(([, c]) => c === YELLOW).map(([k]) => -Number(k.split(',')[0])))].sort((a, b) => a - b)
    expect(ss.length).toBeGreaterThan(0)
    const runs: Array<[number, number]> = []
    let start = ss[0], prev = ss[0]
    for (const s of ss.slice(1)) { if (s === prev + 1) { prev = s; continue } runs.push([start, prev]); start = s; prev = s }
    runs.push([start, prev])
    for (const [s, e] of runs) expect(e - s + 1, `dash ${s}-${e}`).toBe(8)
    for (let i = 1; i < runs.length; i++) expect(runs[i][0] - runs[i - 1][1] - 1, `gap before dash ${runs[i][0]}`).toBe(8)
  })

  it('crosswalk bars still paint, inside the diamond', () => {
    const cells = textures.get('tile-crosswalk')!
    const whites = [...cells].filter(([, c]) => c === WHITE)
    expect(whites.length).toBeGreaterThan(20)
    for (const [k] of whites) {
      const [x, y] = k.split(',').map(Number)
      expect(inDiamond(x, y), `crosswalk cell (${x},${y})`).toBe(true)
    }
  })
})
