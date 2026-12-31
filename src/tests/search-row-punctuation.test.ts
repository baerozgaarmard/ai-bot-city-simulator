import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { matchesSearch } from '../App'

// Regression: the three searches matched every field their rows
// print, but not the separator punctuation between the fields, so
// the exact text on screen was unsearchable — pasting a registry
// row ("Bob Chef · Walking"), a console row ("[08:02] [MOVEMENT]
// Wendy: …") or a Memories row ("[episodic] tick 1746: Alice — …
// — importance 7. Relevance: …") into its own search box emptied
// the list over the row just copied, and even typing the bracketed
// category/type as displayed ("[MOVEMENT]", "[episodic]") or
// "Chef ·" found nothing. The haystacks now mirror the printed
// punctuation; bare-word searches keep working, since every term
// is still a substring match.
//
// NOTE: App.tsx cannot be rendered in node (no DOM test env
// installed), so the view check reads its actual source, as
// search-matches-row-text.test.ts does; the engine check pins the
// premise that the punctuation is not in the old haystacks and
// that a copied row matches itself.
describe('searches match the separator punctuation their rows print', () => {
  it('a copied row does not match the old punctuation-free haystack', () => {
    const e = new SimEngine(42); const acc = { v: 0 }
    for (let i = 0; i < 2000; i++) e.step(1, acc)
    const bob = e.agents.find(a => a.name === 'Bob')!
    const registryRow = `${bob.name} ${bob.role} · ${bob.state}`
    expect(matchesSearch(`${bob.name} ${bob.role} ${bob.state}`, registryRow)).toBe(false)
    expect(matchesSearch(registryRow, registryRow)).toBe(true)
    expect(matchesSearch(registryRow, `${bob.role} ·`)).toBe(true)

    const ev = e.events[0]
    const consoleRow = `[${ev.time}] [${ev.category}] ${ev.agentName}: ${ev.message}`
    expect(matchesSearch(`${ev.time} ${ev.category} ${ev.agentName} ${ev.message}`, consoleRow)).toBe(false)
    expect(matchesSearch(`${ev.time} ${ev.category} ${ev.agentName} ${ev.message}`, `[${ev.category}]`)).toBe(false)
    expect(matchesSearch(consoleRow, consoleRow)).toBe(true)
    expect(matchesSearch(consoleRow, `[${ev.category}]`)).toBe(true)

    const nameOf = (id: string) => e.agents.find(a => a.id === id)!.name
    const m = e.memories[0]
    const memoryRow = `[${m.type}] tick ${m.tick}: ${nameOf(m.ownerId)} — ${m.summary} — importance ${m.importance}. Relevance: ${e.relevanceWhy(m)}`
    const oldHaystack = `${m.type} tick ${m.tick} ${nameOf(m.ownerId)} ${m.agentIds.map(nameOf).join(' ')} ${m.summary} importance ${m.importance} relevance ${e.relevanceWhy(m)}`
    expect(matchesSearch(oldHaystack, memoryRow)).toBe(false)
    expect(matchesSearch(oldHaystack, `[${m.type}]`)).toBe(false)
    expect(matchesSearch(memoryRow, memoryRow)).toBe(true)
    expect(matchesSearch(memoryRow, `[${m.type}]`)).toBe(true)
    // Bare words still narrow: a copied row from another agent
    // does not match this one.
    expect(matchesSearch(registryRow, 'Bob Chef · Sleeping')).toBe(bob.state === 'Sleeping')
  })

  it('each haystack mirrors the punctuation its row prints', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    expect(src).toContain("matchesSearch(`${a.name} ${a.role} · ${a.state}${a.paused ? ' · Paused' : ''}`, ui.search)")
    expect(src).toContain('matchesSearch(`[${e.time}] [${e.category}] ${e.agentName}: ${e.message}`, ui.consoleSearch)')
    expect(src).toContain('matchesSearch(`[${m.type}] tick ${m.tick}: ${agentName(m.ownerId)} — ${m.summary} — importance ${m.importance}. Relevance: ${engine.relevanceWhy(m)} ${m.agentIds.map(agentName).join(\' \')}`, ui.memorySearch)')
  })
})
