import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'
import { LOCATIONS } from '../simulation/map'

// Display-coherence sweep: the inspector, registry and city labels
// read state, activity, thought, goal, intention, dest and pos
// straight off the agent, so every tick those fields must agree with
// each other — an activity-state agent stands on its target's
// entrance with that entrance as its dest and a future window, a
// Walking agent's path ends at the entrance its activity names, an
// Idle agent holds a target only inside the post-conversation
// cooldown, a Conversing agent's partner is Conversing beside it,
// and relationship scores mirror exactly. The long-run sweeps check
// bounds and stuck states but never this cross-field agreement,
// which is the class the stale-display fixes (complete(), the
// conversation release, restore repairs) each closed one path at a
// time. Added in the 2026-12-09 run-4 bug hunt; it passed on the
// live paths and guards them against a future path forgetting.
describe('display coherence', () => {
  it('activity/thought/goal/dest/pos agree with state every tick', () => {
    const locName = (id: string) => LOCATIONS.find(l => l.id === id)!.name
    const entranceOf = (id: string) => LOCATIONS.find(l => l.id === id)!.entrance
    const problems: string[] = []
    for (const seed of [42, 777]) {
      const e = new SimEngine(seed)
      const acc = { v: 0 }
      for (let i = 0; i < 8000; i++) {
        e.step(1, acc)
        for (const a of e.agents) {
          const t: any = (a as any)._target
          const at = (id: string) => Math.round(a.pos.x) === entranceOf(id).x && Math.round(a.pos.y) === entranceOf(id).y
          const bad = (msg: string) => { if (problems.length < 30) problems.push(`seed ${seed} t${e.simMinutes} ${a.name} ${a.state}: ${msg} (activity=${a.activity} thought=${a.thought} goal=${a.goal} intention=${a.intention} dest=${JSON.stringify(a.dest)} pos=${a.pos.x},${a.pos.y} target=${t ? t.state + '@' + t.loc.id : 'none'} until=${a.activityUntil} cd=${a.cooldownUntil})`) }
          if (a.state === 'Working') {
            if (!at(a.workplace)) bad('working not at workplace')
            if (a.activity !== `Working at ${locName(a.workplace)}`) bad('working activity mismatch')
            if (a.goal !== 'Work' || a.intention !== 'Work') bad('working goal mismatch')
          }
          if (a.state === 'Eating' && !(at('restaurant') || at('cafe'))) bad('eating not at eatery')
          if (a.state === 'Resting' && !at('residential')) bad('resting not at home')
          if (a.state === 'Sleeping' && !at('residential')) bad('sleeping not at home')
          if (a.state === 'Shopping' && !at('shop')) bad('shopping not at shop')
          if (a.state === 'Commuting' && !at('bus')) bad('commuting not at bus')
          if (a.state === 'Socializing' && !(at('park') || at('cafe'))) bad('socializing not at park/cafe')
          if (a.state === 'Conversing') {
            if (!(at('park') || at('cafe'))) bad('conversing not at park/cafe')
            if (a.activity !== 'Socializing') bad('conversing activity not Socializing')
            const p = e.conversationPartner(a.id)
            if (!p) bad('conversing no partner')
            else {
              const other = e.agents.find(x => x.id === p)!
              if (other.state !== 'Conversing') bad('partner not conversing')
              if (Math.round(other.pos.x) !== Math.round(a.pos.x) || Math.round(other.pos.y) !== Math.round(a.pos.y)) bad('partner elsewhere')
            }
          }
          if (a.state === 'Walking') {
            if (!a.dest) bad('walking no dest')
            else {
              const loc = LOCATIONS.find(l => l.entrance.x === a.dest!.x && l.entrance.y === a.dest!.y)
              if (!loc) bad('walking dest not an entrance')
              else if (a.activity !== `Walking to ${loc.name}`) bad('walking activity mismatch')
              const last = a.path[a.path.length - 1]
              if (!last || last.x !== a.dest.x || last.y !== a.dest.y) bad('path does not end at dest')
            }
            if (!t) bad('walking no target')
            else if (t.loc.entrance.x !== a.dest?.x || t.loc.entrance.y !== a.dest?.y) bad('target entrance != dest')
          }
          if (a.state === 'Idle') {
            if (t) {
              if (t.state !== 'Socializing') bad('idle holds non-socializing target')
              if (!(a.cooldownUntil > e.simMinutes)) bad('idle+target without live cooldown')
              if (a.activity !== 'Finished conversation') bad('idle+target activity mismatch')
            } else {
              if (a.goal !== 'Settle in') bad('idle no-target goal not Settle in')
              if (!['Deciding what to do next', 'Finished conversation', 'Reset', 'Arriving'].includes(a.activity)) bad('idle no-target activity odd')
            }
          }
          if (['Working', 'Eating', 'Resting', 'Sleeping', 'Socializing', 'Shopping', 'Commuting'].includes(a.state)) {
            if (!t) bad('activity state no target')
            else if (!a.dest || a.dest.x !== t.loc.entrance.x || a.dest.y !== t.loc.entrance.y) bad('activity dest != target entrance')
            if (!(a.activityUntil > e.simMinutes)) bad('activity window not future')
          }
          for (const [rid, v] of Object.entries(a.relationships)) {
            const other = e.agents.find(x => x.id === rid)
            if (!other) bad(`relationship to ghost ${rid}`)
            else if (other.relationships[a.id] !== v) bad(`relationship asymmetric with ${other.name}: ${v} vs ${other.relationships[a.id]}`)
          }
        }
      }
    }
    expect(problems).toEqual([])
  }, 300000)
})
