import { describe, it, expect } from 'vitest'
import { charPixels, applyAccessory, HAIR_STYLES, type Dir, type Frame } from '../city/sprites'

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
  it('a bald agent shows skin, not hair, on the back of the head in profile views', () => {
    // Regression: the profile branches filled the back of the head
    // with hair for every style, so a bald agent — skin across rows
    // 5-12 in the front and back views — grew a 16-pixel hair slab
    // there whenever it faced sideways. Diana, Kayla and Rosa render
    // bald and walk ±x in profile constantly, so they gained hair
    // every time they turned side-on. The profile back fill now
    // carries the same bald guard the 'up' view already had.
    for (const dir of ['left', 'right'] as const) {
      const rows = charPixels(dir, 'idle', 'bald')
      // No hair anywhere on the head block, and the back columns the
      // old fill painted are skin (row 9 keeps its eye, so the slice
      // is not uniformly skin).
      expect(rows.slice(5, 13).join('')).not.toContain('H')
      const back = dir === 'left' ? [14, 16] : [8, 10]
      for (let r = 5; r <= 12; r++) expect(rows[r].slice(back[0], back[1]), `${dir} row ${r}`).toBe('SS')
      // The thin strip on top stays hair, like the other views.
      expect(rows[0].slice(8, 16)).toBe('HHHHHHHH')
      expect(rows[1].slice(8, 16)).toBe('HHHHHHHH')
      // The profile face survives: eye and nose on the facing side.
      if (dir === 'left') { expect(rows[9][9]).toBe('E'); expect(rows[10][7]).toBe('S') }
      else { expect(rows[9][13]).toBe('E'); expect(rows[10][16]).toBe('S') }
      // A cap or hat does not bring the slab back.
      for (const kind of ['cap', 'hat'] as const) {
        const acc = applyAccessory(rows, kind, dir)
        expect(acc.slice(5, 13).join('')).not.toContain('H')
      }
    }
    // Haired styles keep their back-of-head hair in profile: the
    // guard is bald-only, not a removal of the fill.
    const shortLeft = charPixels('left', 'idle', 'short')
    for (let r = 5; r <= 12; r++) expect(shortLeft[r].slice(14, 16)).toBe('HH')
    const shortRight = charPixels('right', 'idle', 'short')
    for (let r = 5; r <= 12; r++) expect(shortRight[r].slice(8, 10)).toBe('HH')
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
  it('every hair style connects to the head — no floating hair', () => {
    // Regression: three hair fills stopped short of the head block
    // (rows 5-12, cols 8-15) and floated detached from it. Bald
    // filled only the rows 0-1 strip, leaving rows 2-4 transparent —
    // a strip hovering 3px above a sliced-off face in every
    // direction (Diana, Kayla and Rosa render bald, in the city and
    // in their registry thumbnails). Curly stopped at row 3 with
    // only side pixels on row 4, hanging the whole mass over a
    // transparent row. Bob's side columns sat at cols 6/17 behind a
    // transparent column, bridged only by the row-9 ears in front
    // view and floating outright from behind and in profile. Every
    // non-transparent head pixel must now be 4-connected to the
    // head block, for every style, direction and frame.
    const dirs: Dir[] = ['down', 'up', 'left', 'right']
    const frames: Frame[] = ['idle', 'idleB', 'walkA', 'walkB']
    for (const style of HAIR_STYLES) for (const dir of dirs) for (const frame of frames) {
      const rows = charPixels(dir, frame, style)
      const seen = new Set<string>(); const q: Array<[number, number]> = []
      for (let c = 8; c <= 15; c++) if (rows[12][c] !== '.') { q.push([12, c]); seen.add(`12,${c}`) }
      while (q.length) {
        const [r, c] = q.shift()!
        for (const [nr, nc] of [[r + 1, c], [r - 1, c], [r, c + 1], [r, c - 1]] as const) {
          if (nr < 0 || nr > 12 || nc < 0 || nc > 23 || rows[nr][nc] === '.') continue
          const k = `${nr},${nc}`
          if (!seen.has(k)) { seen.add(k); q.push([nr, nc]) }
        }
      }
      const detached: string[] = []
      for (let r = 0; r <= 12; r++) for (let c = 0; c < 24; c++) if (rows[r][c] !== '.' && !seen.has(`${r},${c}`)) detached.push(`${r},${c}=${rows[r][c]}`)
      expect(detached, `${style}/${dir}/${frame} detached head pixels`).toEqual([])
    }
    // The three repaired fills, pinned directly: bald rows 2-4 are
    // scalp skin under the strip, curly has a row-4 hairline, and
    // bob's side hair meets the face (cols 6-7 / 16-17) while still
    // ending at row 11, short of long hair's row 14.
    const bald = charPixels('down', 'idle', 'bald')
    for (let r = 2; r <= 4; r++) expect(bald[r].slice(8, 16)).toBe('SSSSSSSS')
    const curly = charPixels('down', 'idle', 'curly')
    expect(curly[4].slice(8, 16)).toBe('HHHHHHHH')
    const bob = charPixels('down', 'idle', 'bob')
    expect(bob[8].slice(6, 8)).toBe('HH')
    expect(bob[8].slice(16, 18)).toBe('HH')
    expect(bob[12][6]).toBe('.')
    expect(bob[12][17]).toBe('.')
  })
  it('a cap brim touches the head in profile views — no floating brim', () => {
    // Regression: the profile brims sat at cols 18-19 (right) and 4-5
    // (left), separated from the hair by a transparent column for
    // every hair style except curly (whose hair reaches col 17 / 6).
    // Ian the Bus Driver (bob), Leo the Security Guard and Sam the
    // Courier (long) therefore rendered with a two-pixel brim hovering
    // detached beside the head whenever they faced sideways. Every
    // accessory pixel must be 4-connected to the head block, for
    // every style, direction and frame.
    const dirs: Dir[] = ['down', 'up', 'left', 'right']
    const frames: Frame[] = ['idle', 'idleB', 'walkA', 'walkB']
    for (const style of HAIR_STYLES) for (const dir of dirs) for (const frame of frames) {
      const rows = applyAccessory(charPixels(dir, frame, style), 'cap', dir)
      const seen = new Set<string>(); const q: Array<[number, number]> = []
      for (let c = 8; c <= 15; c++) if (rows[12][c] !== '.') { q.push([12, c]); seen.add(`12,${c}`) }
      while (q.length) {
        const [r, c] = q.shift()!
        for (const [nr, nc] of [[r + 1, c], [r - 1, c], [r, c + 1], [r, c - 1]] as const) {
          if (nr < 0 || nr > 12 || nc < 0 || nc > 23 || rows[nr][nc] === '.') continue
          const k = `${nr},${nc}`
          if (!seen.has(k)) { seen.add(k); q.push([nr, nc]) }
        }
      }
      const detached: string[] = []
      for (let r = 0; r <= 12; r++) for (let c = 0; c < 24; c++) if (rows[r][c] !== '.' && !seen.has(`${r},${c}`)) detached.push(`${r},${c}=${rows[r][c]}`)
      expect(detached, `${style}/${dir}/${frame} detached cap pixels`).toEqual([])
    }
    // The brim sits in the columns directly against the head block,
    // on the face side only.
    const right = applyAccessory(charPixels('right', 'idle', 'bob'), 'cap', 'right')
    expect(right[1].slice(16, 18)).toBe('AA')
    expect(right[1][18]).toBe('.')
    expect(right[1][19]).toBe('.')
    const left = applyAccessory(charPixels('left', 'idle', 'bob'), 'cap', 'left')
    expect(left[1].slice(6, 8)).toBe('AA')
    expect(left[1][4]).toBe('.')
    expect(left[1][5]).toBe('.')
  })
})
