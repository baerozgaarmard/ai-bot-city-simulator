import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { LOCATIONS } from '../simulation/map'

const drive = (e: SimEngine, minutes: number) => {
  const acc = { v: 0 }
  for (let i = 0; i < minutes; i++) e.step(1, acc)
}
const loc = (id: string) => LOCATIONS.find(l => l.id === id)!
const savedLoc = (id: string) => JSON.parse(JSON.stringify(loc(id)))

// restore() canonicalized a saved role spelling (' chef ' loads as
// 'Chef', with the Chef sprite and registry entry) but trusted the
// saved workplace verbatim, and the Working-target location check
// compares the target against that same workplace field. A
// hand-edited save therefore bypassed the check by forging both:
// Alice (Software Developer) restored with workplace 'park' and a
// Working target at Central Park kept the target, worked the shift
// there and banked its confidence — the phantom "Work at Central
// Park" the target-location repair exists to prevent, reached
// through the workplace it checks against. A forged workplace alone
// was just as permanent: a Chef restored with workplace 'office'
// worked at the Office Building for the rest of the session, the
// exact wrong-workplace behaviour addAgent's role lookup fixed for
// new agents. Live operation only ever assigns a workplace from the
// role (the seed table, or addAgent's WORKPLACE_BY_ROLE with an
// office fallback for unknown roles; Student is the one role the
// seed table gives two workplaces, park and cafe), so a saved
// workplace outside the role's set is normalized to the role's
// workplace the way the role spelling already is.
describe('restore() normalizes a saved workplace to the agent role', () => {
  const snapWith = (mutate: (snap: any) => void) => {
    const src = new SimEngine(42)
    drive(src, 100)
    const snap: any = src.snapshot()
    mutate(snap)
    return snap
  }

  it('a forged workplace cannot carry a Working target past the location check', () => {
    const snap = snapWith(s => {
      const a = s.agents[0] // Alice, Software Developer -> office
      a.workplace = 'park'
      a.state = 'Working'; a.goal = 'Work'; a.intention = 'Work'
      a.activity = 'Working at Central Park'; a.thought = 'Working at Central Park at Central Park.'
      a.pos = { ...loc('park').entrance }; a.dest = { ...loc('park').entrance }; a.path = []
      a.activityUntil = s.simMinutes + 30; a.cooldownUntil = 0; a.energy = 80; a.confidence = 50
      a._target = { loc: savedLoc('park'), state: 'Working', activity: 'Working at Central Park', durationMin: 90 }
    })
    const e = new SimEngine(7)
    e.restore(snap)
    const restored = e.agents[0]
    expect(restored.workplace).toBe('office')
    expect((restored as any)._target).toBeUndefined()
    expect(restored.state).toBe('Idle')
    drive(e, 40)
    expect(restored.recentActions).not.toContain('Work at Central Park')
  })

  it('a Chef restored with an office workplace works at the restaurant instead', () => {
    const snap = snapWith(s => {
      const bob = s.agents.find((x: any) => x.name === 'Bob')
      bob.role = ' chef '; bob.workplace = 'office'
      bob.state = 'Idle'; bob.goal = 'Settle in'; bob.intention = 'Find a routine'
      bob.activity = 'Deciding what to do next'; bob.thought = 'Deciding what to do next.'
      bob.pos = { ...loc('residential').entrance }; bob.dest = null; bob.path = []
      bob.activityUntil = 0; bob.cooldownUntil = 0; bob.energy = 100; bob.hunger = 0; bob.mood = 100
      bob._target = undefined
    })
    const e = new SimEngine(7)
    e.restore(snap)
    const bob = e.agents.find(x => x.name === 'Bob')!
    expect(bob.role).toBe('Chef')
    expect(bob.workplace).toBe('restaurant')
    drive(e, 150)
    expect(bob.recentActions).toContain('Work at Restaurant')
    expect(bob.recentActions).not.toContain('Work at Office Building')
  })

  it('an unknown role keeps only the office fallback workplace', () => {
    const e = new SimEngine(7)
    e.restore(snapWith(s => { s.agents[1].role = 'Astronaut'; s.agents[1].workplace = 'park' }))
    expect(e.agents[1].workplace).toBe('office')
  })

  it('a well-formed save keeps every workplace, including both Student workplaces', () => {
    const src = new SimEngine(42)
    drive(src, 3000)
    const snap: any = src.snapshot()
    const workplaces = snap.agents.map((x: any) => x.workplace)
    const e = new SimEngine(7)
    e.restore(snap)
    expect(e.agents.map(x => x.workplace)).toEqual(workplaces)
    expect(e.agents.find(x => x.name === 'Charlie')!.workplace).toBe('park')
    expect(e.agents.find(x => x.name === 'Yusuf')!.workplace).toBe('cafe')
  })
})
