import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

// Regression: the inspector's View Memories button filtered by putting
// the agent's name in the Memories search box, and that search is a
// substring match over summary, owner and participants — so it never
// showed exactly the inspected agent's memories. Every conversation's
// mirror rows matched through the participant list (Alice's button
// showed Bob's copies alongside hers, each conversation twice), and
// for Ian it also matched Diana: "ian" is a substring of "Diana", so
// every memory of every conversation Diana had with anyone matched
// Ian's name search. In a 20,000-minute probe on seed 42 Ian owned 60
// of the 1,000 retained memories but his View Memories listed 168
// rows — 60 mirrors plus 48 Diana rows he took no part in. The button
// must filter by owner id exactly; the name stays in the search box
// only as the visible label of that filter, and typing a search by
// hand clears the owner filter back to plain substring search.
//
// NOTE: App.tsx cannot be rendered in node (no DOM test env
// installed), so the wiring checks read its actual source, as
// memory-search-owner.test.ts does; the engine check pins the data
// shape that made the name search wrong.
describe('View Memories filters by owner, not name substring', () => {
  it("Ian's name search matches Diana's memories; an owner filter does not", () => {
    const e = new SimEngine(42); const acc = { v: 0 }
    for (let i = 0; i < 20000; i++) e.step(1, acc)
    const name = (id: string) => e.agents.find(a => a.id === id)?.name ?? id
    const ian = e.agents.find(a => a.name === 'Ian')!
    const diana = e.agents.find(a => a.name === 'Diana')!
    const q = 'ian'
    const byName = e.memories.filter(m => m.summary.toLowerCase().includes(q) || name(m.ownerId).toLowerCase().includes(q) || m.agentIds.some(id => name(id).toLowerCase().includes(q)))
    const own = e.memories.filter(m => m.ownerId === ian.id)
    // The premise of the bug: the name search returns far more than
    // Ian's memories, including rows Diana owns from conversations
    // Ian was not part of.
    expect(own.length).toBeGreaterThan(0)
    expect(byName.length).toBeGreaterThan(own.length)
    expect(byName.some(m => m.ownerId === diana.id && !m.agentIds.includes(ian.id))).toBe(true)
    // The owner filter returns exactly his memories, and every one of
    // them still matches the name left in the search box (via the
    // owner-name term), so the two filters compose.
    const byOwner = e.memories.filter(m => m.ownerId === ian.id && (m.summary.toLowerCase().includes(q) || name(m.ownerId).toLowerCase().includes(q) || m.agentIds.some(id => name(id).toLowerCase().includes(q))))
    expect(byOwner.length).toBe(own.length)
  }, 60000)

  it('the button, filter, search box and load are wired to the owner id', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const app = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    const store = fs.readFileSync(path.join(process.cwd(), 'src', 'stores', 'store.ts'), 'utf8')
    expect(store).toContain('memoryOwnerId: string | null')
    expect(store).toContain('memoryOwnerId: null')
    // The button names the owner by id, not just by search text.
    expect(app).toContain("ui.set({ view: 'Memories', memorySearch: sel.name, memoryOwnerId: sel.id, ...closeDrawers() })")
    // The view applies the owner filter alongside the text search.
    const view = app.slice(app.indexOf("ui.view === 'Memories'"), app.indexOf("ui.view === 'Event Log'"))
    expect(view).toContain('(!ui.memoryOwnerId || m.ownerId === ui.memoryOwnerId)')
    // Typing a search by hand drops the owner filter.
    expect(view).toContain('ui.set({ memorySearch: e.target.value, memoryOwnerId: null })')
    // A load replaces the world, so a stale owner id must not filter
    // the loaded world's memories (same reset as memorySearch).
    const load = app.slice(app.indexOf('const doLoad'), app.indexOf('const doReset'))
    expect(load).toContain("memorySearch: '', memoryOwnerId: null")
  })
})
