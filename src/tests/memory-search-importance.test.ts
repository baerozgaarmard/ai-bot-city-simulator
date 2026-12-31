import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { matchesSearch } from '../App'

// Regression: a Memories row ends "— importance 7. Relevance:
// Importance 7, tick 1746", but the memory search matched only
// type/tick/owner/participants/summary, so searching the words
// plainly on screen — "importance", "importance 7" (the way to
// filter to the episodic rows) or "relevance" — returned "No
// memories match this search." over 92 visible rows carrying
// exactly that text, measured in a browser probe at 1400x900.
// The other two searches match every field their rows print
// (search-matches-row-text.test.ts); this was the leftover tail
// of the memory row.
//
// NOTE: App.tsx cannot be rendered in node (no DOM test env
// installed), so the view check reads its actual source, as
// search-matches-row-text.test.ts does; the engine check pins
// the premise that neither word is in the text the search used
// to match, and that the row's tail is the relevanceWhy text.
describe('memory search matches the importance/relevance tail its rows print', () => {
  it('neither word is in the summary/type/owner text the search matched', () => {
    const e = new SimEngine(42); const acc = { v: 0 }
    for (let i = 0; i < 2000; i++) e.step(1, acc)
    expect(e.memories.length).toBeGreaterThan(0)
    expect(new Set(e.memories.map(m => m.importance))).toEqual(new Set([5, 7]))
    const nameOf = (id: string) => e.agents.find(a => a.id === id)!.name
    for (const m of e.memories) {
      const oldHaystack = `${m.type} tick ${m.tick} ${nameOf(m.ownerId)} ${m.agentIds.map(nameOf).join(' ')} ${m.summary}`.toLowerCase()
      expect(oldHaystack).not.toContain('importance')
      expect(oldHaystack).not.toContain('relevance')
      expect(e.relevanceWhy(m)).toBe(`Importance ${m.importance}, tick ${m.tick}`)
    }
    // The rendered row, tail included, is what the search must
    // match: "importance 7" finds an episodic row and not a
    // relationship row whose tick carries no 7.
    const row = (m: typeof e.memories[number]) => `[${m.type}] tick ${m.tick}: ${nameOf(m.ownerId)} — ${m.summary} — importance ${m.importance}. Relevance: ${e.relevanceWhy(m)}`
    const episodic = e.memories.find(m => m.importance === 7)!
    const relationship = e.memories.find(m => m.importance === 5 && !String(m.tick).includes('7'))!
    expect(matchesSearch(row(episodic), 'importance 7')).toBe(true)
    expect(matchesSearch(row(episodic), 'relevance')).toBe(true)
    expect(matchesSearch(row(relationship), 'importance 7')).toBe(false)
    expect(matchesSearch(row(relationship), 'importance 5')).toBe(true)
  })

  it('the memory search haystack includes the printed importance and relevance', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    expect(src).toContain('matchesSearch(`[${m.type}] tick ${m.tick}: ${agentName(m.ownerId)} — ${m.summary} — importance ${m.importance}. Relevance: ${engine.relevanceWhy(m)} ${m.agentIds.map(agentName).join(\' \')}`, ui.memorySearch)')
  })
})
