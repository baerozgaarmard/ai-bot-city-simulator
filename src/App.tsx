import { useEffect, useMemo, useRef, useState } from 'react'
import { Pause, Play, Plus, Users, MapPin, Brain, ListOrdered, Settings as SettingsIcon, Building2, Save, FolderOpen, RotateCcw } from 'lucide-react'
import CityView from './components/CityView'
import AgentAvatar from './components/AgentAvatar'
import { engine, AGENT_STATES, EVENT_CATEGORIES } from './simulation/engine'
import { LOCATIONS } from './simulation/map'
import { useUI, selectedAgent, narrowAtLoad } from './stores/store'
import { saveWorld, loadWorld } from './persistence/db'
// Camera helpers are loaded on demand so App's first bundle never pulls in Phaser.
const focusAgent = async (id: string) => (await import('./city/PhaserScene')).focusAgent(id)
const focusLocation = async (id: string) => (await import('./city/PhaserScene')).focusLocation(id)
const resetCamera = async () => (await import('./city/PhaserScene')).resetCamera()

const VIEWS = [{ id: 'City', icon: Building2, label: 'City' }, { id: 'Agents', icon: Users, label: 'Agents' }, { id: 'Locations', icon: MapPin, label: 'Locations' }, { id: 'Memories', icon: Brain, label: 'Memories' }, { id: 'Event Log', icon: ListOrdered, label: 'Event Log' }, { id: 'Settings', icon: SettingsIcon, label: 'Settings' }]

// A search matches when every word in it appears in the row, in any
// order: the three search boxes used to do one exact-substring match
// against the row's fields joined in display order, so the same words
// found the row or emptied the list depending on the order they were
// typed in — "Bob Chef" found Bob's "Bob / Chef · Walking" registry
// row but "Chef Bob" and "Bob Walking" (the role sits between name
// and state) returned "No agents match", "MOVEMENT Bob" matched his
// console rows but "Bob MOVEMENT" returned "No events match", and a
// double space ("bob  chef", as mobile autocomplete leaves) matched
// nothing at all, measured in a browser probe at 1400x900. Splitting
// the query into terms also makes a spaces-only search match
// everything, like an empty one, instead of nothing.
// Both sides also fold accents, not just case: Add Agent takes
// free-text name/occupation, so an agent added as "José Probe" /
// "Café Owner" could only be found by typing the accent exactly —
// searching "jose" or "cafe" returned "No agents match" and the
// console hid his join event the same way, measured in a browser
// probe. NFKD plus stripping the Latin combining-marks block
// (U+0300–U+036F) makes accented and unaccented spellings match
// either way round, while marks outside that block (Devanagari
// vowel signs, say) survive, so names differing only by one of
// those stay distinct. Letters NFD cannot decompose (ø, ł, æ, œ, ß,
// đ, ð, þ, ı) map to their plain spellings too: 'Søren' and 'Łukasz'
// otherwise needed the exact letter typed, so 'soren'/'lukasz' on a
// plain keyboard returned the no-match message over the visible row.
// NFKD (not NFD) also folds compatibility forms — fullwidth letters
// and ligatures from pasted text — so 'chef' finds a 'Ｃｈｅｆ' row
// and 'office' an 'Oﬃce Worker' one, and either spelling typed in
// the box finds the plain row. Curly apostrophes (U+2018/U+2019,
// what autocorrect pastes in) fold to the straight one a keyboard
// types, so "o'brien" finds an 'O\u2019Brien' row and vice versa.
// Modifier-letter apostrophes (U+02BB ʻokina, U+02BC ʼ, what
// pasted Hawaiian/Ukrainian text carries) fold the same way, so
// "hawai'i" finds a 'Hawai\u02bbi' row and vice versa.
// Invisible format characters pasted text carries (zero-width space,
// soft hyphen, word joiner, bidi controls and marks, invisible math
// operators, variation selectors, Hangul fillers, tag characters
// and the rest of the default-ignorable set, plus the C0/C1
// control characters pasted terminal text carries, the braille
// blank U+2800, and the object replacement character U+FFFC
// rich-text paste carries) strip on both
// sides, so a pasted 'zed\u200b' still finds Zed's row. Hyphen
// variants pasted text carries (U+2010/U+2011, Word's
// non-breaking hyphen) fold to the
// ASCII hyphen, so 'anne-marie' finds an 'Anne\u2011Marie' row and a
// pasted non-breaking hyphen finds the plain row. Curly double
// quotes (U+201C/U+201D, what autocorrect puts around a nickname)
// fold the same way, so '"jim"' finds a 'James \u201cJim\u201d' row.
// Greek final sigma folds to medial sigma (case folding maps ς to
// σ; toLowerCase does not), so 'νικοσ' — what a Greek keyboard's
// sigma key types — finds a 'Νίκος' row. The rest of Europe's
// non-decomposing Latin letters fold the same way as ø/ł above —
// ħ (Maltese), ŋ/ŧ (Northern Sami), ə (Azerbaijani, romanized a:
// Əhməd is Ahmad) and ĸ (Greenlandic) — so 'hamrun' finds a
// 'Ħamrun' row. Catalan's ela geminada is the same hole in
// punctuation form: 'Paral·lel' (and 'Paraŀlel', which NFKD
// turns into the same l + middle dot) was invisible to a
// 'parallel' search, so a middle dot between letters drops out;
// the spaced ' · ' row separator stays, so a pasted row still
// matches it.
const SEARCH_FOLD: Record<string, string> = { æ: 'ae', œ: 'oe', ß: 'ss', ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i', ħ: 'h', ŋ: 'n', ŧ: 't', ə: 'a', ĸ: 'k' }
const foldSearch = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/(\p{L})·(?=\p{L})/gu, '$1').replace(/[\u2018\u2019\u02bb\u02bc]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2010\u2011]/g, '-').replace(/[\u0000-\u0008\u000e-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f-\u1160\u17b4-\u17b5\u180b-\u180f\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\u2800\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\ufffc\u{1bca0}-\u{1bca3}\u{1d173}-\u{1d17a}\u{e0000}-\u{e0fff}]/gu, '').toLowerCase().replace(/ς/g, 'σ').replace(/[æœßøłđðþıħŋŧəĸ]/g, c => SEARCH_FOLD[c])
export const matchesSearch = (haystack: string, query: string) => foldSearch(query).split(/\s+/).filter(Boolean).every(term => foldSearch(haystack).includes(term))

export default function App() {
  const ui = useUI(); const [showAdd, setShowAdd] = useState(false)
  const addBtnRef = useRef<HTMLButtonElement>(null)
  // A panel/console toggle unmounts the very button that was clicked
  // ("Collapse panel" is replaced by the reopen strip and vice versa,
  // likewise the inspector and the event console), so keyboard focus
  // fell to <body> on every toggle and the next Tab restarted from
  // the header, measured in a browser probe. One ref per toggle pair
  // — only one of the two buttons is mounted at a time — and the
  // click focuses the counterpart the state change mounts, the same
  // focus-return the Add Agent dialog already does on close.
  const leftToggleRef = useRef<HTMLButtonElement>(null)
  const rightToggleRef = useRef<HTMLButtonElement>(null)
  const consoleToggleRef = useRef<HTMLButtonElement>(null)
  // A focused registry row can unmount under the user: under a state
  // filter (or a search matching the state, e.g. "Walking") the row
  // leaves the list the moment its agent changes state, which Walking
  // agents do every few sim-minutes, and keyboard focus fell to
  // <body> — the next Tab restarted from the header (measured in a
  // browser probe: filter state=Walking, focus Alice's row,
  // activeElement BODY within a second of her arrival). The effect
  // below rescues focus to the first remaining row, or the search box
  // when none remain, but only when focus actually fell to <body>
  // just after the row held it: the timestamp refreshes on every sync
  // while the row keeps focus, so tabbing or clicking to another
  // control first (focus there when the row leaves), or clicking a
  // non-focusable part of the page long before it leaves, never gets
  // focus stolen back.
  const registrySearchRef = useRef<HTMLInputElement>(null)
  const registryListRef = useRef<HTMLDivElement>(null)
  const focusedRowRef = useRef<{ id: string; at: number } | null>(null)
  const toggleFocus = (ref: { current: HTMLButtonElement | null }, patch: Parameters<typeof ui.set>[0]) => { ui.set(patch); requestAnimationFrame(() => ref.current?.focus()) }
  // Three view-switch buttons unmount themselves when activated, so
  // keyboard focus fell to <body> and the next Tab restarted from
  // the header, measured in a browser probe: Locations' "Focus in
  // City" switches to the City view, unmounting the Locations list
  // (1400x900), and the inspector's "Follow in City" / "View
  // Memories" unmount below lg, where the view switch closes the
  // drawers (390x844; at lg and up the inspector stays mounted and
  // focus stays put). The destination view's nav button is always
  // mounted, so focus lands there — the same rescue toggleFocus
  // does for the panel pairs.
  const viewBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const focusView = (view: string) => requestAnimationFrame(() => viewBtnRefs.current[view]?.focus())
  // The dialog declares aria-modal, so it must behave as one: Escape
  // and a backdrop click close it, Tab cycles inside it instead of
  // walking out to the header controls behind the overlay (Pause,
  // the speed buttons and Add Agent itself were all reachable and
  // operable with the dialog open, measured in a browser probe),
  // and closing returns focus to the Add Agent button that opened
  // it instead of dropping it on <body>.
  // A backdrop close needs the press and the release both on the
  // backdrop: the old onClick check (target === currentTarget)
  // could not tell a backdrop click from a drag, because click
  // fires on the press/release common ancestor — pressing in the
  // name field to select text and releasing over the backdrop
  // closed the dialog, and so did pressing the backdrop and
  // releasing inside the panel, measured in a browser probe at
  // 1400x900. The press is recorded on mousedown and consumed on
  // mouseup; only a primary-button press that starts and ends on
  // the backdrop closes, like a plain backdrop click always did.
  const backdropPressRef = useRef(false)
  const closeAdd = () => { backdropPressRef.current = false; setShowAdd(false); addBtnRef.current?.focus() }
  // The key handler listens on document, not on the overlay div:
  // as the div's onKeyDown it only fired while focus was inside
  // the dialog, and clicking the dialog title (or any
  // non-focusable part of the panel) drops focus to <body> —
  // Escape then left the aria-modal dialog open and Shift+Tab
  // walked backwards out of it to the inspector controls behind
  // the overlay (sociability slider, Reset/Pause Agent, View
  // Memories, Follow in City), all operable with the modal up,
  // measured in a browser probe. On document, Escape closes the
  // dialog wherever focus sits, and a Tab with focus outside the
  // dialog's controls is pulled back to the first (Shift+Tab:
  // last) one instead of escaping.
  useEffect(() => {
    if (!showAdd) return
    const onDialogKey = (e: KeyboardEvent) => {
      // Keys still composing belong to the IME, not the dialog:
      // Escape pressed to cancel an IME composition in the name or
      // occupation field (Japanese/Chinese/Korean input) arrives as
      // key 'Escape' with isComposing set, and matching e.key alone
      // closed the whole dialog instead of just cancelling the
      // composition, preventDefaulting the key on the way out,
      // measured in a browser probe at 1400x900. Tab during
      // composition cycles candidates in some IMEs and was captured
      // by the trap below the same way. A plain Escape/Tab after
      // composition ends keeps the modal behaviour.
      if (e.isComposing) return
      if (e.key === 'Escape') { e.preventDefault(); closeAdd(); return }
      if (e.key !== 'Tab') return
      const focusables = [...(document.querySelector('[role="dialog"]')?.querySelectorAll<HTMLElement>('input, select, button') ?? [])]
      if (!focusables.length) return
      const first = focusables[0], last = focusables[focusables.length - 1]
      if (!focusables.includes(document.activeElement as HTMLElement)) { e.preventDefault(); (e.shiftKey ? last : first).focus() }
      else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onDialogKey)
    return () => document.removeEventListener('keydown', onDialogKey)
  }, [showAdd])
  const [form, setForm] = useState({ name: '', role: 'Software Developer', locationId: 'cafe', energy: 80, mood: 70, sociability: 60 })
  const [formError, setFormError] = useState('')
  // Which field a validation error belongs to, so that field can
  // carry aria-invalid and point at the alert (see submitAdd).
  const [errorField, setErrorField] = useState<'name' | 'role' | null>(null)
  // A validation error belongs to the submit attempt that produced
  // it, so any edit to the form clears it: it used to survive until
  // the next submit, so pressing Enter with an empty name and then
  // typing a valid one left "Name is required." sitting under the
  // filled field, and Cancel + reopen showed it again above the
  // retained name before anything was attempted in the fresh dialog
  // (the Add Agent button clears it on open for that path, where the
  // form itself never changes), measured in a browser probe.
  useEffect(() => { setFormError('') }, [form])
  const sel = selectedAgent()
  // Below lg the panels are drawers over the main pane, so a view
  // switch that leaves one open lands underneath it: on a 390px
  // phone the inspector drawer spans x 70..390, covering the
  // Memories heading (centre 239) its own View Memories button
  // opens and the city pane centre (239) Follow in City centres
  // the agent on — both looked like dead buttons, measured in a
  // browser probe. Switching views below lg collapses both
  // panels; at lg and up they are in-flow columns beside the pane
  // and stay as the user left them. narrowAtLoad() re-reads the
  // current width, so a resized window is judged as it is now.
  const closeDrawers = () => narrowAtLoad() ? { leftCollapsed: true, rightCollapsed: true } : {}
  // Opening one drawer below lg closes the other: both are absolute
  // at the same z-40, so on a 390px phone the registry drawer
  // (x 56..344) and the inspector (x 70..390) bury whichever opened
  // first — opening the inspector over an open registry left a 14px
  // sliver of it, its search box and Collapse panel button both
  // hit-testing to the inspector, measured in a browser probe.
  // Add Agent opens the inspector on the new agent, so it goes
  // through openRight too. The reopen strips sit above the drawers
  // (max-lg:z-50) for the same reason: with the inspector open its
  // drawer covers the registry strip's centre (strip x 56..88,
  // drawer from x 70), so the switch back was a 14px sliver tap —
  // and on a 320px phone each drawer covers the opposite strip
  // whole. At lg and up the panels are in-flow columns and opening
  // one leaves the other as left.
  const openLeft = () => ({ leftCollapsed: false, ...(narrowAtLoad() ? { rightCollapsed: true } : {}) })
  const openRight = () => ({ rightCollapsed: false, ...(narrowAtLoad() ? { leftCollapsed: true } : {}) })
  // The open helpers only guard the moment a panel opens; resizing
  // (or rotating / zooming) across the breakpoint with both panels
  // already open — the desktop default — left both drawers mounted
  // below lg, the inspector (x 70..390 on a 390px phone) burying the
  // registry (x 56..344) so its search box and Collapse panel button
  // hit-tested to the inspector, measured in a browser probe after a
  // 1400x900 -> 390x844 resize. A resize into narrow with both open
  // collapses the registry, the drawer underneath, so the visible
  // inspector does not move and the registry's reopen strip (above
  // the drawers, max-lg:z-50) is the way back. Focus inside the
  // registry is rescued to that strip instead of dropping to <body>,
  // the same focus-return toggleFocus does; focus elsewhere, a
  // single open panel, and wide resizes are all untouched.
  useEffect(() => {
    const onResize = () => {
      const s = useUI.getState()
      if (!narrowAtLoad() || s.leftCollapsed || s.rightCollapsed || !selectedAgent()) return
      const focusInRegistry = leftToggleRef.current?.closest('aside')?.contains(document.activeElement)
      s.set({ leftCollapsed: true })
      if (focusInRegistry) requestAnimationFrame(() => leftToggleRef.current?.focus())
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  const agents = engine.agents
  const agentName = (id: string) => agents.find(a => a.id === id)?.name ?? id
  // Each search box matches the text its rows display, not one field
  // of it: the registry row prints name, role and state, the console
  // row "[time] [category] name: message" and the Memories row
  // "[type] tick N: owner — summary — importance N. Relevance: …",
  // but the searches matched the
  // name / message / summary alone — searching Chef over Bob's
  // "Chef · Walking" row, MOVEMENT over 24 [MOVEMENT] console rows,
  // or episodic over [episodic] memory rows all returned the
  // no-match message, measured in a browser probe at 1400x900.
  // The haystacks mirror the separator punctuation too, not just
  // the fields: with bare fields joined by spaces, pasting a row
  // into its own search box ("Bob Chef · Walking", "[08:02]
  // [MOVEMENT] Wendy: …", "[episodic] tick 1746: Alice — …")
  // emptied the list over the row just copied, and typing the
  // bracketed category/type as displayed found nothing. The
  // participants stay appended to the memory haystack, after the
  // printed row, so they remain searchable without breaking the
  // copied-row match.
  // The role filter's no-filter sentinel is the empty string, not
  // 'All': roles are free text, so an agent whose occupation is
  // literally "All" put a second identical "All" option in the
  // select and picking it read as no filter — the registry kept
  // showing everyone instead of that one agent, measured in a
  // browser probe. No role can be empty (submitAdd requires one,
  // restore rejects blank ones), so '' can never collide; the
  // state/category filters keep 'All', their values being fixed
  // lists no user text can join.
  const filtered = useMemo(() => agents.filter(a => matchesSearch(`${a.name} ${a.role} · ${a.state}${a.paused ? ' · Paused' : ''}`, ui.search) && (!ui.roleFilter || a.role === ui.roleFilter) && (ui.stateFilter === 'All' || a.state === ui.stateFilter)), [agents, ui.search, ui.roleFilter, ui.stateFilter, ui.tick, ui.rev])
  useEffect(() => {
    const focused = focusedRowRef.current
    if (!focused) return
    if (filtered.some(a => a.id === focused.id)) { if ((document.activeElement as HTMLElement | null)?.dataset.agentId === focused.id) focused.at = Date.now(); return }
    if (document.activeElement !== document.body || Date.now() - focused.at > 2000) return
    focusedRowRef.current = null
    const target = registryListRef.current?.querySelector<HTMLButtonElement>('button') ?? registrySearchRef.current
    target?.focus()
  }, [filtered])
  // Paused agents partition first: a paused Working agent is frozen,
  // not active, and counting it as Active (or Idle) hid the pause in
  // the one summary that should show it.
  // Events counts the visible log, not engine.events raw: after a
  // Clear the memory-linked residue (100 SOCIAL rows after 6,000
  // minutes) stays in engine.events but is hidden from the console
  // and Event Log via ui.clearedEvents, so the raw length left
  // Metrics reading "Events: 100" over an empty log, with later
  // events counted on top of the hidden residue.
  const metrics = useMemo(() => ({ total: agents.length, active: agents.filter(a => !a.paused && !['Idle', 'Resting', 'Sleeping'].includes(a.state)).length, idle: agents.filter(a => !a.paused && ['Idle', 'Resting', 'Sleeping'].includes(a.state)).length, paused: agents.filter(a => a.paused).length, interactions: engine.interactions, avgEnergy: Math.round(agents.reduce((s, a) => s + a.energy, 0) / Math.max(1, agents.length)), avgMood: Math.round(agents.reduce((s, a) => s + a.mood, 0) / Math.max(1, agents.length)), completed: engine.completed, events: engine.events.filter(e => !ui.clearedEvents.has(e.id)).length, memories: engine.memories.length, tickRate: 'measured in ticks — see tick counter' }), [agents, ui.tick, ui.rev, ui.clearedEvents])
  // Cleared events stay hidden here and in the Event Log view:
  // clearEvents() must keep the events live memories link to in
  // engine.events (dropping them dangles every memory's
  // sourceEventId), so after a Clear the retained SOCIAL rows —
  // 100 of them after 6,000 minutes, all inside the console's
  // 150-row slice — were still on screen and Clear looked broken.
  // The Clear button records the retained ids in ui.clearedEvents;
  // both log displays filter them out, and events logged after the
  // clear show normally.
  // The density slice must not be silent: after 6,000 sim-minutes
  // on seed 42 the log holds 591 events and a MOVEMENT filter matches
  // 247, so the default 150-row slice hid 97 matching rows with
  // nothing saying so (even high density hid 291 of 591 unfiltered)
  // and the list looked complete. The Event Log view lists every
  // event but has no search or category filter, so a filtered
  // console's hidden matches were reachable nowhere as a list.
  // Matches are counted whole before the slice and the list below
  // says how many of how many it is showing, like the Memories cap.
  const consoleMatches = useMemo(() => engine.events.filter(e => !ui.clearedEvents.has(e.id) && (ui.consoleCategory === 'All' || e.category === ui.consoleCategory) && matchesSearch(`[${e.time}] [${e.category}] ${e.agentName}: ${e.message}`, ui.consoleSearch)), [ui.tick, ui.rev, ui.consoleCategory, ui.consoleSearch, ui.clearedEvents])
  const consoleEvents = consoleMatches.slice(0, ui.consoleDensity === 'low' ? 50 : ui.consoleDensity === 'high' ? 300 : 150)
  // The Memories and Event Log rows are computed here, not inline in
  // the JSX, so their length is known: both views rendered a bare
  // heading over empty space when they had nothing to show — a fresh
  // world has 0 memories, a no-match memory search and the Event Log
  // after Clear looked exactly the same, and the console list was
  // blank after Clear or a no-match search — measured in a browser
  // probe, while the registry and Relationships already say when
  // they are empty. Each list now renders that message too.
  // A memory row must name its owner, and search must match the
  // owner and participants, not just the summary: tryPair's
  // relationship summary names only the other party ("Relationship
  // with Bob improved…"), so the summary-only search missed exactly
  // half of every agent's own memories — all of their relationship
  // rows — while returning the partner's mirror rows, and the row
  // itself never said whose memory it was, so a hit for "Alice"
  // read "Relationship with Alice improved…" with no way to tell it
  // was Bob's. The episodic summary names both parties, which is
  // why only the relationship half went missing.
  // The row's tail is searchable too: it prints "importance N.
  // Relevance: Importance N, tick T", but the haystack stopped at
  // the summary, so "importance", "importance 7" and "relevance"
  // all returned the no-match message over rows carrying exactly
  // that text, measured in a browser probe at 1400x900.
  // The 200-row render cap must not be silent: the engine keeps up
  // to 1000 memories and passes 200 after ~4,000 sim-minutes, so the
  // sliced list hid up to 800 rows (300+ even for an episodic-only
  // search) with nothing saying so, while Metrics read "Memories:
  // 1000" — and unlike the console's density slice there is no fuller
  // list behind this view. Matches are counted whole, rows capped,
  // and the view below says how many of how many it is showing.
  const memoryMatches = useMemo(() => engine.memories.filter(m => (!ui.memoryOwnerId || m.ownerId === ui.memoryOwnerId) && matchesSearch(`[${m.type}] tick ${m.tick}: ${agentName(m.ownerId)} — ${m.summary} — importance ${m.importance}. Relevance: ${engine.relevanceWhy(m)} ${m.agentIds.map(agentName).join(' ')}`, ui.memorySearch)), [ui.tick, ui.rev, ui.memorySearch, ui.memoryOwnerId])
  const memoryRows = memoryMatches.slice(0, 200)
  const logEvents = useMemo(() => engine.events.filter(e => !ui.clearedEvents.has(e.id)), [ui.tick, ui.rev, ui.clearedEvents])
  const recentMemories = sel ? engine.memories.filter(m => m.ownerId === sel.id).slice(0, 5) : []
  // Agents and Event Log are plain-row lists with no focusable
  // descendant (Locations has Focus buttons, Memories a search box,
  // Settings its controls), so Chrome makes their overflowing pane a
  // Tab stop for keyboard scrolling — but as a generic div it had no
  // role or name and never reached the accessibility tree, so Tab
  // landed on an unnamed box around the whole pane (measured in a
  // browser probe at 1400x900; the Event Log pane scrolls 2972px
  // against 663 visible with a full log). In those two views the pane
  // is a named, focusable region mirroring its heading, like the
  // panels' landmark names; the other views gain no extra Tab stop.
  const listView = ['Agents', 'Event Log'].includes(ui.view)
  const submitAdd = () => {
    // A failed submit names its field and focuses it: the alert alone
    // left both inputs with no required/invalid marker and no link to
    // the error, and focus stayed on Create Agent, so a screen-reader
    // user heard "Name is required." with nothing tying it to the
    // name field and a keyboard user tabbed back through the sliders
    // to fix it, measured in a browser probe. The field carries
    // aria-invalid + aria-describedby to the alert below; both fields
    // carry aria-required (not native required, which would pre-empt
    // this custom alert with a browser bubble).
    const fail = (field: 'name' | 'role', message: string) => { setErrorField(field); setFormError(message); document.getElementById(`add-agent-${field}`)?.focus() }
    // Invisible format characters (zero-width space, soft hyphen,
    // word joiner, bidi controls and marks, invisible math
    // operators, variation selectors, Hangul fillers, tag
    // characters and the rest of the default-ignorable set, plus
    // the C0/C1 control characters pasted terminal text carries,
    // the braille blank U+2800, and the object replacement
    // character U+FFFC rich-text paste carries)
    // strip before the required and duplicate checks, like addAgent
    // strips them when storing: a
    // name of only U+200B passed trim() and created a blank agent,
    // and 'Alice\u200b' passed the duplicate check beside Alice.
    // ZWNJ/ZWJ stay inside a real name, but a field of only
    // joiners renders blank, so the required checks drop them too.
    // Combining marks stay on their base letters, but a field of
    // only marks has no base character to attach to and renders
    // as a few floating marks, so the checks drop those too.
    const stripInvisible = (s: string) => s.replace(/[\u0000-\u0008\u000e-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f-\u1160\u17b4-\u17b5\u180b-\u180f\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\u2800\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\ufffc\u{1bca0}-\u{1bca3}\u{1d173}-\u{1d17a}\u{e0000}-\u{e0fff}]/gu, '')
    if (!stripInvisible(form.name).replace(/[\u200c\u200d\p{M}]/gu, '').trim()) { fail('name', 'Name is required.'); return }
    // Compared whitespace-collapsed and NFKC-normalized on both
    // sides, like addAgent stores the name: a typed 'Mary  Jane'
    // beside an existing 'Mary Jane' (or the reverse, for a
    // double-spaced agent loaded from a pre-fix save), a
    // decomposed 'Jose\u0301' beside a composed 'José', and a
    // fullwidth 'Ａｌｉｃｅ' beside Alice, a curly-apostrophe
    // 'O\u2019Brien' beside "O'Brien", and a non-breaking-hyphen
    // 'Anne\u2011Marie' beside 'Anne-Marie', and a curly-quoted
    // 'James \u201cJim\u201d' beside 'James "Jim"', and a σ-final
    // 'Νίκοσ' beside 'Νίκος' (final sigma folds to medial, as in
    // the search fold), and 'STRASSE' beside 'Straße' (ß folds to
    // ss, its usual uppercase), and 'İREM' beside 'irem' (İ is the
    // Turkish uppercase of i, but toLowerCase maps it to i plus a
    // combining dot above, so the dot folds away), and a
    // modifier-apostrophe 'Hawai\u02bbi' beside "Hawai'i" (ʻokina
    // U+02BB and ʼ U+02BC fold to the straight apostrophe, as in
    // the search fold), are the same
    // name and must be rejected, not stored as an identical-looking
    // twin.
    const nameKey = (s: string) => stripInvisible(s.normalize('NFKC').replace(/[\u2018\u2019\u02bb\u02bc]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2010\u2011]/g, '-')).trim().replace(/\s+/g, ' ').toLowerCase().replace(/ς/g, 'σ').replace(/ß/g, 'ss').replace(/i\u0307/g, 'i')
    if (agents.some(a => nameKey(a.name) === nameKey(form.name))) { fail('name', 'An agent with that name already exists.'); return }
    // Role is required and trimmed, like the name: addAgent looks the
    // role up verbatim in WORKPLACE_BY_ROLE and the sprite palette, so
    // a blank role created an agent with no occupation that silently
    // worked at the office, and a padded 'Chef ' did the same instead
    // of working at the restaurant.
    if (!stripInvisible(form.role).replace(/[\u200c\u200d\p{M}]/gu, '').trim()) { fail('role', 'Role is required.'); return }
    const created = engine.addAgent({ name: form.name.trim(), role: form.role.trim(), personality: { sociability: form.sociability, energyNeed: 60, curiosity: 60, routine: 50 }, locationId: form.locationId, energy: form.energy, mood: form.mood })
    // The new agent must be visible: submitAdd used to close the dialog
    // and leave the registry search/role/state filters and the selection
    // untouched, so with a search for 'Alice', a role filter for 'Chef'
    // or a state filter for 'Working' active, the created agent matched
    // none of them and never appeared in the registry (a role filter hid
    // it indefinitely — an agent's role never changes) while the
    // inspector kept showing someone else. Apart from the header count,
    // the add looked like it had silently failed. Clear the filters,
    // select the new agent and open the inspector on it, the way doLoad
    // clears filters for the world it just replaced. The name field
    // resets too: it kept the created name, so reopening the dialog and
    // clicking Create only produced the duplicate-name error.
    closeAdd(); setFormError(''); setForm(f => ({ ...f, name: '' }))
    ui.set({ search: '', roleFilter: '', stateFilter: 'All', ...openRight() }); ui.select(created.id); ui.sync()
  }
  // Save must report a failure, not fail silently: saveWorld rejects when
  // IndexedDB itself is unavailable (blocked storage, private mode), and
  // doSave used to await it with no error handling — the promise rejected
  // unhandled, no confirmation appeared, and the user clicked Save and
  // nothing happened, while the save had not worked at all. Load already
  // alerts on failure; Save must too.
  // The cleared-event ids travel with the save: clearEvents() must keep
  // the events live memories link to in engine.events, so snapshot()
  // retains them (100 SOCIAL rows after 6,000 minutes) and only
  // ui.clearedEvents hides them. That set used to live in the UI alone
  // and doLoad reset it, so Clear -> Save -> Load brought every cleared
  // conversation back into the console and Event Log — the clear the
  // user made before saving was silently undone by loading that save.
  // Save asks before overwriting the one saved world, the mirror of
  // Load asking before discarding the live one: the save is a single
  // slot, so it used to replace the previous save on the click alone
  // — hitting Save by mistake, beside Load, the button reached for to
  // restore that save, silently destroyed it and the only dialog was
  // the "World saved" alert after the fact, measured in a browser
  // probe at 1400x900 (saved the 24-agent baseline, added a 25th
  // agent, clicked Save again: no confirm, and Load then brought back
  // 25 agents — the baseline was gone). The confirm comes only once a
  // readable save is known to exist, so a first save (and overwriting
  // a corrupted save, which loadWorld rejects) still just saves, and
  // dismissing it leaves the previous save untouched. A storage
  // failure reading the old save falls through to the write, whose
  // own failure alert below still reports it.
  const doSave = async () => { try { const existing = await loadWorld().catch(() => null); if (existing && !window.confirm('Overwrite the saved world? The previous save will be discarded.')) return; await saveWorld({ ...engine.snapshot(), clearedEventIds: [...ui.clearedEvents] }); alert('World saved locally (IndexedDB).') } catch { alert('World could not be saved — browser storage is unavailable or blocked.') } }
  // Load must reset the search/filter fields: they name agents, roles and
  // states of the world that was on screen, and restore() replaces that
  // world wholesale — so a search for an added agent ('Zed'), a role
  // filter for a role the save never had, or a state filter for a state
  // no loaded agent is in left the registry, console and memories
  // showing 'No agents match' / nothing at all for a world that loaded
  // fine, with a blank role/state select whose value matched no option.
  // Only on a successful load: a failed load leaves the current world
  // — and its filters — untouched. The selection is kept when the
  // loaded world still holds that agent, and repaired when it does
  // not: Add Agent selects the new agent, so loading a save made
  // before the add left selectedId naming nobody — selectedAgent()
  // returned null and the inspector aside, rendered only for a live
  // selection, vanished from the layout (collapsed-panel reopen
  // button included), with no registry highlight, city ring or path,
  // until the user clicked a registry row. A stale selection now
  // falls back to the loaded world's first agent, the one a fresh
  // session opens on; restore() guarantees at least one agent.
  // The cleared set comes from the save, not from the world being
  // replaced and not reset to empty: resetting it resurrected the
  // memory-linked events the user cleared before saving (see doSave),
  // while keeping the current world's set would hide events in a save
  // made before that clear. Ids restore() dropped are filtered out, so
  // the set only ever names events the loaded world actually holds;
  // saves from before the field existed load with nothing cleared, as
  // they always did.
  // Load asks before discarding the live world, like Reset does:
  // it used to replace the world on the click alone, so hitting
  // Load by mistake — it sits beside Save, the button reached for
  // to protect unsaved progress — silently threw that progress
  // away, and the only dialog was the "World loaded." alert after
  // the fact, measured in a browser probe at 1400x900 (saved the
  // 24-agent baseline, added a 25th agent, clicked Load: no
  // confirm, the added agent gone). The confirm comes after the
  // save is known to exist, so a missing save still just alerts,
  // and before restore(), so dismissing it leaves the current
  // world — and its filters — untouched.
  const doLoad = async () => { try { const s = await loadWorld(); if (!s) { alert('No saved world found.'); return } if (!window.confirm('Load the saved world? Unsaved progress will be discarded.')) return; engine.restore(s); const liveEventIds = new Set(engine.events.map(e => e.id)); ui.set({ search: '', roleFilter: '', stateFilter: 'All', consoleSearch: '', consoleCategory: 'All', memorySearch: '', memoryOwnerId: null, selectedId: engine.agents.some(a => a.id === ui.selectedId) ? ui.selectedId : engine.agents[0].id, clearedEvents: new Set((s.clearedEventIds ?? []).filter(id => liveEventIds.has(id))) }); ui.sync(); alert('World loaded.') } catch { alert('Saved world is corrupted or incompatible and was not loaded.') } }
  const doReset = () => { if (window.confirm('Reset the simulation? Unsaved progress will be discarded.')) { window.location.reload() } }
  return (
    <div className="h-dvh w-screen flex flex-col bg-[#0a0a0b] text-gray-100 overflow-hidden">
      {/* The header caps at half the viewport height and scrolls
          itself, like every pane below it: it wraps as the window
          narrows (233px tall at 320px wide), and uncapped with
          shrink-0 it took 233 of the 256px height at 320x256,
          leaving the row below it 23px — the city slot 200x12 with
          an 11px canvas, the console 12px (its 50% cap is half of a
          main pane the header had already crushed), the nav a 23px
          window on 252px of buttons, and the zoom buttons spanning
          y 241..285 with only a 15px strip of Zoom in on screen,
          measured in a browser probe. Capped, the header takes
          128px there and the row keeps 128px (city slot and console
          64px each, the 52px zoom row inside the slot); at ordinary
          heights it is far under half the viewport (61px at
          1400x900, 149px at 568x320 against a 160px cap) and
          nothing scrolls. */}
      <header className="flex flex-wrap items-center gap-3 px-4 py-2 border-b border-gray-800 shrink-0 max-h-[50%] overflow-y-auto">
        <h1 className="font-bold text-lg">AI Bot City Simulator <span className="text-xs text-gray-400">v0.1 · Smallville</span></h1>
        {/* Pause, speed and the current view (nav below) showed their
            state only visually — the pause icon swapped under a static
            "Pause or resume" label, the active speed and view were
            just the emerald ones — so after pausing, picking 4x and
            switching to Agents the accessibility tree was unchanged
            and a screen-reader user could not tell whether the sim
            was paused, which speed was running, or which view was
            open, measured in a browser probe. The pause label names
            the action it will take, the speed buttons carry
            aria-pressed, and the open view's nav button carries
            aria-current. */}
        <button className="px-3 py-1 rounded bg-gray-800 hover:bg-gray-700" onClick={() => ui.set({ paused: !ui.paused })} aria-label={ui.paused ? 'Resume simulation' : 'Pause simulation'}>{ui.paused ? <Play size={16} /> : <Pause size={16} />}</button>
        {/* Emerald-700, not 600, under the gray-100 text: emerald-600
            (rgb(0, 153, 102)) gives 3.32:1 against it, below the
            4.5:1 AA minimum for this 16px text, so the always-active
            speed button was always the hardest header button to read
            and Add Agent lightening to 600 on hover got harder to
            read under the pointer, measured in a browser probe.
            Emerald-700 measures 4.87:1; the hover darkens to 800. */}
        {[1, 2, 4, 8].map(s => <button key={s} aria-pressed={ui.speed === s} className={`px-2 py-1 rounded ${ui.speed === s ? 'bg-emerald-700' : 'bg-gray-800'}`} onClick={() => ui.set({ speed: s })}>{s}x</button>)}
        <button ref={addBtnRef} className="px-3 py-1 rounded bg-emerald-700 hover:bg-emerald-800 flex items-center gap-1" onClick={() => { setFormError(''); setShowAdd(true) }}><Plus size={16} /> Add Agent</button>
        <button className="px-2 py-1 rounded bg-gray-800 flex items-center gap-1" onClick={doSave}><Save size={14} /> Save</button>
        <button className="px-2 py-1 rounded bg-gray-800 flex items-center gap-1" onClick={doLoad}><FolderOpen size={14} /> Load</button>
        <button className="px-2 py-1 rounded bg-gray-800 flex items-center gap-1" onClick={doReset}><RotateCcw size={14} /> Reset</button>
        <span className="ml-auto text-sm text-gray-300 min-h-[44px] flex items-center">Agents: {agents.length} · Tick: {engine.tick} · Time: {engine.timeStr()} · District: Smallville</span>
      </header>
      {/* Relative row: below lg the two panels are absolute drawers
          over the city, anchored to this row (see the asides). */}
      <div className="relative flex flex-1 min-h-0">
        {/* The nav scrolls inside the row: its six 36px buttons
            plus gaps and padding need 244px, but on a short
            landscape phone (568x320) the wrapped header leaves the
            row only 171px, so with visible overflow Event Log
            (y 317..353) and Settings (y 357..393) sat below the
            320px viewport with no scrollable ancestor (root
            overflow-hidden, document not scrollable) — two views
            unreachable, measured in a browser probe. overflow-y-auto
            keeps every button reachable by scrolling the nav alone;
            at ordinary heights nothing overflows and it is unchanged. */}
        <nav className="w-14 border-r border-gray-800 flex flex-col items-center py-2 gap-1 shrink-0 overflow-y-auto" aria-label="Main navigation">
          {VIEWS.map(v => <button key={v.id} ref={el => { viewBtnRefs.current[v.id] = el }} title={v.label} aria-label={v.label} aria-current={ui.view === v.id ? 'page' : undefined} className={`p-2 rounded ${ui.view === v.id ? 'bg-gray-800 text-emerald-400' : 'text-gray-400 hover:bg-gray-800'}`} onClick={() => ui.set({ view: v.id, ...closeDrawers() })}><v.icon size={20} /></button>)}
        </nav>
        {!ui.leftCollapsed && (
          // Below lg this is a drawer over the city, not an in-flow
          // flex child: at w-72 shrink-0 beside a flex-1 min-w-0
          // main, opening it on a 390px phone squeezed main to 0px,
          // Phaser resized its canvas to 0px, WebGL threw a
          // framebuffer error, and the loop stayed dead (canvas 0px,
          // tick frozen) even after the panel was collapsed again.
          // The inspector at w-80 did the same alone. As absolute
          // drawers with their own background they cover the city
          // without ever changing the pane Phaser measures.
          // The width cap subtracts the nav the drawer anchors
          // after, not a bare 85vw: at 85vw a 320px phone capped
          // the drawer at 272px starting at x 56, so it spanned
          // x 56..328 with its right edge off-screen (measured in
          // a browser probe; the root is overflow-hidden, so
          // nothing scrolls it back). calc(100vw-3.5rem) ends it
          // at the screen edge at worst; at 360px and up w-72
          // already fits and is unchanged.
          // The aside scrolls and the agent list keeps a minimum
          // height: the registry header (118px) plus the metrics
          // block (217px) alone need 335px, so on a short landscape
          // phone (844x390, row 285px; 568x320, row 171px) the
          // flex-1 list was crushed to its 16px of padding — the
          // first agent clipped behind the metrics — and the
          // metrics overflowed the aside to y 456/500 with Collapse
          // panel at y 427..443/471..487, below the viewport with
          // no scrollable ancestor to reach it, measured in a
          // browser probe. With overflow-y-auto on the aside and a
          // 128px floor under the list, short panes scroll the
          // whole registry (list usable at once, metrics and
          // Collapse reachable below); at ordinary heights the
          // list still flexes to fill (320px at 390x844) and
          // nothing scrolls.
          // Both panels are asides, so both are complementary
          // landmarks, and neither carried a name: the tree read
          // two bare "complementary" entries, so landmark
          // navigation could not tell the registry from the
          // inspector (the nav and city region beside them are
          // named). Each aside carries its heading as its
          // landmark name, measured in a browser probe.
          <aside className="w-72 border-r border-gray-800 flex flex-col min-h-0 shrink-0 overflow-y-auto max-lg:absolute max-lg:inset-y-0 max-lg:left-14 max-lg:z-40 max-lg:max-w-[calc(100vw-3.5rem)] max-lg:bg-[#0a0a0b] max-lg:shadow-2xl" aria-label="Agent Registry">
            <div className="p-3 border-b border-gray-800 shrink-0">
              <h2 className="font-semibold mb-2">Agent Registry</h2>
              <input ref={registrySearchRef} className="w-full bg-gray-900 border border-gray-700 rounded px-2 py-1 text-sm" placeholder="Search agents…" value={ui.search} onChange={e => ui.set({ search: e.target.value })} aria-label="Search agents" />
              {/* Both selects can shrink (min-w-0): flex-1 alone
                  cannot go below the longest option, so on a 320px
                  phone the role select held 152px and the state
                  select 101px — 261px with the gap against 248px
                  of drawer content — and the state select spanned
                  x 228..329, clipped off the screen, measured in a
                  browser probe. */}
              {/* The filter selects and the event/memory searches
                  carry aria-labels like the agent search above:
                  without them the accessibility tree read three
                  bare "combobox" entries with empty names (all
                  showing "All"), so a screen-reader user could not
                  tell which dropdown filtered by role, which by
                  state and which by event category, and the two
                  searches rested on their placeholders alone,
                  measured in a browser probe. */}
              <div className="flex gap-2 mt-2">
                <select className="bg-gray-900 border border-gray-700 rounded text-sm flex-1 min-w-0" value={ui.roleFilter} aria-label="Filter agents by role" onChange={e => ui.set({ roleFilter: e.target.value })}><option value="">All</option>{[...new Set(agents.map(a => a.role))].map(r => <option key={r}>{r}</option>)}</select>
                {/* State options are the engine's fixed state list, not the states agents are in right now: states churn constantly and every one is absent city-wide for long stretches (Conversing 87% of minutes, Commuting 93%, in a 20k-minute probe), so a derived list dropped the selected state mid-filter — the select went blank (its value matched no option) and the registry emptied to 'No agents match' while the header still showed 24 agents, minutes after the user picked the filter. The role select beside it stays derived: roles are open-ended (Add Agent takes free text) and never disappear live. */}
                <select className="bg-gray-900 border border-gray-700 rounded text-sm flex-1 min-w-0" value={ui.stateFilter} aria-label="Filter agents by state" onChange={e => ui.set({ stateFilter: e.target.value })}><option>All</option>{AGENT_STATES.map(s => <option key={s}>{s}</option>)}</select>
              </div>
            </div>
            <div ref={registryListRef} className="flex-1 min-h-32 overflow-auto p-2 space-y-1">
              {/* The selected row carries aria-current, not just the
                  emerald ring: Alice, the agent the inspector opens
                  on, differed from every other row only by those ring
                  classes (aria-current/pressed/selected all null in a
                  browser probe), so a screen-reader user could not
                  tell which agent was selected. */}
              {/* The status dot is aria-hidden, like the avatar canvas:
                  its colour repeats the state the row already prints,
                  and its title was folded into the button's accessible
                  name, so every row announced its state twice ("Bob
                  Chef · Walking Walking", and "… · Paused Walking
                  (paused)" for a paused agent, measured in a browser
                  probe). The title stays for the hover tooltip. */}
              {filtered.map(a => <button key={a.id} data-agent-id={a.id} onFocus={() => { focusedRowRef.current = { id: a.id, at: Date.now() } }} onClick={() => ui.select(a.id)} aria-current={ui.selectedId === a.id ? 'true' : undefined} className={`w-full text-left p-2 rounded flex items-center gap-2 ${ui.selectedId === a.id ? 'bg-gray-800 ring-1 ring-emerald-500' : 'hover:bg-gray-900'}`}><AgentAvatar role={a.role} index={agents.indexOf(a)} size={24} /><span className="flex-1 min-w-0"><span className="block truncate font-medium">{a.name}</span><span className="block truncate text-xs text-gray-400">{a.role} · {a.state}{a.paused ? ' · Paused' : ''}</span></span><span aria-hidden className={`w-2 h-2 rounded-full ${a.paused ? 'bg-gray-500' : a.state === 'Idle' ? 'bg-amber-400' : 'bg-emerald-400'}`} title={a.paused ? `${a.state} (paused)` : a.state} /></button>)}
              {filtered.length === 0 && <p className="text-sm text-gray-400 p-2">No agents match this search/filter.</p>}
            </div>
            <div className="p-3 border-t border-gray-800 text-sm space-y-1 shrink-0">
              <h3 className="font-semibold">Metrics (from live state)</h3>
              <p>Total: {metrics.total} · Active: {metrics.active} · Idle: {metrics.idle} · Paused: {metrics.paused}</p>
              <p>Interactions: {metrics.interactions} · Completed: {metrics.completed}</p>
              <p>Avg energy: {metrics.avgEnergy}% · Avg mood: {metrics.avgMood}%</p>
              <p>Events: {metrics.events} · Memories: {metrics.memories}</p>
              <p className="text-xs text-gray-400">Tick rate: measured in ticks (tick counter above); FPS / latency are unavailable in this local build and are not shown.</p>
              {/* The collapse buttons name what they collapse, mirroring
                  their reopen strips ("Show agent registry panel" etc.):
                  the inspector and console both read just "Collapse"
                  and this one "Collapse panel", so a screen-reader
                  user could not tell them apart in a button list,
                  measured in a browser probe. Visible text unchanged. */}
              <button ref={leftToggleRef} className="text-xs underline" aria-label="Collapse agent registry panel" onClick={() => toggleFocus(leftToggleRef, { leftCollapsed: true })}>Collapse panel</button>
            </div>
          </aside>
        )}
        {/* Collapsed reopen strips are 32px vertical bars: as
            horizontal text buttons they took ~70-90px each, leaving
            a 390px phone a 185px city pane with both panels closed. */}
        {ui.leftCollapsed && <button className="w-8 shrink-0 border-r border-gray-800 text-xs min-h-[44px] [writing-mode:vertical-rl] max-lg:relative max-lg:z-50 max-lg:bg-[#0a0a0b]" aria-label="Show agent registry panel" ref={leftToggleRef} onClick={() => toggleFocus(leftToggleRef, openLeft())}>▶ Panels</button>}
        <main className="flex-1 relative min-w-0 flex flex-col">
          {/* The city and the alternate views share one slot above the
              console, both absolutely filling it. The city used to be
              the flex-1 slot in City view but an absolute inset-0
              overlay over the whole main (console included) in every
              other view, so hiding it grew the pane by the console's
              height (563 -> 739px at 1920x800, panels collapsed) and
              Phaser resized its canvas to match. Reset Camera lives
              in Settings, so it always fitted the district to that
              taller hidden geometry — zoom 0.9 instead of the city
              pane's 0.804 — and back in City view only 626 of the
              district's 700px height showed, cropping its north and
              south corners. One shared slot keeps the geometry Phaser
              measures identical in every view. */}
          <div className="relative flex-1 min-h-0">
          <div className={ui.view === 'City' ? 'absolute inset-0' : 'invisible absolute inset-0 overflow-hidden'}><CityView /></div>
          {ui.view !== 'City' && (
            <div className="absolute inset-0 overflow-auto p-4" tabIndex={listView ? 0 : undefined} role={listView ? 'region' : undefined} aria-label={listView ? ui.view : undefined}>
              {ui.view === 'Agents' && <div><h2 className="text-xl font-bold mb-3">Agents</h2>{agents.map(a => <p key={a.id} className="py-1 border-b border-gray-800">{a.name} — {a.role} — {a.state} at ({Math.round(a.pos.x)}, {Math.round(a.pos.y)}) — {a.goal}{a.paused ? ' · Paused' : ''}</p>)}</div>}
              {/* The Focus button keeps its natural size: as a plain
                  flex row the long description squeezed it below its
                  content and stretch alignment pulled it down the
                  whole row — 59x192px on a 320px phone (label wrapped
                  to its longest word, "Focus"), 59x120 at 390px and
                  59x80 on a 1024px desktop with both panels open,
                  against 110x32 on one line at 1920px, measured in a
                  browser probe. It now cannot shrink, stays on one
                  line and aligns to the row top; the description
                  shrinks (min-w-0) into the remaining width. Below
                  sm the row stacks instead, so the description gets
                  the full row width rather than the 50px sliver a
                  fixed 110px button would leave it at 320px. Its
                  aria-label names the location: all 8 buttons read
                  the identical "Focus in City" in a browser probe, so
                  a screen-reader user tabbing the list could not tell
                  which location each one would centre. */}
              {ui.view === 'Locations' && <div><h2 className="text-xl font-bold mb-3">Locations</h2>{LOCATIONS.map(l => <div key={l.id} className="py-2 border-b border-gray-800 flex max-sm:flex-col sm:justify-between gap-2"><span className="min-w-0">{l.name} ({l.type}) — entrance ({l.entrance.x}, {l.entrance.y}) — actions: {l.actions.join(', ')}</span><button className="px-2 py-1 bg-gray-800 rounded shrink-0 self-start whitespace-nowrap" aria-label={`Focus ${l.name} in City`} onClick={() => { ui.set({ view: 'City', ...closeDrawers() }); focusLocation(l.id); focusView('City') }}>Focus in City</button></div>)}</div>}
              {ui.view === 'Memories' && <div><h2 className="text-xl font-bold mb-3">Memories</h2><input className="w-full bg-gray-900 border border-gray-700 rounded px-2 py-1 mb-3" placeholder="Search memories…" value={ui.memorySearch} onChange={e => ui.set({ memorySearch: e.target.value, memoryOwnerId: null })} aria-label="Search memories" />{memoryMatches.length > memoryRows.length && <p className="text-sm text-gray-400 py-1">Showing the newest {memoryRows.length} of {memoryMatches.length} memories — search to narrow the list.</p>}{memoryRows.length === 0 && <p className="text-sm text-gray-400 py-1">{ui.memorySearch || ui.memoryOwnerId ? 'No memories match this search.' : 'No memories yet — agents form memories by talking in the park or cafe.'}</p>}{memoryRows.map(m => <p key={m.id} className="py-1 border-b border-gray-800 text-sm">[{m.type}] tick {m.tick}: {agentName(m.ownerId)} — {m.summary} — importance {m.importance}. Relevance: {engine.relevanceWhy(m)}</p>)}</div>}
              {ui.view === 'Event Log' && <div><h2 className="text-xl font-bold mb-3">Event Log</h2>{logEvents.length === 0 && <p className="text-sm text-gray-400 py-1">No events to show.</p>}{logEvents.map(e => <p key={e.id} className="py-1 border-b border-gray-800 text-sm font-mono">[{e.time}] [{e.category}] {e.agentName}: {e.message}</p>)}</div>}
              {/* The Settings labels name what they control: the label
                  toggle was "Thought labels" but the canvas label's
                  second line prints the agent's state, never its
                  thought (that lives in the inspector), so unchecking
                  it hid the state while the thought stayed put; and
                  the density select was "Event-log density" but its
                  50/150/300 slice caps the Event Console's rows
                  (consoleEvents above) while the Event Log view lists
                  every event — 204 rows at both low and high in a
                  browser probe, against the console's 50 and 204 — so
                  the setting looked broken from the view it named. */}
              {/* The labels centre their controls: as plain flex rows
                  align-items defaults to stretch, so each control
                  stretched to its wrapped label's full height — at
                  390x844 the Location labels checkbox measured 13x72
                  and the density select 77x48 against its natural
                  77x26, and at 320x568 they measured 13x96 and
                  77x72, the select a tall empty box with its value
                  centred in it, measured in a browser probe. Centred,
                  every control keeps its natural height. */}
              {ui.view === 'Settings' && <div className="space-y-3"><h2 className="text-xl font-bold">Settings</h2>
                <label className="flex items-center gap-2"><input type="checkbox" checked={ui.showStateLabels} onChange={e => ui.set({ showStateLabels: e.target.checked })} /> State labels</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={ui.showPaths} onChange={e => ui.set({ showPaths: e.target.checked })} /> Path visualization</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={ui.showLocationLabels} onChange={e => ui.set({ showLocationLabels: e.target.checked })} /> Location labels (off by default; buildings render without them)</label>
                <label className="flex items-center gap-2">Event console density <select className="bg-gray-900 border border-gray-700 rounded" value={ui.consoleDensity} onChange={e => ui.set({ consoleDensity: e.target.value as any })}><option value="low">low</option><option value="normal">normal</option><option value="high">high</option></select></label>
                <p className="text-sm text-gray-400">Simulation runs locally in your browser. No backend, no account, no external AI. Optional browser-local LLM is not enabled — the rules-based engine is the default and only decision loop in this build.</p>
                <button className="px-3 py-1 bg-gray-800 rounded" onClick={resetCamera}>Reset Camera</button>
              </div>}
            </div>
          )}
          </div>
          {!ui.consoleCollapsed && (
            // The console caps at half the main pane, not a fixed
            // h-44 alone: on a short landscape phone (568x320) the
            // header wraps to 149px, leaving main 171px, so the
            // shrink-0 176px console took all of it — the city slot
            // measured 448x0, Phaser resized its canvas to 0px tall,
            // WebGL threw 'Framebuffer status: Incomplete
            // Attachment', and the loop stayed dead (tick frozen at
            // 0, canvas still 448x0) even after resizing back to
            // 1024x768, measured in a browser probe. Capped at 50%
            // the city keeps at least half of main at any height;
            // once main exceeds 352px the cap no longer binds and
            // the console sits at its usual 176px.
            // The console scrolls itself and the event list keeps a
            // 64px floor: the cap can be shorter than the wrapped
            // toolbar alone — on a 320px-wide window the header
            // wraps to 233px, so at 320x400 main is 167px and the
            // console caps at 84px, but the toolbar wraps to four
            // rows (127px) in the 200px main pane, so with visible
            // overflow the category select and Clear sat at
            // y 384..408 and Collapse at y 416..440, below the
            // 400px viewport with no scrollable ancestor to reach
            // them (at 320x440 Collapse alone was at y 436..460),
            // and the event list was crushed to its 8px of padding
            // below the fold, measured in a browser probe. A 390x320
            // phone spilled the same way by less (toolbar 67px
            // against a 66px cap, list at y 323..331). With
            // overflow-y-auto on the console and the list floor,
            // short panes scroll the whole console — Collapse
            // hit-tests to itself after scrolling, the list shows
            // 64px — while at ordinary heights nothing overflows
            // (390x844: console 176px, list 108px, no scroll).
            // The console is a named section with an <h2> title, like
            // the panels beside it: as a plain div with a span title
            // it had no heading and no landmark, so in the
            // accessibility tree main read as the named city region
            // followed by bare text "Event Console" and its
            // search/filter/Clear/Collapse controls, and heading or
            // landmark navigation skipped the console entirely,
            // measured in a browser probe.
            <section className="h-44 max-h-[50%] border-t border-gray-800 flex flex-col shrink-0 overflow-y-auto" aria-label="Event Console">
              {/* The toolbar wraps: as one non-wrapping row its items
                  could not shrink below their content (label squeezed
                  to 54px over two lines, search holding its 220px
                  intrinsic width despite flex-1, select 101px, Clear
                  45px, Collapse 64px — 540px with gaps and padding),
                  so on a 390px phone, whose main pane is 270px, the
                  category select started at x 390, the screen edge,
                  and Clear/Collapse sat entirely off-screen with no
                  scrollable ancestor to reach them; a 1024px desktop
                  with both panels open (360px pane) buried them under
                  the inspector the same way, measured in a browser
                  probe. The label keeps one line, the search takes a
                  128px basis with min-w-0 so it yields its row to the
                  controls, and the select can shrink on the narrowest
                  phones. Wide panes still fit one row, search growing
                  into the free space as before. */}
              <div className="flex flex-wrap gap-2 px-3 py-1 items-center border-b border-gray-800">
                <h2 className="font-semibold text-sm shrink-0">Event Console</h2>
                <input className="bg-gray-900 border border-gray-700 rounded px-2 py-0.5 text-sm flex-1 basis-32 min-w-0" placeholder="Search events…" value={ui.consoleSearch} onChange={e => ui.set({ consoleSearch: e.target.value })} aria-label="Search events" />
                {/* Category options are the engine's emitted categories (EVENT_CATEGORIES), not a hardcoded list: the old list offered MEMORY and STATE, which no log() call ever produces, so either pick emptied the console permanently. */}
                <select className="bg-gray-900 border border-gray-700 rounded text-sm min-w-0" value={ui.consoleCategory} aria-label="Filter events by category" onChange={e => ui.set({ consoleCategory: e.target.value })}><option>All</option>{EVENT_CATEGORIES.map(c => <option key={c}>{c}</option>)}</select>
                {/* Clear asks before discarding the log, like Reset,
                    Load and Save-overwrite ask before discarding
                    theirs: it used to empty the console and Event
                    Log on the click alone, so hitting it by mistake
                    — it sits beside Collapse, the button reached for
                    to hide the console — silently destroyed the
                    whole log with no dialog at all and no way back,
                    measured in a browser probe at 1400x900 (60
                    events in the console, Clear clicked with every
                    dialog dismissed: no dialog appeared and the
                    console read "No events to show."). The confirm
                    comes only once a visible log is known to exist,
                    so clearing an already-empty log still just
                    clears, and before clearEvents() runs, so
                    dismissing it leaves the log untouched. */}
                <button className="text-xs px-2 py-1 bg-gray-800 rounded" onClick={() => { if (logEvents.length && !window.confirm('Clear the event log? The cleared events will be discarded.')) return; engine.clearEvents(); ui.set({ clearedEvents: new Set(engine.events.map(e => e.id)) }); ui.sync() }}>Clear</button>
                <button ref={consoleToggleRef} className="text-xs px-2 py-1 bg-gray-800 rounded" aria-label="Collapse event console" onClick={() => toggleFocus(consoleToggleRef, { consoleCollapsed: true })}>Collapse</button>
              </div>
              {/* The event list is a named, focusable region, like the
                  Agents/Event Log pane (see listView): its rows are
                  plain text with no focusable descendant, so Chrome
                  made the overflowing list a Tab stop, but as a
                  generic div it had no role or name and was absent
                  from the accessibility tree — Tab landed on an
                  unnamed box around the list, measured in a browser
                  probe at 1400x900. */}
              <div className="flex-1 min-h-16 overflow-auto px-3 py-1 font-mono text-xs" tabIndex={0} role="region" aria-label="Event list">
                {consoleMatches.length > consoleEvents.length && <p className="text-gray-400">Showing the newest {consoleEvents.length} of {consoleMatches.length} events — narrow the search/filter to see older ones.</p>}
                {consoleEvents.length === 0 && <p className="text-gray-400">{ui.consoleSearch || ui.consoleCategory !== 'All' ? 'No events match this search/filter.' : 'No events to show.'}</p>}
                {consoleEvents.map(e => <p key={e.id}>[{e.time}] [{e.category}] {e.agentName}: {e.message}</p>)}
              </div>
            </section>
          )}
          {ui.consoleCollapsed && <button ref={consoleToggleRef} className="px-3 py-1 border-t border-gray-800 text-xs text-left" onClick={() => toggleFocus(consoleToggleRef, { consoleCollapsed: false })}>▶ Show Event Console</button>}
        </main>
        {!ui.rightCollapsed && sel && (
          <aside className="w-80 border-l border-gray-800 p-3 overflow-auto shrink-0 max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:z-40 max-lg:max-w-[85vw] max-lg:bg-[#0a0a0b] max-lg:shadow-2xl" aria-label="Agent Inspector">
            <div className="flex justify-between"><h2 className="font-semibold">Agent Inspector</h2><button ref={rightToggleRef} className="text-xs underline" aria-label="Collapse agent inspector panel" onClick={() => toggleFocus(rightToggleRef, { rightCollapsed: true })}>Collapse</button></div>
            <div className="flex items-center gap-2 mt-2"><AgentAvatar role={sel.role} index={agents.indexOf(sel)} size={32} /><div><p className="font-bold">{sel.name}</p><p className="text-sm text-gray-400">{sel.role} · {sel.state}{sel.paused ? ' · Paused' : ''}</p></div></div>
            <p className="text-sm mt-3">Activity: {sel.activity}</p>
            <p className="text-sm">Position: ({Math.round(sel.pos.x)}, {Math.round(sel.pos.y)}) → Destination: {sel.dest ? `(${sel.dest.x}, ${sel.dest.y})` : '—'}</p>
            <p className="text-sm">Goal: {sel.goal} · Intention: {sel.intention}</p>
            <p className="text-sm mt-2">Thought: “{sel.thought}”</p>
            {(['energy', 'hunger', 'mood', 'sociability', 'confidence'] as const).map(k => <p key={k} className="text-sm capitalize">{k}: {Math.round(sel[k])}%</p>)}
            <div className="flex flex-wrap gap-2 mt-3">
              <button className="px-2 py-1 bg-gray-800 rounded text-sm" onClick={() => { ui.set({ view: 'City', ...closeDrawers() }); focusAgent(sel.id); if (narrowAtLoad()) focusView('City') }}>Follow in City</button>
              {/* View Memories opens the Memories view filtered to this
                  agent: it used to switch views only, leaving whatever
                  search was already there (or none), so the button in
                  Alice's inspector showed the whole city's memories —
                  or a stale search for someone else — instead of hers.
                  The filter is the owner id, not the name alone: the
                  memory search is a substring match over summary, owner
                  and participants, so filtering by name returned every
                  conversation's mirror rows as well — and for Ian every
                  memory mentioning Diana, since "ian" is a substring of
                  "Diana" (168 rows listed for his 60 memories after
                  20,000 minutes). The name stays in the search box as
                  the filter's label; typing there clears the owner. */}
              <button className="px-2 py-1 bg-gray-800 rounded text-sm" onClick={() => { ui.set({ view: 'Memories', memorySearch: sel.name, memoryOwnerId: sel.id, ...closeDrawers() }); if (narrowAtLoad()) focusView('Memories') }}>View Memories</button>
              <button className="px-2 py-1 bg-gray-800 rounded text-sm" onClick={() => { sel.paused = !sel.paused; ui.sync() }}>{sel.paused ? 'Resume Agent' : 'Pause Agent'}</button>
              <button className="px-2 py-1 bg-gray-800 rounded text-sm" onClick={() => { engine.resetAgent(sel.id); ui.sync() }}>Reset Agent</button>
            </div>
            <h3 className="font-semibold mt-4">Relationships</h3>
            {Object.entries(sel.relationships).length === 0 ? <p className="text-sm text-gray-400">No relationships yet — talk to someone in the park or cafe.</p> : Object.entries(sel.relationships).map(([id, v]) => <p key={id} className="text-sm">{agentName(id)}: {v}/100</p>)}
            <h3 className="font-semibold mt-4">Recent Memories</h3>
            {recentMemories.length === 0 && <p className="text-sm text-gray-400">No memories yet.</p>}
            {recentMemories.map(m => <p key={m.id} className="text-sm py-1 border-b border-gray-800">{m.summary}</p>)}
            <h3 className="font-semibold mt-4">Recent Actions</h3>
            {sel.recentActions.length === 0 && <p className="text-sm text-gray-400">No actions yet.</p>}
            {sel.recentActions.map((a, i) => <p key={i} className="text-sm">{a}</p>)}
            <label className="block mt-4 text-sm">Sociability: {sel.personality.sociability}<input type="range" min={0} max={100} value={sel.personality.sociability} onChange={e => { engine.setSociability(sel.id, Number(e.target.value)); ui.sync() }} className="w-full" /></label>
          </aside>
        )}
        {ui.rightCollapsed && sel && <button className="w-8 shrink-0 border-l border-gray-800 text-xs min-h-[44px] [writing-mode:vertical-rl] max-lg:relative max-lg:z-50 max-lg:bg-[#0a0a0b]" aria-label="Show agent inspector panel" ref={rightToggleRef} onClick={() => toggleFocus(rightToggleRef, openRight())}>◀ Inspector</button>}
      </div>
      {showAdd && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50" role="dialog" aria-modal="true" aria-label="Add agent" onMouseDown={e => { backdropPressRef.current = e.button === 0 && e.target === e.currentTarget }} onMouseUp={e => { const pressed = backdropPressRef.current; backdropPressRef.current = false; if (e.button === 0 && e.target === e.currentTarget && pressed) closeAdd() }}>
          {/* The panel caps its height as well as its width and
              scrolls inside itself: uncapped it measures 464px, so
              on an 844x390 landscape phone the centred panel spanned
              y -37..427 — title clipped off the top, Cancel/Create
              Agent at y 378..410 mostly below the viewport, and no
              scrollable ancestor (the root is overflow-hidden) to
              reach them. */}
          {/* The panel is a form, not a plain div: with no form and
              Create Agent a plain onClick button, typing a name and
              pressing Enter — the standard submit for a dialog whose
              first field is auto-focused — did nothing at all, the
              dialog staying open with no agent created (measured in
              a browser probe). Submitting runs submitAdd, so Enter
              creates the agent (or shows its validation error);
              Create Agent is the submit button with no onClick of
              its own, which would run submitAdd twice per click, and
              Cancel is type="button" so it can never submit. */}
          <form className="bg-gray-900 border border-gray-700 rounded p-4 w-96 max-w-[calc(100vw-2rem)] max-h-[calc(100dvh-2rem)] overflow-y-auto space-y-3" onSubmit={e => { e.preventDefault(); submitAdd() }}>
            <h2 className="font-bold text-lg">Add Agent</h2>
            <label className="block text-sm">Name<input id="add-agent-name" aria-required="true" aria-invalid={formError && errorField === 'name' ? true : undefined} aria-describedby={formError && errorField === 'name' ? 'add-agent-error' : undefined} className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1 mt-1" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} autoFocus /></label>
            <label className="block text-sm">Occupation<input id="add-agent-role" aria-required="true" aria-invalid={formError && errorField === 'role' ? true : undefined} aria-describedby={formError && errorField === 'role' ? 'add-agent-error' : undefined} className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1 mt-1" value={form.role} onChange={e => setForm({ ...form, role: e.target.value })} /></label>
            <label className="block text-sm">Starting location<select className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1 mt-1" value={form.locationId} onChange={e => setForm({ ...form, locationId: e.target.value })}>{LOCATIONS.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
            <label className="block text-sm">Energy: {form.energy}<input type="range" min={0} max={100} value={form.energy} onChange={e => setForm({ ...form, energy: Number(e.target.value) })} className="w-full" /></label>
            <label className="block text-sm">Mood: {form.mood}<input type="range" min={0} max={100} value={form.mood} onChange={e => setForm({ ...form, mood: Number(e.target.value) })} className="w-full" /></label>
            <label className="block text-sm">Sociability: {form.sociability}<input type="range" min={0} max={100} value={form.sociability} onChange={e => setForm({ ...form, sociability: Number(e.target.value) })} className="w-full" /></label>
            {formError && <p id="add-agent-error" className="text-red-400 text-sm" role="alert">{formError}</p>}
            <div className="flex gap-2 justify-end"><button type="button" className="px-3 py-1 bg-gray-800 rounded" onClick={closeAdd}>Cancel</button><button type="submit" className="px-3 py-1 bg-emerald-700 rounded">Create Agent</button></div>
          </form>
        </div>
      )}
    </div>
  )
}
