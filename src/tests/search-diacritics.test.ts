import { describe, it, expect } from 'vitest'
import { matchesSearch } from '../App'

// Regression: the three search boxes folded case but not accents, so
// an agent added with an accented name or role could only be found by
// typing the accent exactly — searching "jose" or "cafe" over the
// registry row "José Probe / Café Owner" returned "No agents match"
// (and the Event Console hid his join event the same way), while
// "josé"/"café" found him, measured in a browser probe at 1400x900.
// Add Agent takes free-text name/occupation, and a plain keyboard
// search should not need the diacritic. Both sides now fold Latin
// combining marks (U+0300–U+036F) after NFD, so accented and
// unaccented spellings match each other either way round; marks
// outside that block (e.g. Devanagari vowel signs) are left alone,
// so names differing only by such a sign stay distinct.
describe('search folds accents', () => {
  it('unaccented query finds an accented row, and vice versa', () => {
    const row = 'José Probe Café Owner Walking'
    // The premise: the old case-only fold missed these.
    expect(row.toLowerCase()).not.toContain('jose')
    expect(row.toLowerCase()).not.toContain('cafe')
    for (const q of ['jose', 'JOSE', 'josé', 'cafe', 'café', 'jose cafe', 'cafe jose']) {
      expect(matchesSearch(row, q)).toBe(true)
    }
    // Decomposed spelling of the same name (e + combining acute).
    expect(matchesSearch(row, 'Jose\u0301')).toBe(true)
    expect(matchesSearch('Jose Probe Cafe Owner Walking', 'josé café')).toBe(true)
    expect(matchesSearch(row, 'jose teacher')).toBe(false)
  })

  it('console and memory rows fold accents too', () => {
    const event = '08:02 SYSTEM José Probe José Probe joined Smallville as Café Owner.'
    expect(matchesSearch(event, 'jose SYSTEM')).toBe(true)
    expect(matchesSearch(event, 'cafe jose')).toBe(true)
    const memory = 'episodic tick 123 Renée José Renée and José talked at Central Park about their day.'
    expect(matchesSearch(memory, 'renee jose')).toBe(true)
    expect(matchesSearch(memory, 'renee bob')).toBe(false)
  })

  it('non-Latin combining marks are not folded away', () => {
    // कि and का differ only by their vowel sign; stripping every
    // combining mark would collapse them into the same search text.
    expect(matchesSearch('किरण Chef Walking', 'किरण')).toBe(true)
    expect(matchesSearch('कारण Chef Walking', 'किरण')).toBe(false)
  })
})
