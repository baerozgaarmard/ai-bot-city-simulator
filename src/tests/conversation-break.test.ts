import { describe, it, expect } from 'vitest'
import { SimEngine } from '../simulation/engine'

// How long does any agent stay Idle with a non-'Settle in' goal? By design
// the post-conversation break is a 5-minute cooldown, so the streak should
// never exceed ~5 sampled minutes. Guards the resume/complete paths in
// step(): a longer streak means the agent neither resumed its outing nor
// completed it.
describe('post-conversation break', () => {
  it('no agent sits Idle with a stale goal for more than the 5-minute break', () => {
    const worst: Array<{ seed: number; name: string; streak: number; from: number; to: number; target: string; activityUntil: number; cooldownUntil: number }> = []
    for (const seed of [42, 777, 20261028, 123, 7, 1, 99]) {
      const e = new SimEngine(seed)
      const acc = { v: 0 }
      const streak = new Map<string, { n: number; from: number; target: string; activityUntil: number; cooldownUntil: number }>()
      for (let i = 0; i < 30000; i++) {
        e.step(1, acc)
        for (const a of e.agents) {
          if (a.state === 'Idle' && a.goal !== 'Settle in') {
            const prev = streak.get(a.id)
            if (prev) prev.n++
            else streak.set(a.id, { n: 1, from: e.simMinutes, target: (a as any)._target?.state ?? 'none', activityUntil: a.activityUntil, cooldownUntil: a.cooldownUntil })
          } else {
            const prev = streak.get(a.id)
            if (prev) {
              worst.push({ seed, name: a.name, streak: prev.n, from: prev.from, to: e.simMinutes, target: prev.target, activityUntil: prev.activityUntil, cooldownUntil: prev.cooldownUntil })
              streak.delete(a.id)
            }
          }
        }
      }
      for (const [id, s] of streak) {
        const a = e.agents.find(x => x.id === id)!
        worst.push({ seed, name: a.name, streak: s.n, from: s.from, to: e.simMinutes, target: s.target, activityUntil: s.activityUntil, cooldownUntil: s.cooldownUntil })
      }
    }
    worst.sort((x, y) => y.streak - x.streak)
    console.log('worst idle-goal streaks:', JSON.stringify(worst.slice(0, 10), null, 2))
    expect(worst.filter(w => w.streak > 6)).toEqual([])
  }, 300000)
})
