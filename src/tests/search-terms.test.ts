import { describe, it, expect } from 'vitest'
import { matchesSearch } from '../App'

// Regression: the three search boxes did one exact-substring match
// against each row's fields joined in display order, so the same
// words found a row or emptied the list depending on the order they
// were typed in. "Bob Chef" found Bob's "Bob / Chef · Walking"
// registry row, but "Chef Bob" and "Bob Walking" (the role sits
// between name and state in the joined text) returned "No agents
// match"; "MOVEMENT Bob" matched his Event Console rows but
// "Bob MOVEMENT" returned "No events match"; and a double space
// ("bob  chef") matched nothing at all — all measured in a browser
// probe at 1400x900. A search now matches when every word in it
// appears in the row, in any order, and a spaces-only search
// matches everything like an empty one.
describe('search matches every term, in any order', () => {
  it('registry row words match in any order and spacing', () => {
    const row = 'Bob Chef Walking'
    // The premise: the old exact-substring match missed these.
    expect(row.toLowerCase()).not.toContain('chef bob')
    expect(row.toLowerCase()).not.toContain('bob walking')
    expect(row.toLowerCase()).not.toContain('bob  chef')
    for (const q of ['Bob Chef', 'Chef Bob', 'Bob Walking', 'Walking Bob', 'bob  chef', ' Chef ', 'chef']) {
      expect(matchesSearch(row, q)).toBe(true)
    }
    expect(matchesSearch(row, 'Bob Teacher')).toBe(false)
    expect(matchesSearch(row, '   ')).toBe(true)
    expect(matchesSearch(row, '')).toBe(true)
  })

  it('console and memory row words match in any order', () => {
    const event = '08:02 MOVEMENT Bob Bob arrived at Bus Stop to commute.'
    expect(matchesSearch(event, 'Bob MOVEMENT')).toBe(true)
    expect(matchesSearch(event, 'arrived Bob')).toBe(true)
    expect(matchesSearch(event, 'Bob SOCIAL')).toBe(false)
    const memory = 'episodic tick 123 Alice Bob Alice and Bob talked at Central Park about their day.'
    expect(matchesSearch(memory, 'Alice episodic')).toBe(true)
    expect(matchesSearch(memory, 'tick Alice')).toBe(true)
    expect(matchesSearch(memory, 'Alice relationship')).toBe(false)
  })

  it('all three search boxes use the term match', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    expect(src).toContain('matchesSearch(`${a.name} ${a.role} · ${a.state}')
    expect(src).toContain('matchesSearch(`[${e.time}] [${e.category}] ${e.agentName}: ${e.message}`, ui.consoleSearch)')
    expect(src).toContain('matchesSearch(`[${m.type}] tick ${m.tick}:')
  })
})
