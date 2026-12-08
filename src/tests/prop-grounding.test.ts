import { describe, it, expect } from 'vitest'
import { buildAllTextures } from '../city/textures'

// Capturing Phaser.Scene stand-in: records every painted cell and the
// texture size per key (pixelTexture paints 2px cells via
// fillRect(x*2, y*2), so cell coords are px/2).
const capturingScene = () => {
  const textures = new Map<string, { cells: Set<string>; rows: number }>()
  const graphics = () => {
    const cells = new Set<string>()
    return {
      fillStyle: () => undefined,
      fillRect: (x: number, y: number, w: number, h: number) => {
        for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) cells.add(`${Math.floor(xx / 2)},${Math.floor(yy / 2)}`)
      },
      fillEllipse: () => undefined,
      generateTexture: (key: string, _w: number, h: number) => { textures.set(key, { cells, rows: h / 2 }) },
      destroy: () => undefined,
    }
  }
  return { textures, scene: { textures: { exists: (k: string) => textures.has(k) }, add: { graphics } } as any }
}

// 4-connected components of a texture's painted cells.
const components = (cells: Set<string>) => {
  const seen = new Set<string>(); const comps: string[][] = []
  for (const k of cells) {
    if (seen.has(k)) continue
    const comp: string[] = []; const q = [k]; seen.add(k)
    while (q.length) {
      const c = q.pop()!; comp.push(c)
      const [x, y] = c.split(',').map(Number)
      for (const nb of [`${x + 1},${y}`, `${x - 1},${y}`, `${x},${y + 1}`, `${x},${y - 1}`]) if (cells.has(nb) && !seen.has(nb)) { seen.add(nb); q.push(nb) }
    }
    comps.push(comp)
  }
  return comps
}

describe('ground props and trees sit on their tiles', () => {
  // Regression: PhaserScene places every prop and tree by its
  // texture's bottom edge (img origin 0.5,1), so a texture's lowest
  // painted row is its ground contact. Bench, flowerbed and
  // cafe-table were painted in the top half of their 28-row
  // textures (lowest rows 13, 12 and 13), putting their feet
  // 28-30px above the placement point — the bench legs sat 22px
  // above their tile's centre, past the diamond's top vertex, so
  // the props floated over the tile behind the one they belong to.
  // Their parts were detached too: the bench backrest hung a row
  // above its seat with no posts, the cafe chairs ended two rows
  // above the table leg's foot, the planter flowers floated two
  // rows above the box with no stems, and the oak/blossom/maple/
  // willow canopies ended rows above their trunks (the trunk was a
  // separate 24-cell component in each). Props and trees are now
  // painted down to the last row with their parts connected.
  const { textures, scene } = capturingScene()
  buildAllTextures(scene)

  it('every ground prop and tree paints its last row (no floating feet)', () => {
    const grounded = [...textures.keys()].filter(k => k.startsWith('prop-') || k.startsWith('tree-'))
    expect(grounded.length).toBeGreaterThan(0)
    for (const key of grounded) {
      const { cells, rows } = textures.get(key)!
      const maxY = Math.max(...[...cells].map(k => Number(k.split(',')[1])))
      expect(maxY, `${key} lowest painted row`).toBe(rows - 1)
    }
  })

  it('bench, planter and every tree are one connected piece', () => {
    for (const key of ['prop-bench', 'prop-planter', ...[...textures.keys()].filter(k => k.startsWith('tree-'))]) {
      const comps = components(textures.get(key)!.cells)
      expect(comps.length, `${key} components`).toBe(1)
    }
  })

  it('cafe-table chairs stand on the ground beside the table', () => {
    const { cells, rows } = textures.get('prop-cafe-table')!
    const comps = components(cells)
    expect(comps.length).toBe(3) // table + two chairs
    for (const comp of comps) {
      const maxY = Math.max(...comp.map(k => Number(k.split(',')[1])))
      expect(maxY, 'each piece reaches the ground row').toBe(rows - 1)
    }
  })
})
