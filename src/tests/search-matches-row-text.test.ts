import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

// Regression: the three search boxes matched only part of the text
// their rows display, so searching for words plainly on screen
// emptied the list. The Event Console row reads "[08:02] [MOVEMENT]
// Wendy: Wendy arrived at Bus Stop to commute." but the search
// matched the message alone — typing MOVEMENT (or the time) over 24
// MOVEMENT rows returned "No events match this search/filter."
// (measured in a browser probe at 1400x900). The registry row reads
// "Bob / Chef · Walking" but the agent search matched the name
// alone, so searching Chef found nobody. The Memories row leads
// with "[episodic] tick 123:" but the memory search matched
// summary/owner/participants alone, so searching episodic (or a
// tick) found nothing. Each search now matches the fields
// its row prints.
//
// NOTE: App.tsx cannot be rendered in node (no DOM test env
// installed), so the view checks read its actual source, as
// memory-search-owner.test.ts does; the engine check pins the
// premise that the displayed category/time/type are not in the
// text the searches used to match.
describe('search boxes match the text their rows display', () => {
  it('event category/time and memory type are not in the message/summary', () => {
    const e = new SimEngine(42); const acc = { v: 0 }
    for (let i = 0; i < 2000; i++) e.step(1, acc)
    expect(e.events.length).toBeGreaterThan(0)
    for (const ev of e.events) {
      expect(ev.message).not.toContain(ev.category)
      expect(ev.message).not.toContain(ev.time)
    }
    expect(e.memories.length).toBeGreaterThan(0)
    // Episodic summaries never say "episodic" (relationship ones
    // match their type only by accident of wording), and no summary
    // carries its tick, so neither was searchable.
    const episodic = e.memories.filter(m => m.type === 'episodic')
    expect(episodic.length).toBeGreaterThan(0)
    for (const m of episodic) expect(m.summary.toLowerCase()).not.toContain('episodic')
    for (const m of e.memories) expect(m.summary).not.toContain(`tick ${m.tick}`)
    // The registry premise: a role is not part of the agent's name.
    const bob = e.agents.find(a => a.name === 'Bob')!
    expect(bob.role).toBe('Chef')
    expect(bob.name.toLowerCase()).not.toContain('chef')
  })

  it('each search matches the fields its row prints', async () => {
    const fs = await import('node:fs'); const path = await import('node:path')
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8')
    // Registry row: name, role, state (and Paused).
    expect(src).toContain("matchesSearch(`${a.name} ${a.role} · ${a.state}${a.paused ? ' · Paused' : ''}`, ui.search)")
    // Console row: [time] [category] agentName: message.
    expect(src).toContain('matchesSearch(`[${e.time}] [${e.category}] ${e.agentName}: ${e.message}`, ui.consoleSearch)')
    // Memories row: [type] tick N: owner — summary — importance N.
    // Relevance: … (the tail is pinned in
    // memory-search-importance.test.ts), participants appended.
    expect(src).toContain('matchesSearch(`[${m.type}] tick ${m.tick}: ${agentName(m.ownerId)} — ${m.summary} — importance ${m.importance}. Relevance: ${engine.relevanceWhy(m)} ${m.agentIds.map(agentName).join(\' \')}`, ui.memorySearch)')
  })
})
