import { describe, it, expect } from 'vitest'
import { matchesSearch } from '../App'

// Regression: the search fold stripped accents that NFD decomposes
// (é -> e), but letters with no decomposition kept their special
// form, so an agent added as 'Søren' or 'Łukasz' could only be found
// by typing ø/ł exactly — searching 'soren' or 'lukasz' on a plain
// keyboard returned 'No agents match' over the visible row, and the
// Event Console hid the join event the same way, measured in an
// engine probe of the fold. The fold now also maps the common
// non-decomposing Latin letters (ø, ł, æ, œ, ß, đ, ð, þ, ı) to their
// plain spellings, on both sides, so either spelling finds the row.
describe('search folds non-decomposing letters', () => {
  it('plain spelling finds a special-letter row, and vice versa', () => {
    const cases: Array<[string, string]> = [
      ['Søren Probe Chef Walking', 'soren'],
      ['Łukasz Probe Chef Walking', 'lukasz'],
      ['Æthel Probe Chef Walking', 'aethel'],
      ['Œuvre Probe Chef Walking', 'oeuvre'],
      ['Straße Probe Chef Walking', 'strasse'],
      ['Đorđe Probe Chef Walking', 'dorde'],
      ['Þór Probe Chef Walking', 'thor'],
      ['Işık Probe Chef Walking', 'isik'],
    ]
    for (const [row, q] of cases) {
      // The premise: NFD + mark-stripping alone missed these.
      const oldFold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      expect(oldFold(row)).not.toContain(q)
      expect(matchesSearch(row, q)).toBe(true)
      expect(matchesSearch(row, q.toUpperCase())).toBe(true)
    }
    // The special spelling still finds a plain row, and a genuinely
    // different name still matches nothing.
    expect(matchesSearch('Soren Probe Chef Walking', 'søren')).toBe(true)
    expect(matchesSearch('Søren Probe Chef Walking', 'soren teacher')).toBe(false)
  })

  it('console and memory rows fold the same letters', () => {
    const event = '08:02 SYSTEM Søren Probe Søren Probe joined Smallville as Chef.'
    expect(matchesSearch(event, 'soren SYSTEM')).toBe(true)
    const memory = 'episodic tick 123 Łukasz Søren Łukasz and Søren talked at Central Park about their day.'
    expect(matchesSearch(memory, 'lukasz soren')).toBe(true)
    expect(matchesSearch(memory, 'lukasz bob')).toBe(false)
  })
})
