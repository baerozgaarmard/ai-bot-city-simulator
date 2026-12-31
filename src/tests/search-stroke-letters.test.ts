import { describe, it, expect } from 'vitest'
import { matchesSearch } from '../App'

// Regression: the search fold mapped the common non-decomposing Latin
// letters (ø, ł, æ, œ, ß, đ, ð, þ, ı) to their plain spellings, but
// the rest of Europe's Latin alphabets were still missing — ħ
// (Maltese), ŋ and ŧ (Northern Sami), ə (Azerbaijani) and ĸ
// (Greenlandic) have no NFKD decomposition either, so an agent added
// as 'Ħamrun Əli' with role 'Ŋŧ Worker' could only be found by
// typing those letters exactly: searching 'hamrun' or 'nt worker'
// on a plain keyboard returned 'No agents match' over the visible
// row, measured in a browser probe at 1400x900, and the Event
// Console hid his join event the same way. The fold now maps them
// too, on both sides, so either spelling finds the row. Catalan's
// ela geminada is the same hole in punctuation form: 'Paral·lel'
// (or 'Paraŀlel', which NFKD turns into the same l + middle dot)
// was invisible to a 'parallel' search, so a middle dot between
// letters drops out of the fold — the spaced ' · ' row separator
// stays, so pasting a registry row still matches it.
describe('search folds stroke letters and the Catalan middle dot', () => {
  it('plain spelling finds a stroke-letter row, and vice versa', () => {
    const cases: Array<[string, string]> = [
      ['Ħamrun Probe Chef Walking', 'hamrun'],
      ['Əhməd Probe Chef Walking', 'ahmad'],
      ['Ŋŧ Worker Walking', 'nt'],
      ['ĸaŋa Probe Chef Walking', 'kana'],
      ['Paral·lel Probe Chef Walking', 'parallel'],
      ['Paraŀlel Probe Chef Walking', 'parallel'],
    ]
    for (const [row, q] of cases) {
      // The premise: NFKD + mark-stripping alone missed these.
      const oldFold = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      expect(oldFold(row)).not.toContain(q)
      expect(matchesSearch(row, q)).toBe(true)
      expect(matchesSearch(row, q.toUpperCase())).toBe(true)
    }
    // The special spelling still finds a plain row, and a genuinely
    // different name still matches nothing.
    expect(matchesSearch('Hamrun Probe Chef Walking', 'ħamrun')).toBe(true)
    expect(matchesSearch('Parallel Probe Chef Walking', 'paral·lel')).toBe(true)
    expect(matchesSearch('Ħamrun Probe Chef Walking', 'hamrun teacher')).toBe(false)
  })

  it('console and memory rows fold the same letters', () => {
    const event = '08:02 SYSTEM Ħamrun Probe Ħamrun Probe joined Smallville as Chef.'
    expect(matchesSearch(event, 'hamrun SYSTEM')).toBe(true)
    const memory = 'episodic tick 123 Əhməd Ħamrun Əhməd and Ħamrun talked at Central Park about their day.'
    expect(matchesSearch(memory, 'ahmad hamrun')).toBe(true)
    expect(matchesSearch(memory, 'ahmad bob')).toBe(false)
  })

  it('the spaced row separator still matches a pasted row', () => {
    expect(matchesSearch('Bob Chef · Walking', 'Chef ·')).toBe(true)
    expect(matchesSearch('Bob Chef · Walking', 'Bob Chef · Walking')).toBe(true)
  })
})
