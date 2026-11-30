import { describe, it, expect } from 'vitest'
import { charPixels } from '../city/sprites'

// Regression: charPixels drew the head wrong in the non-front views.
// A bald agent grew a full head of hair when viewed from behind, and
// profile views drew both ears — one stacked above the nose, one
// floating detached behind the hair.
describe('sprite view rendering', () => {
  it('a bald agent shows skin, not hair, on the back of the head', () => {
    const rows = charPixels('up', 'idle', 'bald')
    // Rows 5-12 are the back of the head: skin, like the bald front view.
    for (let r = 5; r <= 12; r++) expect(rows[r].slice(8, 16)).toBe('SSSSSSSS')
    // The thin strip on top stays hair, so the head still reads as a head.
    expect(rows[0].slice(8, 16)).toBe('HHHHHHHH')
    expect(rows[1].slice(8, 16)).toBe('HHHHHHHH')
  })
  it('haired styles still show hair on the back of the head', () => {
    for (const style of ['short', 'bob', 'bun', 'long', 'ponytail', 'curly'] as const) {
      const rows = charPixels('up', 'idle', style)
      expect(rows.slice(5, 13).join('')).toContain('H')
    }
  })
  it('profile views draw no ears — front view still draws both', () => {
    for (const dir of ['left', 'right'] as const) {
      const rows = charPixels(dir, 'idle', 'short')
      // No skin pixel at either edge of row 9: the old code put an ear
      // above the nose column and a detached one behind the hair.
      expect(rows[9][7]).not.toBe('S')
      expect(rows[9][16]).not.toBe('S')
    }
    const front = charPixels('down', 'idle', 'short')
    expect(front[9][7]).toBe('S')
    expect(front[9][16]).toBe('S')
  })
  it('profile views keep their nose and eye', () => {
    const left = charPixels('left', 'idle', 'short')
    expect(left[9][9]).toBe('E')
    expect(left[10][7]).toBe('S')
    const right = charPixels('right', 'idle', 'short')
    expect(right[9][13]).toBe('E')
    expect(right[10][16]).toBe('S')
  })
  it('side hair hangs down the back of the head in profile views, never in front of the face', () => {
    // Facing left the face side is cols 6-7, facing right it is 16-17:
    // no hair pixel may sit there in rows 5-12, or it curtains the face.
    for (const style of ['long', 'ponytail', 'bob', 'curly'] as const) {
      for (const dir of ['left', 'right'] as const) {
        const rows = charPixels(dir, 'idle', style)
        const front = dir === 'left' ? [6, 7] : [16, 17]
        for (let r = 5; r <= 12; r++) for (const c of front) expect(rows[r][c]).not.toBe('H')
      }
    }
    // …but the back side still has hair: long hair down the back, and
    // the ponytail tied there — mirrored, not dropped, per direction.
    const longLeft = charPixels('left', 'idle', 'long')
    expect(longLeft.slice(5, 13).join('').includes('H')).toBe(true)
    expect(longLeft[8].slice(16, 18)).toBe('HH')
    const longRight = charPixels('right', 'idle', 'long')
    expect(longRight[8].slice(6, 8)).toBe('HH')
    const ponyRight = charPixels('right', 'idle', 'ponytail')
    expect(ponyRight[8].slice(6, 8)).toBe('HH')
    const ponyLeft = charPixels('left', 'idle', 'ponytail')
    expect(ponyLeft[8].slice(16, 18)).toBe('HH')
    // Front and back views are unchanged: both sides frame the face.
    const front = charPixels('down', 'idle', 'long')
    expect(front[8].slice(6, 8)).toBe('HH')
    expect(front[8].slice(16, 18)).toBe('HH')
  })
})
