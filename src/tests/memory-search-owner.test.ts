import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

// Regression: the Memories view searched summaries only and its rows
// never named the memory's owner. tryPair's relationship summary
// names only the other party ("Relationship with Bob improved after
// talking at Neural Cafe."), so searching an agent's name missed
// exactly half of their own memories — every relationship row —
// while returning the partner's mirror rows, and a hit for "Alice"
// read "Relationship with Alice improved…" with no way to tell it
// was Bob's memory. The inspector's View Memories button compounded
// it: it switched views without setting the search, so it showed
// the whole city's memories (or a stale search) from Alice's panel.
// In a 6,000-minute probe every agent's name search missed half
// their owned memories (Alice 5 of 10, Bob 15 of 30).
//
// NOTE: App.tsx cannot be rendered in node (no DOM test env
// installed), so the view checks read its actual source, as
// add-agent-form.test.ts does for submitAdd; the engine check pins
// the summary shape that made the summary-only search wrong.
describe('memory search owner', () => {
  it('a relationship summary names the other party, not the owner', () => {
    const e = new SimEngine(42); const acc = { v: 0 }
    for (let i = 0; i < 6000; i++) e.step(1, acc)
    const rel = e.memories.filter(m => m.type === 'relationship')
    expect(rel.length).toBeGreaterThan(0)
    for (const m of rel) {
      const owner = e.agents.find(a => a.id === m.ownerId)!
      const other = e.agents.find(a => a.id === m.agentIds[0])!
      // The premise of the bug: summary-only search cannot find this
      // row by its owner's name, but finds it by the other party's.
      expect(m.summary).toContain(other.name)
      expect(m.summary).not.toContain(owner.name)
    }
  })

  it('the Memories view shows the owner and searches owner/participants', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const view = src.slice(src.indexOf('const memoryMatches'), src.indexOf("ui.view === 'Event Log'"))
    // Owner in the printed row, participants appended after it.
    expect(view).toContain('${agentName(m.ownerId)} — ${m.summary}')
    expect(view).toContain('${engine.relevanceWhy(m)} ${m.agentIds.map(agentName).join(\' \')}')
    expect(view).toContain('{agentName(m.ownerId)} — {m.summary}')
  })

  it('View Memories opens filtered to the inspected agent', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    // Filtered by owner id exactly, with the name as the search-box
    // label: name-only filtering matched mirror rows and, for Ian,
    // every memory mentioning Diana (see view-memories-owner.test.ts).
    expect(src).toContain("ui.set({ view: 'Memories', memorySearch: sel.name, memoryOwnerId: sel.id, ...closeDrawers() })")
  })
})
