import { create } from 'zustand'
import { engine } from '../simulation/engine'
import type { Agent } from '../simulation/types'

interface UIState {
  tick: number; rev: number; selectedId: string | null; view: string; paused: boolean; speed: number
  showStateLabels: boolean; showPaths: boolean; showLocationLabels: boolean; consoleDensity: 'low' | 'normal' | 'high'; leftCollapsed: boolean; rightCollapsed: boolean; consoleCollapsed: boolean
  search: string; roleFilter: string; stateFilter: string; consoleSearch: string; consoleCategory: string; memorySearch: string
  // Exact owner filter for the Memories view, set by the inspector's
  // View Memories button. The button used to filter by putting the
  // agent's name in memorySearch alone, but that search is a
  // substring match over summary, owner and participants — so it
  // returned every conversation's mirror rows too, and for Ian every
  // memory mentioning Diana ("ian" is a substring of "Diana"): 168
  // rows listed for the 60 memories Ian owned after 20,000 minutes.
  // The name stays in the search box as the filter's visible label;
  // typing a search by hand clears this back to substring search.
  memoryOwnerId: string | null
  // Ids of events the user cleared from the log that engine.events
  // still retains because a live memory links to them (clearEvents
  // spares those, or every memory's sourceEventId dangles). The
  // console and Event Log hide these ids; events logged after the
  // clear are not in the set and show normally.
  clearedEvents: Set<string>
  set: (p: Partial<UIState>) => void; sync: () => void; select: (id: string | null) => void
}
// Narrow screens start with panels collapsed so the city gets the
// viewport. The threshold is lg (1024), where the panels stop being
// overlay drawers and become in-flow columns (see App.tsx): at 768px
// both panels open by default left the city a 104px sliver
// (768 - 56 nav - 288 registry - 320 inspector), and on a phone
// opening either in-flow panel squeezed the city pane to 0px and
// killed the Phaser loop. Below lg the drawers overlay the city, so
// starting collapsed gives the fitted district the whole pane.
export const narrowAtLoad = () => typeof window !== 'undefined' && window.innerWidth < 1024
export const useUI = create<UIState>((set) => ({
  // rev: a monotonically increasing revision bumped by every sync().
  // sync() used to set only tick: engine.tick, so a UI action that
  // mutates engine state without advancing the clock (Add Agent, Reset
  // Agent, Clear event log) left tick unchanged — and the memos below
  // key on ui.tick, so they kept serving the stale list until the next
  // sim minute ticked over. A newly added agent was invisible in the
  // registry for 2-5s (longer on a slow frame loop), looking like the
  // add had silently failed. rev changes on every sync, so the memos
  // recompute after any action that calls sync().
  // The initial selection names the first agent, the one the
  // inspector opens on: selectedId used to start null and
  // selectedAgent() fell back to agents[0] for the inspector only,
  // while the registry highlight, the city selection ring and path
  // visualization all read ui.selectedId directly — so Alice was
  // inspected but highlighted nowhere, ringless in the city, and
  // pathless with Path visualization on, until the user clicked her
  // registry row for no apparent reason.
  tick: 0, rev: 0, selectedId: engine.agents[0]?.id ?? null, view: 'City', paused: false, speed: 1,
  showStateLabels: true, showPaths: false, showLocationLabels: false, consoleDensity: 'normal', leftCollapsed: narrowAtLoad(), rightCollapsed: narrowAtLoad(), consoleCollapsed: false,
  search: '', roleFilter: '', stateFilter: 'All', consoleSearch: '', consoleCategory: 'All', memorySearch: '', memoryOwnerId: null, clearedEvents: new Set<string>(),
  set: (p) => set(p), sync: () => set((s) => ({ tick: engine.tick, rev: s.rev + 1 })), select: (id) => set({ selectedId: id }),
}))
export function selectedAgent(): Agent | null {
  const id = useUI.getState().selectedId
  // No selection still shows the first agent (the initial view). But a
  // selection naming no live agent is stale, not a request for the first
  // agent: loading a save replaces engine.agents wholesale, so an agent
  // selected before the load may no longer exist. Falling back to
  // agents[0] there showed the inspector for an agent the user never
  // picked, while the registry highlighted no row at all.
  if (!id) return engine.agents[0] ?? null
  return engine.agents.find(a => a.id === id) ?? null
}
