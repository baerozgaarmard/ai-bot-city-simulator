import { describe, it, expect } from 'vitest'
import { labelName } from '../city/sprites'

// Regression: the canvas label cap sliced by code point, so a
// grapheme made of several code points straddling the cap was cut
// in half — a flag emoji (two regional indicators) at the boundary
// rendered as one boxed regional-indicator letter, a ZWJ family
// emoji lost everyone after the first person, and a Devanagari
// syllable lost its vowel sign, measured in a browser probe at
// 1400x900 (16 A's + 🇮🇳 + BBBB labelled as 16 A's, a boxed "I"
// and an ellipsis, while the inspector printed the flag whole).
// The cap now counts grapheme clusters, so a cluster at the
// boundary is kept whole or dropped whole, never split.
describe('canvas label grapheme cap', () => {
  it('keeps a flag emoji whole at the cap', () => {
    expect(labelName('A'.repeat(16) + '🇮🇳BBBB')).toBe('A'.repeat(16) + '🇮🇳…')
    // 18 graphemes but 19 code points: under the cap, untouched.
    expect(labelName('A'.repeat(17) + '🇮🇳')).toBe('A'.repeat(17) + '🇮🇳')
  })

  it('keeps ZWJ sequences and combining syllables whole', () => {
    expect(labelName('A'.repeat(16) + '👨‍👩‍👧BBBB')).toBe('A'.repeat(16) + '👨‍👩‍👧…')
    expect(labelName('A'.repeat(16) + 'किBBBB')).toBe('A'.repeat(16) + 'कि…')
    expect(labelName('A'.repeat(17) + '👍🏽')).toBe('A'.repeat(17) + '👍🏽')
  })

  it('still caps ordinary long names at 18 characters', () => {
    expect(labelName('X'.repeat(80))).toBe('X'.repeat(17) + '…')
    expect(labelName('Alice')).toBe('Alice')
  })
})
