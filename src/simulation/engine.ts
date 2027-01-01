import { astar } from './pathfinding'
import { mulberry32, pick } from './rng'
import { LOCATIONS, walkableGrid, GRID_W, GRID_H, locationAt } from './map'
import type { Agent, AgentState, Location, Memory, SimEvent } from './types'

const SEED_AGENTS: Array<[string, string, number, number, number, number, string, string]> = [
  // name, role, sociability, energyNeed, curiosity, routine, home, workplace
  ['Alice', 'Software Developer', 55, 60, 80, 85, 'residential', 'office'],
  ['Bob', 'Chef', 70, 70, 50, 70, 'residential', 'restaurant'],
  ['Charlie', 'Student', 80, 40, 90, 40, 'residential', 'park'],
  ['Diana', 'Artist', 65, 50, 95, 30, 'residential', 'park'],
  ['Ethan', 'Shopkeeper', 60, 65, 40, 90, 'residential', 'shop'],
  ['Fiona', 'Office Worker', 45, 60, 50, 95, 'residential', 'office'],
  ['George', 'Retired Resident', 75, 30, 60, 60, 'residential', 'park'],
  ['Hannah', 'Doctor', 50, 75, 70, 85, 'residential', 'townhall'],
  ['Ian', 'Bus Driver', 55, 70, 30, 90, 'residential', 'bus'],
  ['Jack', 'Teacher', 65, 60, 75, 85, 'residential', 'townhall'],
  ['Kayla', 'Designer', 70, 50, 90, 50, 'residential', 'office'],
  ['Leo', 'Security Guard', 35, 80, 30, 95, 'residential', 'townhall'],
  ['Mia', 'Barista', 85, 55, 60, 70, 'residential', 'cafe'],
  ['Noah', 'Engineer', 40, 65, 85, 80, 'residential', 'office'],
  ['Olivia', 'Nurse', 60, 75, 55, 85, 'residential', 'townhall'],
  ['Peter', 'Baker', 55, 70, 45, 90, 'residential', 'restaurant'],
  ['Quinn', 'Writer', 45, 40, 95, 35, 'residential', 'cafe'],
  ['Rosa', 'Florist', 75, 50, 70, 60, 'residential', 'shop'],
  ['Sam', 'Courier', 50, 80, 40, 70, 'residential', 'bus'],
  ['Tara', 'Musician', 85, 45, 90, 25, 'residential', 'park'],
  ['Uma', 'Accountant', 35, 60, 50, 95, 'residential', 'office'],
  ['Victor', 'Mechanic', 45, 75, 50, 80, 'residential', 'shop'],
  ['Wendy', 'Librarian', 50, 45, 85, 80, 'residential', 'townhall'],
  ['Yusuf', 'Student', 80, 40, 85, 45, 'residential', 'cafe'],
]
const COLORS = ['#e11d48', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#ec4899', '#14b8a6', '#f97316']

// Every state live operation can ever produce. restore() used to accept
// any string as an agent's state, so a hand-edited save with state
// 'Dancing' loaded: the agent then stood in a bogus state for the
// whole activity window (99 minutes in a probe), the exhaustion
// interrupt never fired for it — it only covers the four known active
// states — so it sat at 0 energy for 101 of 120 minutes, and when the
// window passed complete() logged "completed work" for a shift it
// never worked. A genuine Working agent in the same setup is
// interrupted after 19 minutes and sent home to rest. A state outside
// this list is a malformed agent entry, rejected like any other.
// 'Waiting' is deliberately absent: pickGoal's Commute candidate
// produces 'Commuting' (activity "Waiting for the bus"), and nothing
// in live operation ever sets 'Waiting' — but the list used to carry
// it, so a hand-edited Waiting agent at the bus stop loaded with a
// Commute target and evaded the exhaustion interrupt exactly like
// 'Dancing' did (119 minutes at 0 energy in a probe, against 0 for a
// Commuting agent, whose interrupt fires on the first tick), then
// banked the Commute completion when its window passed.
// Exported for the registry's state filter: the filter's options are
// this fixed list, not the states agents happen to be in right now
// (see App.tsx) — every state is absent city-wide for long stretches,
// so a derived option list loses the selected state mid-filter.
export const AGENT_STATES: readonly AgentState[] = ['Idle', 'Walking', 'Commuting', 'Working', 'Eating', 'Resting', 'Socializing', 'Shopping', 'Sleeping', 'Conversing']

// Every category log() can ever emit: MOVEMENT on arrival, SOCIAL on
// a conversation, GOAL on a completion, SYSTEM when an agent joins.
// The event console's category filter used to hardcode two more —
// MEMORY and STATE, leftovers in the SimEvent union that no log()
// call ever produced — so picking either emptied the console
// permanently: a filter option that can never match anything, in a
// city with hundreds of events. Exported for the console's filter
// the way AGENT_STATES is exported for the registry's, so the
// options are exactly the categories live operation produces.
export const EVENT_CATEGORIES: readonly SimEvent['category'][] = ['MOVEMENT', 'SOCIAL', 'GOAL', 'SYSTEM']

// Every memory type addMemory can ever write: tryPair writes the
// episodic pair and the relationship pair for a conversation, and
// nothing else in live operation creates a memory. The Memory union
// used to carry two more — 'semantic' and 'short-term', leftovers
// with no writer — and restore() accepted any string as a memory's
// type, so a hand-edited save loaded a '[banana]' row the Memories
// view displayed verbatim forever. A type outside this list is a
// row live operation cannot produce, dropped like a forged event
// category.
export const MEMORY_TYPES: readonly Memory['type'][] = ['episodic', 'relationship']

// The goal each activity target state belongs to, read off pickGoal's
// candidate list (Work -> Working, Eat -> Eating, ...). Live operation
// sets goal and _target together in setGoal, so a saved target always
// agrees with the agent's goal and (outside Walking and the
// conversation cases) with its state. restore() used to validate the
// two independently, so a hand-edited save with goal 'Eat' on a
// Working agent at the office loaded — and complete() then paid the
// Working reward while logging "completed eat" and recording
// "Eat at Office Building". A target whose state is not an activity
// state at all (Idle, Walking, Conversing) is the same class of
// malformed target: arrive() would set the agent to it, and a
// Walking target stranded the agent "Walking" in place for the whole
// saved duration before completing a goal it never arrived at.
const GOAL_FOR_TARGET_STATE: Record<string, string> = { Working: 'Work', Eating: 'Eat', Resting: 'Rest', Sleeping: 'Sleep', Socializing: 'Socialize', Shopping: 'Shop', Commuting: 'Commute' }

// The locations each activity target state can happen at, read off
// pickGoal's candidate list (Eat -> restaurant/cafe, Rest/Sleep ->
// residential, Socialize -> park/cafe, Shop -> shop, Commute ->
// bus). Working is per-agent — its location is the agent's own
// workplace — so it is checked against a.workplace instead of this
// list. restore() used to canonicalize a saved target's location
// object by id without checking the location suits the activity,
// so a hand-edited save with a Working target at Central Park on an
// office worker loaded: the position repair then stood the agent on
// the park entrance to match its target, and complete() logged
// "Work at Central Park" and banked the shift's confidence for a
// shift at a place the agent never works — the same phantom
// completion the missing-target repair closed, reached through the
// target itself. An Eating target at the office banked a meal's
// hunger reward there the same way.
const LOCATIONS_FOR_TARGET_STATE: Record<string, string[]> = { Eating: ['restaurant', 'cafe'], Resting: ['residential'], Sleeping: ['residential'], Socializing: ['park', 'cafe'], Shopping: ['shop'], Commuting: ['bus'] }

// The activity text each activity target state carries, read off
// pickGoal's candidate list (Eat -> 'Eating', Rest -> 'Resting at
// home', ...). Working is per-location — `Working at ${loc.name}` —
// so it is built from the canonical location instead of this list.
// restore() used to canonicalize a saved target's location by id
// but keep its activity text verbatim, so a hand-edited Working
// target with activity 'Eating pizza' loaded: arrive() and the
// Socializing resume copy the target's activity onto the agent, so
// the inspector showed "Activity: Eating pizza" against state
// Working for the whole shift — indefinitely while the agent was
// paused, since a paused agent never completes the activity that
// would overwrite it. A real save is never touched: pickGoal only
// ever builds targets with these activity texts.
const ACTIVITY_FOR_TARGET_STATE: Record<string, string> = { Eating: 'Eating', Resting: 'Resting at home', Sleeping: 'Sleeping', Socializing: 'Socializing', Shopping: 'Shopping', Commuting: 'Waiting for the bus' }

// The thought an agent carries while doing an activity: the activity
// text plus where it happens — unless the activity already names the
// place. Working's activity is `Working at ${loc.name}` and
// Resting's is 'Resting at home', so appending ` at ${loc.name}`
// unconditionally (as arrive() and the restore display repair both
// did) produced "Working at Office Building at Office Building."
// for every Working agent — all 59,778 Working agent-minutes in a
// 10k-minute probe — and "Resting at home at Residential District."
// for every Resting one, shown verbatim in the inspector's Thought
// line. Activities with no place phrase of their own keep the
// location suffix ("Eating at Restaurant.", "Waiting for the bus
// at Bus Stop.").
const activityThought = (activity: string, locName: string) => activity.includes(' at ') ? `${activity}.` : `${activity} at ${locName}.`

// The duration each activity target state lasts, read off pickGoal's
// candidate list (Work 90, Eat 30, Rest 60, Sleep 120, Socialize 40,
// Shop 25, Commute 15). restore() canonicalizes a saved target's
// location and activity text to what pickGoal builds, but its
// duration only got a generic 1..240 clamp and a saved activity
// window only a simMinutes+240 clamp — so a hand-edited save could
// stretch any activity to four hours: an Eating agent ate for 240
// minutes instead of 30 with hunger rising the whole meal, a
// Commuting agent waited 240 instead of 15 (the exhaustion
// interrupt only cuts it at zero energy, so a rested agent waited
// the full four hours), and a Walking agent arrived into the same
// stretched window through its forged durationMin. Live durations
// are fixed per state, so a restored duration takes the state's
// own value and a target holder's remaining window is clamped to
// it, the way the activity text is canonicalized above. A real
// save is never touched: arrive() sets the window exactly one
// duration out and it only shrinks from there (a paused agent's
// window shifts with the clock, preserving the remainder).
const DURATION_FOR_TARGET_STATE: Record<string, number> = { Working: 90, Eating: 30, Resting: 60, Sleeping: 120, Socializing: 40, Shopping: 25, Commuting: 15 }

// Where each role works, read off the seed table: a role's workplace is
// the location its seeded agents work at (Chef -> restaurant, Bus
// Driver -> bus, Barista -> cafe, ...). addAgent used to hardcode
// workplace: 'office' for every new agent, so a Chef added from the
// Add Agent form walked to the Office Building to work and a Bus
// Driver never went near the bus stop. First seeded occurrence wins
// for the one role with two workplaces (Student: Charlie works at the
// park, Yusuf at the cafe); a role the seed table never uses falls
// back to the office.
// Null-prototype maps: roles are free text from the Add Agent form,
// so a role naming an Object.prototype member must miss these
// lookups, not read back the inherited value — 'Constructor'
// lowercases to 'constructor' and canonicalRole stored the Object
// constructor function itself as the agent's role (sprite rendering
// threw on it, and snapshot()'s JSON round-trip dropped it, so the
// saved world refused to load), while 'toString' kept its spelling
// but got the inherited function as its workplace and the first
// decision tick threw on the undefined location. restore() already
// rejects prototype-member agent ids for the same reason.
const WORKPLACE_BY_ROLE: Record<string, string> = Object.create(null)
for (const [, role, , , , , , work] of SEED_AGENTS) WORKPLACE_BY_ROLE[role] ??= work
// Every workplace the seed table gives a role, for restore(): Student
// legitimately has two (Charlie park, Yusuf cafe), so a restored
// Student may keep either, while every other role has exactly one.
const WORKPLACES_BY_ROLE: Record<string, string[]> = Object.create(null)
for (const [, role, , , , , , work] of SEED_AGENTS) { const list = WORKPLACES_BY_ROLE[role] ??= []; if (!list.includes(work)) list.push(work) }

// Role spellings are matched case-insensitively: the Add Agent form
// takes free text, so 'chef' or 'BUS DRIVER' missed the verbatim
// WORKPLACE_BY_ROLE lookup and silently fell back to the office — the
// same silent-fallback failure the blank-role fix guarded against —
// and got a hashed fallback sprite instead of the role's palette.
// Internal spacing is collapsed the same way: 'Bus  Driver' (a double
// space, or a tab from pasted text) missed the lookup just as surely,
// worked at the office, and sat in the role filter as a second,
// identical-looking 'Bus Driver' beside Ian's. The canonical seed
// spelling is what gets stored, so the registry, role filter and
// sprite all agree; a genuinely unknown role keeps the typed spelling
// (spacing collapsed, so its filter entry is one) and the office
// fallback.
const ROLE_BY_LOWER: Record<string, string> = Object.create(null)
for (const role of Object.keys(WORKPLACE_BY_ROLE)) ROLE_BY_LOWER[role.toLowerCase()] = role
// NFKC too: 'José' with a composed é and 'Jose' + combining acute
// render identically but compared unequal, so the decomposed
// spelling passed the duplicate-name check beside its twin and a
// decomposed 'Café Owner' split the role filter and sprite palette
// the same way case and spacing once did. Compatibility forms are
// the same hole one step wider — pasted text carries fullwidth
// letters ('Ｃｈｅｆ', from a CJK keyboard) and ligatures
// ('Oﬃce Worker', from a PDF), which NFC left verbatim, so the
// fullwidth Chef missed the seed lookup and worked at the office
// and the ligature role split the filter; NFKC folds those to the
// plain spelling and still composes accents. The curly apostrophe
// word processors and phone autocorrect substitute (U+2018/U+2019)
// is the same hole again — NFKC leaves it, so a pasted 'O\u2019Brien'
// passed the duplicate check beside "O'Brien" and a
// 'Children\u2019s Teacher' split the role filter and palette — so
// it folds to the straight apostrophe a keyboard types. Invisible
// format characters pasted text carries (zero-width space from web
// pages, soft hyphen from PDFs, word joiner, bidi controls) are the
// same hole with nothing to see: a name of only U+200B passed the
// form's trim-based required check and created a blank agent,
// 'Alice\u200b' passed the duplicate check beside Alice, and
// 'Ch\u00adef' missed the seed lookup and split the filter — so they
// strip. The bidi marks themselves (U+200E/U+200F, inserted around
// mixed-direction text), the invisible math operators
// (U+2061-2064) and the deprecated format controls (U+206A-206F)
// were the same hole the embeddings left: a name of only U+200E
// created a blank agent and 'Chef\u200f' split the filter — so
// they strip too. Variation selectors (U+FE00-U+FE0F, the U+FE0F
// pasted emoji text carries) render as nothing on their own and
// were the same hole again — so they strip too. The rest of the
// default-ignorable set was still open the same way: the Hangul
// fillers (U+3164/U+FFA0, the classic blank-name characters, and
// U+115F/U+1160 they normalize to), the whole tag plane
// (U+E0000-U+E0FFF: the language tag and tag characters
// subdivision flag emoji carry, the variation-selector
// supplement, and the unassigned gaps between them, which are
// default-ignorable like the assigned parts and measure zero
// width — a name of only U+E0000 created a blank agent and
// 'Chef' plus U+E0080 split the filter), Mongolian free
// variation selectors and vowel separator (U+180B-U+180F), Khmer
// inherent aq/aa (U+17B4/U+17B5), interlinear annotation anchors
// (U+FFF9-U+FFFB), shorthand format controls (U+1BCA0-U+1BCA3) and
// musical format controls (U+1D173-U+1D17A) — a name of only U+3164
// created a blank agent and 'Chef' plus a tag character split the
// filter — so they strip too, closing the set. ZWNJ/ZWJ stay:
// Indic and Persian names and emoji need them. The C0/C1 control
// characters pasted terminal and log text carries (BEL, ESC, DEL)
// are the same hole outside that set — a name of only U+0007
// created a blank agent and 'Chef' plus BEL split the filter — so
// they strip too; the whitespace controls (U+0009-U+000D) stay for
// the spacing collapse below, so 'Mary\tJane' stores spaced.
// The hyphen variants pasted text carries (U+2010, and U+2011, Word's
// non-breaking hyphen) are the curly apostrophe's twin — NFKC leaves
// both, so a pasted 'Anne\u2011Marie' passed the duplicate check beside
// 'Anne-Marie' and a 'Dog\u2010Walker' split the role filter and palette
// beside 'Dog-Walker' — so they fold to the ASCII hyphen a keyboard
// types. En/em dashes stay: they are punctuation, not hyphens. The
// curly double quotes (U+201C/U+201D) the same autocorrect puts
// around a nickname are the apostrophe's other twin — a pasted
// 'James \u201cJim\u201d' passed the duplicate check beside 'James "Jim"'
// and a 'Night \u201cOwl\u201d Guard' split the role filter and palette — so
// they fold to the straight double quote a keyboard types. The
// braille blank (U+2800) is the same hole outside the format
// set: an empty braille cell renders blank, is not whitespace to
// trim() or \s, and NFKC leaves it, so a name of only U+2800
// created a blank agent and 'Chef' plus U+2800 missed the seed
// lookup and split the filter — so it strips too. ZWNJ/ZWJ
// (U+200C/U+200D) still stay inside a real name, but a name or
// role of only joiners renders as nothing, so collapseWs below
// collapses that to empty for the required checks to reject.
// Combining marks are the same hole with a visible speck: they
// stay on their base letters, but a name or role of only marks
// (accents, vowel signs, tone marks) has no base character to
// attach to and renders as a few floating marks, so collapseWs
// collapses that to empty too. Two gaps in the invisible set were
// still open the same way: U+2065, the unassigned default-ignorable
// between the invisible operators and the bidi isolates, and
// U+FFF0-U+FFF8, the unassigned specials before the annotation
// anchors, plus U+FFFC, the object replacement character rich-text
// paste carries where an embedded object sat (zero width, no ink)
// — a name of only U+2065 or U+FFFC created a blank agent and
// 'Chef' plus U+FFFC missed the seed lookup and split the filter
// — so they strip too.
const INVISIBLE = /[\u0000-\u0008\u000e-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f-\u1160\u17b4-\u17b5\u180b-\u180f\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\u2800\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\ufffc\u{1bca0}-\u{1bca3}\u{1d173}-\u{1d17a}\u{e0000}-\u{e0fff}]/gu
// Case-insensitive comparison folds Greek final sigma too:
// toLowerCase() keeps ς (U+03C2) distinct from σ (U+03C3) though both
// are case variants of Σ and Unicode case folding maps ς to σ, so a
// σ-final spelling (what a Greek keyboard's sigma key types) passed
// the duplicate check beside the ς-final name and split the role
// filter the same way case once did. German sharp s is the same
// hole: full case folding maps ß to ss (SS is how ß is usually
// uppercased), so 'STRASSE' — the uppercase of 'Straße' — passed the
// duplicate check beside it and a 'STRASSENKEHRER' split the role
// filter beside 'Straßenkehrer'; search already folded ß, the
// comparisons did not. Capital ẞ lowercases to ß, so one replace
// covers it. Storage keeps the typed spelling — ς and ß are the
// correct forms — only comparisons fold. Turkish dotted capital I
// (İ, U+0130) is the same hole: it is the uppercase of i, but
// toLowerCase() maps it to i plus a combining dot above (U+0307),
// so 'İREM' passed the duplicate check beside 'irem' and an
// 'İŞÇİ' split the role filter beside 'işçi', hashing to a
// different sprite palette; search already folded İ to i. The
// i-plus-dot sequence folds to plain i, which also covers a name
// typed in that decomposed form. Modifier-letter apostrophes are
// the same hole: U+02BB (ʻokina, the correct Hawaiian spelling)
// and U+02BC (ʼ, the apostrophe letter in Ukrainian and other
// orthographies) are what pasted text carries where a keyboard
// types the straight apostrophe, so 'Hawaiʻi' passed the duplicate
// check beside "Hawai'i" and a 'Childrenʼs Teacher' split the
// role filter beside "Children's Teacher", hashing to a different
// sprite palette. Storage keeps the typed spelling — ʻ and ʼ are
// the correct forms, like ς and ß — only comparisons fold.
const caseKey = (s: string) => s.toLowerCase().replace(/ς/g, 'σ').replace(/ß/g, 'ss').replace(/i\u0307/g, 'i').replace(/[\u02bb\u02bc]/g, "'")
const collapseWs = (s: string) => { const c = s.normalize('NFKC').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2010\u2011]/g, '-').replace(INVISIBLE, '').trim().replace(/\s+/g, ' '); return /^[\u200c\u200d \p{M}]+$/u.test(c) ? '' : c }
const canonicalRole = (role: string) => { const collapsed = collapseWs(role); return ROLE_BY_LOWER[collapsed.toLowerCase()] ?? collapsed }

let uid = 0
const nid = (p: string) => `${p}-${++uid}-${Date.now().toString(36)}`

export class SimEngine {
  agents: Agent[] = []; memories: Memory[] = []; events: SimEvent[] = []
  tick = 0; simMinutes = 8 * 60; seed: number; rng: ReturnType<typeof mulberry32>
  completed = 0; interactions = 0; paused = false; speed = 1
  private grid = walkableGrid(); private conv = new Map<string, { other: string; until: number }>()
  private lastTalk = new Map<string, Map<string, number>>()
  // When each agent last finished a Socializing activity, on the
  // simMinutes timeline. Socialize's utility grows the longer an agent
  // goes without social time (see pickGoal): without it the goal was
  // effectively dead for nearly half the city — 10-14 of 24 agents
  // never socialized once in a 30k-minute probe on four seeds, including
  // the two most sociable agents (Tara 85, Charlie 80), because its
  // fixed utility always lost to a higher fixed one in spare time: Shop
  // (curiosity * 0.8, up to 76) beat it for every curious agent, and
  // Work's off-hours floor (10 + routine * 0.3, up to 38.5) beat it for
  // every agent with sociability under ~48. The Relationships panel
  // showed "No relationships yet" for those agents forever, and the
  // whole city managed only 134-184 conversations in 21 sim-days.
  // The bonus caps at 80: at seed traits 45 was enough (Quinn,
  // 36 + 45 = 81, outbids Shop's 76), but the sociability slider and
  // the Add Agent form can take the base to 0 — and then a 45 cap
  // left Socialize below Shop's floor (curiosity * 0.8, 64 for
  // Alice, 76 for Diana/Quinn, 48 for an added agent) forever:
  // Alice at sociability 20 or less, and an added agent at 0, spent
  // 0 minutes Socializing or Conversing in 30k-minute probes, the
  // dead-goal failure reopened at the slider's low end the way the
  // satiation penalty closed it at 100. A cap above every Shop
  // floor means days alone eventually outbid shopping whatever the
  // slider says, while a single social outing resets it, so in
  // steady state it stays low and never outbids work, meals or sleep
  // the way a flat base would.
  private lastSocial = new Map<string, number>()
  // When each agent last finished a Shopping activity, on the
  // simMinutes timeline. Shop used to score a flat curiosity * 0.8
  // (24-76), and Socialize's floor is sociability * 0.8 before its
  // mood and loneliness bonuses — so for every agent whose
  // sociability exceeds their curiosity, Socialize outbid Shop in
  // every spare hour and Shop could never win at all, not just
  // rarely: on two seeds the same 10 of 24 agents (Bob, Ethan,
  // George, Ian, Leo, Mia, Olivia, Peter, Rosa, Sam) never shopped
  // once in 30k minutes, exactly the agents with sociability >
  // curiosity, while the other 14 shopped 4-66 times each. The
  // Corner Shop was decorative for nearly half the city. Shop now
  // gains the same kind of time-based bonus Socialize has: +1/hour
  // since the agent last finished shopping, capped at 45 — enough
  // for the worst case (Mia: base 48 must clear Socialize's 68 floor
  // plus its +20 low-mood bonus, 88, when she socialized recently;
  // the old cap of 30 left Shop at 78, below that 88, so on seed 777
  // she never shopped once in 30k minutes — the same dead-goal
  // failure the bonus was added to fix) without outbidding a meal at
  // critical hunger (136) or a night's sleep (90+), and it
  // self-limits the way the loneliness bonus does: once the bonus is
  // big enough to win a spare hour, the agent shops and the clock
  // resets.
  private lastShop = new Map<string, number>()
  // When each agent last finished a Commuting activity, on the
  // simMinutes timeline. Commute used to score a flat 45 + routine *
  // 0.3 at rush hour (52.5-73.5), which fixed it city-wide (~340-380
  // trips per 30k minutes) but left it mathematically unwinnable for
  // the 7 agents whose Shop or Socialize floor already beats that
  // maximum — Shop's floor (curiosity * 0.8) for the curious ones
  // (Charlie 72, Diana 76, Kayla 72, Quinn 76, Tara 72, Yusuf 68)
  // and Socialize's floor (sociability * 0.8) for Mia (68 vs her
  // Commute maximum of 66) — so on three seeds those same 7 agents
  // spent exactly 0 minutes Commuting in 30k minutes each, while the
  // other 17 commuted 100-750 minutes each: the bus stop was
  // decorative for nearly a third of the city, the same dead-goal
  // failure Shop had before its fix. Commute now gains the same kind
  // of time-based bonus Shop has: +1/hour since the agent last
  // finished commuting, capped at 30 — enough for the worst case
  // (Quinn: base 55.5 must clear Shop's 76 floor) without outbidding
  // a meal at critical hunger (136), a night's sleep (90+) or a rest
  // when exhausted (up to 110), and it self-limits the way the
  // loneliness and shopping bonuses do: once the bonus is big enough
  // to win a rush hour, the agent commutes and the clock resets.
  // The bonus applies at rush hour only: off-hours the base is 5,
  // and 5 + 30 could otherwise beat Socialize for the least sociable
  // agents and send them to the bus stop at 3am.
  private lastCommute = new Map<string, number>()
  // One no-repeat expiry per (agent, ex-partner) pair, not one per
  // agent: the old single-slot map kept only each agent's MOST RECENT
  // ex-partner, so one intervening conversation with anyone else
  // silently erased the 30-minute window against the previous partner —
  // a pair that just split could re-form inside the window as soon as
  // both had talked to someone else. Entries are keyed by partner, so
  // a map holds at most one entry per other agent and never grows
  // unboundedly; expired entries simply stop blocking.
  // Who each agent last finished a conversation with, and until when a
  // re-pair with that partner is blocked. Without this, release and
  // re-pick happen inside one decision tick: both ex-partners are still
  // standing at the same entrance, both re-pick Socialize there, arrive()
  // runs instantly (already at the entrance) and pairs them again — so
  // the same pair chains 10-minute conversations back-to-back with no
  // visible break, looking like one endless conversation (31+ ticks
  // observed for a 10-minute timer) instead of ever dispersing.
  constructor(seed = 20261028) {
    this.seed = seed; this.rng = mulberry32(seed); this.seedAgents()
    // Agents start with a goal, not Idle: without this the first screen
    // shows 24 idle agents and zero events until the first decision tick.
    for (const a of this.agents) this.pickGoal(a)
  }
  get hour() { return Math.floor(this.simMinutes / 60) % 24 }
  timeStr() { const h = this.hour, m = this.simMinutes % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}` }
  private log(category: SimEvent['category'], agent: Agent | null, loc: Location | null, message: string) {
    const e: SimEvent = { id: nid('ev'), tick: this.tick, time: this.timeStr(), category, agentId: agent?.id ?? null, agentName: agent?.name ?? 'System', locationId: loc?.id ?? null, message }
    this.events.unshift(e)
    if (this.events.length > 500) {
      // Pruning must spare events a live memory links to. The a72a16b
      // fix made arrive() link each conversation memory to the event
      // just logged, but the 500-event cap then pruned those SOCIAL
      // events away while their memories survived — after a long run
      // every memory's sourceEventId named an event that no longer
      // existed in engine.events (327/327 dangling in a 30k-minute
      // probe). Once a memory itself is pruned (cap 1000) its event
      // becomes droppable again, so the log stays bounded at 500 plus
      // the number of live memories.
      const referenced = new Set(this.memories.map(m => m.sourceEventId))
      const kept = this.events.filter((ev, i) => i < 500 || referenced.has(ev.id))
      this.events.length = 0; this.events.push(...kept)
    }
    return e
  }
  /** Clear the event log the way the console's Clear button means it:
   * drop every event no live memory links to, but keep the ones memories
   * reference. The button used to do `events.length = 0`, which left
   * every memory's sourceEventId dangling (102/102 in a 6k-minute
   * probe) — the same broken link the log-cap and snapshot retention
   * rules were added to prevent. A memory outlives its source event
   * only by being pruned itself (cap 1000); clearing the log must not
   * orphan it first. */
  clearEvents() {
    const referenced = new Set(this.memories.map(m => m.sourceEventId))
    this.events = this.events.filter(ev => referenced.has(ev.id))
  }
  private addMemory(owner: Agent, type: Memory['type'], summary: string, importance: number, valence: number, agentIds: string[], loc: Location | null, sourceEventId: string, tags: string[]) {
    const m: Memory = { id: nid('mem'), ownerId: owner.id, type, tick: this.tick, agentIds, locationId: loc?.id ?? null, summary, importance, valence, sourceEventId, tags }
    this.memories.unshift(m); if (this.memories.length > 1000) this.memories.length = 1000; return m
  }
  relevantMemories(agentId: string, otherId?: string): Memory[] {
    const scored = this.memories.filter(m => m.ownerId === agentId).map(m => {
      let s = m.importance * 10 - (this.tick - m.tick) * 0.2
      if (otherId && m.agentIds.includes(otherId)) s += 50
      return { m, s, why: otherId && m.agentIds.includes(otherId) ? 'Same participant + recent + important' : 'Recent + important' }
    }).sort((a, b) => b.s - a.s)
    return scored.slice(0, 5).map(x => x.m)
  }
  relevanceWhy(m: Memory, otherId?: string) { return otherId && m.agentIds.includes(otherId) ? 'Shares a participant with this agent' : `Importance ${m.importance}, tick ${m.tick}` }
  /** Who an agent is currently conversing with, or null when it is not
   * in a conversation. The conv map is the only record of pairings
   * (tryPair writes both sides together), and the renderer needs the
   * partner to orient conversing sprites toward each other instead of
   * leaving them facing their direction of arrival. A restored
   * Conversing agent whose timers a load cleared has no entry until
   * the release guard runs, so it reports null for that one tick. */
  conversationPartner(id: string): string | null { return this.conv.get(id)?.other ?? null }
  private seedAgents() {
    this.agents = SEED_AGENTS.map(([name, role, soc, en, cur, routine, home, work], i) => {
      const loc = LOCATIONS.find(l => l.id === home)!
      // Spawn on the entrance itself: entrance tiles are walkable, the tile
      // beside an entrance can be a building tile, which made A* return [].
      return { id: `agent-${i}-${name.toLowerCase()}`, name, role, color: COLORS[i % COLORS.length], personality: { sociability: soc, energyNeed: en, curiosity: cur, routine }, pos: { ...loc.entrance }, dest: null, path: [], state: 'Idle' as AgentState, activity: 'Arriving in Smallville', goal: 'Settle in', intention: 'Find a routine', thought: 'Just arrived in Smallville.', energy: 60 + Math.floor(this.rng() * 30), hunger: Math.floor(this.rng() * 40), mood: 60 + Math.floor(this.rng() * 30), sociability: soc, confidence: 55 + Math.floor(this.rng() * 30), home, workplace: work, paused: false, activityUntil: 0, cooldownUntil: 0, relationships: {}, recentActions: [] } as Agent
    })
    // The loneliness clock starts at spawn: an agent that never
    // socializes must accrue the bonus from its first day, not from a
    // missing map entry (pickGoal treats a missing entry as "just
    // socialized", so without this the bonus stayed 0 forever for the
    // very agents it was meant to rescue).
    for (const a of this.agents) this.lastSocial.set(a.id, this.simMinutes)
    for (const a of this.agents) this.lastShop.set(a.id, this.simMinutes)
    for (const a of this.agents) this.lastCommute.set(a.id, this.simMinutes)
  }
  private locById(id: string) { return LOCATIONS.find(l => l.id === id)! }
  private talkedRecently(aId: string, bId: string) {
    const until = this.lastTalk.get(aId)?.get(bId)
    return until !== undefined && this.simMinutes < until
  }
  private blockRePair(aId: string, bId: string, until: number) {
    let m = this.lastTalk.get(aId); if (!m) { m = new Map(); this.lastTalk.set(aId, m) }
    m.set(bId, until)
  }
  private setGoal(a: Agent, goal: string, loc: Location, state: AgentState, activity: string, durationMin: number) {
    const path = astar(this.grid, { x: Math.round(a.pos.x), y: Math.round(a.pos.y) }, loc.entrance)
    if (!path.length && !(Math.round(a.pos.x) === loc.entrance.x && Math.round(a.pos.y) === loc.entrance.y)) return
    a.goal = goal; a.dest = loc.entrance; a.path = path; a.intention = goal; (a as any)._target = { loc, state, activity, durationMin }
    if (path.length) { a.state = 'Walking'; a.activity = `Walking to ${loc.name}`; a.thought = `Heading to ${loc.name} to ${goal.toLowerCase()}.` }
    // Already at the entrance: arrive now. Previously the state was set
    // directly without activityUntil, so the next decision tick instantly
    // "completed" a goal the agent never spent any time on — and an agent
    // re-picking the same location looped one fake completion per minute.
    else this.arrive(a)
  }
  private pickGoal(a: Agent) {
    const hour = this.hour
    const candidates: Array<[string, Location, AgentState, string, number, number]> = []
    // [goal, location, state, activity, duration, utility]
    const workLoc = this.locById(a.workplace)
    candidates.push(['Work', workLoc, 'Working', `Working at ${workLoc.name}`, 90, (hour >= 9 && hour < 17 ? 70 : 10) + a.personality.routine * 0.3])
    // Starving agents eat first: without the critical-hunger bonus,
    // Sleep's night bonus (90) plus its low-energy term (up to 40)
    // totals 130 and beats a meal at maximum hunger (100 * 1.2 = 120),
    // so a starving, tired agent went to bed instead of eating — agents
    // sat at 100 hunger for up to 117 continuous minutes in a 10k-minute
    // probe, and most nights the whole city slept starving. At hunger
    // 80 the meal scores 96 + 40 = 136, above every other candidate's
    // maximum; below 80 the choice is unchanged.
    // A low-mood agent's needs come before the outing pickGoal
    // prescribes for low mood. Socialize's floor at sociability 100
    // (the inspector slider's maximum) is 80 + 20 low-mood bonus =
    // 120, above Work's daytime maximum for routine >= 85, Rest's
    // 110 maximum and Sleep's usual ~110 at night — so dragging one
    // slider to 100 on a high-routine seed agent closed a trap the
    // +3 outing lift could not break: Eat and Rest only won once
    // hunger/energy were already critical, the hunger >= 80 /
    // energy <= 10 mood dent was the agent's normal state, and the
    // dent held mood under 50 — and Socialize's floor in place —
    // forever. Leo (routine 95) spent 28,889 of 30,000 probe minutes
    // below mood 50 ending at 9, Ethan 27,307, Alice 24,486, Fiona
    // 19,585, and an all-traits-100 added agent 29,026; Mia
    // (routine 70) escaped, which is why the outing lift alone
    // looked sufficient. While mood is low, the need bonuses below
    // trigger before the dent zone instead of inside it — a meal
    // from hunger 55, a rest from energy 40, sleep at night from
    // energy 50 — so the cause of the low mood is fixed first and
    // the agent climbs out (<= ~4,100 low-mood minutes in the same
    // probes). The bonuses are mood-gated, not global: servicing
    // every agent's needs this early pinned city mood at 100 for
    // 44-67% of agent-minutes, while gated it stays at the usual
    // 28-29%, because a healthy city is below mood 50 under 1% of
    // the time. Rest also keeps an unconditional +40 at energy
    // <= 10, the mirror of Eat's critical-hunger bonus: Rest's 110
    // maximum otherwise loses to Shop's 125 (curiosity 100) even at
    // 0 energy, and the exhaustion interrupt's completion sent the
    // agent straight back out.
    candidates.push(['Eat', this.locById(a.hunger > 50 ? 'restaurant' : 'cafe'), 'Eating', 'Eating', 30, a.hunger * 1.2 + (hour === 12 || hour === 19 ? 20 : 0) + (a.hunger >= 80 || (a.mood < 50 && a.hunger >= 55) ? 40 : 0)])
    candidates.push(['Rest', this.locById('residential'), 'Resting', 'Resting at home', 60, (100 - a.energy) * 1.1 + (a.energy <= 10 ? 40 : a.mood < 50 && a.energy <= 40 ? 60 : 0)])
    candidates.push(['Sleep', this.locById('residential'), 'Sleeping', 'Sleeping', 120, (hour >= 22 || hour < 6 ? 90 : 0) + (100 - a.energy) * 0.4 + ((hour >= 22 || hour < 6) && a.mood < 50 && a.energy <= 50 ? 30 : 0)])
    // Social time satiates as well as loneliness accrues: the bonus
    // below is the loneliness term (see lastSocial) minus a satiation
    // penalty of 12 right after an outing, decaying to 0 over six
    // hours. Without it Socialize's floor at sociability 100 (the
    // inspector slider's maximum) is 80, above Work's daytime maximum
    // for routine <= 33 and Shop's maximum for curiosity <= 43 — so
    // dragging Diana's (routine 30) or Tara's (25) slider to 100
    // meant they never worked again (0 Working minutes in 30k-minute
    // probes, against ~7,500 for a typical agent), and Ethan, Ian,
    // Leo and Sam (curiosity 30-40) never shopped, the same dead-goal
    // failure the loneliness/shopping/commuting bonuses fixed at seed
    // traits, reopened by the one trait the user can change. Right
    // after an outing the floor drops to 68, below those maxima, so
    // work and shopping win the next spare hours; six hours later
    // the penalty is gone and the loneliness term rules as before.
    // A flat -12 for twelve hours also fixed it but halved the
    // city's conversations (574 -> 318 in 30k minutes on seed 42);
    // the six-hour decay keeps them at 544.
    const socialHours = (this.simMinutes - (this.lastSocial.get(a.id) ?? this.simMinutes)) / 60
    candidates.push(['Socialize', this.locById(this.rng() > 0.5 ? 'park' : 'cafe'), 'Socializing', 'Socializing', 40, a.personality.sociability * 0.8 + (a.mood < 50 ? 20 : 0) + Math.min(80, socialHours) - 12 * Math.max(0, 1 - socialHours / 6)])
    // Shop used to score 25 + curiosity * 0.2 (29-44), below every other
    // goal's floor — Work is 70+ in the day, Sleep 90+ at night, Rest up
    // to 110, Eat up to 160, Socialize up to 88 — so it could only win
    // in a narrow corner (fed, rested, off-hours, low sociability and
    // low routine at once): 4-23 shopping trips per 30k minutes across
    // the whole city, vs ~3,300 meals, and the Corner Shop was
    // effectively decorative. It now scales with curiosity the way
    // Socialize scales with sociability (24-76), so curious agents shop
    // in their spare hours without it outbidding work, meals or sleep —
    // plus the time-since-last-shop bonus (see lastShop): the flat
    // scaling alone left Shop mathematically unwinnable for the 10
    // agents whose sociability exceeds their curiosity, because
    // Socialize's floor (sociability * 0.8, before its own bonuses)
    // already beats Shop's maximum for them. The cap is 45, not 30:
    // Socialize's floor for the most sociable agent (Mia, 68) plus
    // its +20 low-mood bonus is 88, and a cap of 30 left Mia's Shop
    // at 78 — below it — so on seed 777 she never shopped once in
    // 30k minutes. At 45 her Shop reaches 93 and wins a spare hour
    // when she socialized recently and is in a decent mood.
    candidates.push(['Shop', this.locById('shop'), 'Shopping', 'Shopping', 25, a.personality.curiosity * 0.8 + Math.min(45, (this.simMinutes - (this.lastShop.get(a.id) ?? this.simMinutes)) / 60)])
    // Commute used to score a flat 45 at rush hour (8 and 17) and 5
    // otherwise, below almost every competing utility in its own
    // window — a morning meal scores hunger * 1.2, typically 48-84
    // after a night's sleep, and Socialize, Shop and Rest all clear 45
    // in their usual states — so it could only win for an agent that
    // happened to be fed, rested and unsociable at exactly 8 or 17:
    // 30-38 trips per 30k minutes across the whole city, vs ~3,400
    // meals and ~1,500 work shifts, and 20 of 24 agents never
    // commuted once in 21 sim-days, including Ian the Bus Driver and
    // Sam the Courier, whose workplace is the bus stop itself. The bus
    // stop was effectively decorative, the same dead-goal failure Shop
    // had before its fix. It now scales with routine the way Work does
    // (45 + routine * 0.3, 52.5-73.5 at rush hour), so routine agents
    // commute when they are fed and rested, without outbidding a meal
    // for a hungry agent (Eat reaches 96 + 40 at hunger 80) or sleep
    // and rest when the agent is tired — plus the time-since-last-
    // commute bonus (see lastCommute): the routine scaling alone left
    // Commute mathematically unwinnable for the 7 agents whose Shop
    // or Socialize floor already beats its maximum.
    candidates.push(['Commute', this.locById('bus'), 'Commuting', 'Waiting for the bus', 15, hour === 8 || hour === 17 ? 45 + a.personality.routine * 0.3 + Math.min(30, (this.simMinutes - (this.lastCommute.get(a.id) ?? this.simMinutes)) / 60) : 5])
    candidates.sort((x, y) => y[5] - x[5])
    const [goal, loc, state, activity, dur] = candidates[0]
    this.setGoal(a, goal, loc, state, activity, dur)
  }
  /** Proximity interaction: pair a Socializing agent standing at a
   * location entrance with another Socializing agent at the same
   * entrance. arrive() used to be the only caller, so pairing only
   * ever happened the moment an agent walked in — an agent that
   * reached the entrance any other way never paired at all: after a
   * conversation ended both ex-partners resumed Socializing at the
   * same entrance and stood there in silence for the rest of their
   * windows, a restored Socializing agent never talked to the agent
   * already standing there, and an unpaused agent never talked to
   * the one that arrived while it was paused. In a 10k-minute probe
   * 731 agent-minutes were spent with two or more unblocked agents
   * Socializing at one entrance and nobody Conversing — 17% of all
   * social agent-minutes. The decision tick now retries the pairing
   * for any Socializing agent standing at an entrance, so co-located
   * agents talk within a minute of ending up together. The guards
   * are unchanged, so ex-partners still cannot instantly re-form
   * (the 30-minute no-repeat window) and the 5-minute
   * post-conversation break still holds (the agent is Idle during
   * it, not Socializing).
   * Only Socializing agents are eligible partners. A Conversing agent
   * always holds a conv entry in live operation, so the old
   * Conversing branch could only match a desynced one — e.g. after
   * restore() cleared the conv map, when the agent is still flagged
   * Conversing until the next decision tick's guard releases it.
   * Pairing it here re-started its timer mid-conversation in the
   * movement phase, before that guard could run: a 10-minute
   * conversation stretched to a 17-minute Conversing streak, with a
   * new partner and no Idle break. A Conversing agent is already
   * talking; it must be released first, never re-paired.
   * A paused agent is not eligible either: pausing from the
   * inspector is meant to freeze the agent, but arrive() paired a
   * paused Socializing agent standing at the entrance — its state
   * flipped to Conversing while paused, the interactions count
   * rose, and it stayed Conversing with a stale conv entry until
   * the user resumed it, while its partner's conversation had
   * already ended. A frozen agent cannot hold a conversation. */
  private tryPair(a: Agent, loc: Location) {
    const other = this.agents.find(o => o.id !== a.id && Math.round(o.pos.x) === loc.entrance.x && Math.round(o.pos.y) === loc.entrance.y && o.state === 'Socializing' && !o.paused && !this.conv.has(o.id) && !this.talkedRecently(a.id, o.id) && !this.talkedRecently(o.id, a.id))
    if (!other) return
    const summary = `${a.name} and ${other.name} talked at ${loc.name} about their day.`
    // Memories link back to the event that created them, so use the
    // id of the event log() just created. A separately generated id
    // used to be passed here instead, so every conversation memory's
    // sourceEventId named an event that never existed in engine.events.
    const ev = this.log('SOCIAL', a, loc, summary)
    this.conv.set(a.id, { other: other.id, until: this.simMinutes + 10 }); this.conv.set(other.id, { other: a.id, until: this.simMinutes + 10 })
    a.state = 'Conversing'; other.state = 'Conversing'; this.interactions++
    this.addMemory(a, 'episodic', summary, 7, 1, [other.id], loc, ev.id, ['social', loc.id])
    this.addMemory(other, 'episodic', summary, 7, 1, [a.id], loc, ev.id, ['social', loc.id])
    a.relationships[other.id] = Math.min(100, (a.relationships[other.id] ?? 50) + 8); other.relationships[a.id] = Math.min(100, (other.relationships[a.id] ?? 50) + 8)
    // The relationship memory is mutual, like the episodic pair and the
    // score increment above: it used to be written for `a` only —
    // whichever agent triggered the pairing — so the other participant
    // never remembered the relationship improving, and the inspector's
    // Recent Memories told the story from one side only. In a
    // 6,000-minute probe all 110 relationship memories were one-sided
    // (110/110 without a mirror), against 220 episodic memories —
    // exactly two per conversation.
    this.addMemory(a, 'relationship', `Relationship with ${other.name} improved after talking at ${loc.name}.`, 5, 1, [other.id], loc, ev.id, ['relationship'])
    this.addMemory(other, 'relationship', `Relationship with ${a.name} improved after talking at ${loc.name}.`, 5, 1, [a.id], loc, ev.id, ['relationship'])
  }
  private arrive(a: Agent) {
    const t: any = (a as any)._target
    // No target to arrive at: restore() drops a malformed _target, but
    // the stale-path repair keeps a valid route to a valid destination
    // (it only checks the route against dest and the target entrance),
    // so a restored Walking agent can still walk in and arrive here
    // with nothing to do. The old line set state Idle and returned,
    // leaving dest pointing at the entrance, activity still "Walking
    // to …", and the saved activityUntil/cooldownUntil from the
    // dropped target — an Idle agent showing a destination (the same
    // stale-dest display complete() and the conversation release
    // already clear) that then idled until its stale cooldown passed
    // instead of picking a fresh goal. Clear all of it, the way the
    // restore repair does for a Walking agent with no route at all,
    // so the next decision tick picks a fresh goal. Live operation
    // never reaches this: setGoal always sets a target with a path.
    // The goal display goes with it: goal, intention and thought
    // still named the dropped target's activity, the same stale
    // display complete() resets when it leaves an agent Idle.
    if (!t) { a.state = 'Idle'; a.activity = 'Deciding what to do next'; a.goal = 'Settle in'; a.intention = 'Find a routine'; a.thought = 'Deciding what to do next.'; a.dest = null; a.activityUntil = 0; a.cooldownUntil = 0; return }
    const loc: Location = t.loc
    a.state = t.state; a.activity = t.activity; a.activityUntil = this.simMinutes + t.durationMin; a.thought = activityThought(t.activity, loc.name)
    this.log('MOVEMENT', a, loc, `${a.name} arrived at ${loc.name} to ${a.goal.toLowerCase()}.`)
    // Proximity interaction: pair with another socializing agent at same entrance
    if (t.state === 'Socializing') this.tryPair(a, loc)
  }
  private complete(a: Agent) {
    const loc = LOCATIONS.find(l => l.entrance.x === Math.round(a.pos.x) && l.entrance.y === Math.round(a.pos.y))
    this.completed++; a.recentActions.unshift(`${a.goal} at ${loc?.name ?? 'town'}`); a.recentActions = a.recentActions.slice(0, 5)
    // Recovery stays a lump sum at completion (see step()): Resting +40
    // and Sleeping +80 are calibrated against the 0.25/min drain, and the
    // drain clamps at 0 mid-activity, so an exhausted sleeper wakes with
    // more than the nominal net — the day's rhythm (prompt morning
    // meals, rare starving sleeps) is calibrated on those totals.
    // Clearing the target and window matters: complete() can now run
    // mid-activity (the exhaustion interrupt below), and without this
    // the Idle branch would resume the "completed" activity — re-picking
    // Socialize at the same entrance, hitting zero energy again, and
    // completing it again, farming completions in a loop. Existing
    // callers only complete when the window already passed, so the
    // resume check (activityUntil in the future) was already false
    // for them.
    if (a.state === 'Eating') { a.hunger = Math.max(0, a.hunger - 50); a.energy = Math.min(100, a.energy + 10) }
    if (a.state === 'Resting') a.energy = Math.min(100, a.energy + 40)
    // Sleeping must restore more than Resting: a sleep lasts 120 minutes
    // (vs 60 for a rest) while energy drains 0.25/min, so the old shared
    // +40 left an agent MORE tired after a full night's sleep at the old
    // 0.4/min drain (50 -> 42). +80 nets +50 over the night, the same
    // recovery rate as a rest.
    if (a.state === 'Sleeping') a.energy = Math.min(100, a.energy + 80)
    if (a.state === 'Working') a.confidence = Math.min(100, a.confidence + 5)
    // A finished Socializing activity resets the loneliness clock, even
    // if no conversation happened: the agent went out to a social place
    // and spent the time there, so the "hasn't socialized in days"
    // bonus must not keep stacking and send it straight back out. The
    // conversation path reaches here too (complete() runs when the
    // Socializing window ends, including after a conversation), so one
    // recording point covers every way the activity ends. Check the
    // goal, not the state: when a conversation runs past the window,
    // the release sets state to 'Idle' before calling complete(), so a
    // state check misses exactly that case — and it is the common one
    // for the partner, whose window can have under 10 minutes left when
    // the other agent arrives and pairs with them. Without this the
    // partner's clock kept accruing from its last outing and its
    // Socialize utility stayed inflated, sending it straight back out
    // after the cooldown instead of moving on.
    if (a.goal === 'Socialize') {
      this.lastSocial.set(a.id, this.simMinutes)
      // A finished outing also lifts mood, the way a finished shift
      // lifts confidence: Socialize was the one goal whose completion
      // paid nothing back, yet pickGoal sends low-mood agents out to
      // socialize (the mood < 50 bonus) — so the remedy never remedied
      // anything. At seed sociability (<= 85) the fed-and-rested
      // recovery in step() covers it, but the Add Agent form and the
      // inspector slider both reach 100, and there the loop closed:
      // Socialize's floor (100 * 0.8 + 20 low-mood bonus) beats Work's
      // daytime maximum for most routines, the agent socialized
      // through the night instead of sleeping, and the hunger/
      // exhaustion mood dent kept mood under 50 forever, holding the
      // bonus in place. An added agent at sociability 100, energy 0,
      // mood 0 spent all 30,000 minutes of a probe below mood 50 and
      // never worked, shopped or commuted once; Mia with her slider
      // at 100 was below 50 for 29,262 of 30,000 minutes, ending at
      // mood 0. +3 per completed outing is enough for the remedy to
      // work — the same agent escapes within ~3,100 low-mood minutes
      // and works/shops/commutes normally — without pinning the
      // normal city's mood at the cap (at-100 share 24.7% -> 28.0% on
      // seed 42, 24.8% -> 27.5% on 777, inside the saturation test's
      // 0.30 bound; +5 pushed it to ~29%).
      a.mood = Math.min(100, a.mood + 3)
    }
    // A finished Shopping activity resets the shopping clock, the same
    // way a finished Socializing activity resets the loneliness clock:
    // without this the bonus would keep stacking after every trip and
    // send the agent straight back to the shop instead of moving on.
    if (a.goal === 'Shop') this.lastShop.set(a.id, this.simMinutes)
    // A finished Commuting activity resets the commuting clock, the same
    // way a finished Shopping activity resets the shopping clock:
    // without this the bonus would keep stacking after every trip and
    // send the agent straight back to the bus stop at the next rush
    // hour instead of moving on.
    if (a.goal === 'Commute') this.lastCommute.set(a.id, this.simMinutes)
    this.log('GOAL', a, loc ?? null, `${a.name} completed ${a.goal.toLowerCase()}.`)
    // A completed goal must not keep describing the agent: complete()
    // used to leave goal, intention and thought at the finished
    // activity, so the inspector showed "Goal: Commute · Intention:
    // Commute" and "Waiting for the bus at Bus Stop." against state
    // Idle and activity "Deciding what to do next" — the same stale
    // display state resetAgent already resets for a reset agent, but
    // recurring after every one of the ~11k completions in a 30k-minute
    // run. Reset them to the same neutral values a fresh agent starts
    // with, after the log line and the clock resets above have read
    // the finished goal.
    a.goal = 'Settle in'; a.intention = 'Find a routine'; a.thought = 'Deciding what to do next.'
    a.cooldownUntil = this.simMinutes + 2; a.state = 'Idle'; a.activity = 'Deciding what to do next'; a.dest = null; a.path = []; a.activityUntil = 0; (a as any)._target = undefined
  }
  /** Release a conversation whose timer is gone or expired. Returns true
   * when it released the agent.
   * A Conversing agent with no conv entry is desynced — this happens
   * after snapshot/restore, because the conv timer map is not part of
   * the saved snapshot. Without this it stays Conversing forever:
   * the decision branches below both skip Conversing agents, and no
   * timer ever fires to release it.
   * The same "forever" applied to a PAUSED agent: step() skips paused
   * agents entirely, so a paused Conversing agent whose partner left —
   * or whose timers a load cleared — kept displaying a conversation
   * that had already ended, bouncing in place until the user resumed
   * it (a chaos probe held one for 500+ sim-minutes on seed 777).
   * step() therefore calls this for paused agents too, before skipping
   * them. Only a missing or expired timer releases: pausing
   * mid-conversation still freezes the chat while it is live. */
  private releaseConversation(a: Agent): boolean {
    if (a.state !== 'Conversing') return false
    const conv = this.conv.get(a.id)
    if (conv && this.simMinutes < conv.until) return false
    // Remember the ex-partner so the pair cannot instantly re-form:
    // both are still standing at the same entrance, and without
    // this the next pickGoal can re-pick Socialize there, arrive
    // instantly and pair them again in the same tick they split.
    if (conv) this.blockRePair(a.id, conv.other, this.simMinutes + 30)
    // Visible break after a conversation: without a cooldown the
    // released agent instantly re-picks Socialize at the same
    // entrance, arrives instantly (already there) and pairs with
    // the next agent standing there — chaining distinct 10-minute
    // conversations into one unbroken 20-30 minute "Conversing"
    // stretch with no Idle gap. The no-repeat window above only
    // blocks the same partner, so it does not stop this. A short
    // cooldown makes the agent stand Idle ("Finished
    // conversation") before its next goal, so each conversation
    // reads as a separate event.
    // A released agent is Idle and heading nowhere, so clear the
    // destination too: the release used to leave dest pointing at
    // the park/cafe entrance, and the inspector showed
    // "Destination: (10, 8)" for an agent standing still deciding
    // what to do next — 3,390 Idle agent-minutes with a stale
    // dest in a 30k-minute probe on seed 42 (3,575 on 777, 3,645
    // on 20261028), every one of them activity "Finished
    // conversation". complete() and resetAgent() already null
    // dest when they leave an agent Idle; the conversation
    // release was the one path that forgot.
    this.conv.delete(a.id); a.state = 'Idle'; a.activity = 'Finished conversation'; a.cooldownUntil = this.simMinutes + 5; a.dest = null
    // A conversation interrupts the agent's Socializing activity,
    // it does not end it — but the release used to drop the
    // activity outright. The agent went Idle, picked a new goal
    // after the cooldown, and its Socialize goal was never
    // recorded as completed (no GOAL event, no completed++,
    // nothing in recentActions), even though it spent the time
    // socializing; an agent that talked to someone therefore
    // completed fewer goals than one that stood alone. Worse, a
    // conversation starting near the end of the 40-minute window
    // ran past activityUntil, and the goal was silently discarded.
    // If the window already passed, the goal still counts:
    // record the completion here, but keep the 5-minute cooldown
    // (complete() alone would set 2) so the anti-chain gap holds.
    // If time is left, the Idle branch below resumes the activity
    // once the cooldown passes.
    const t: any = (a as any)._target
    if (t?.state === 'Socializing' && a.activityUntil > 0 && a.activityUntil <= this.simMinutes) {
      this.complete(a)
      a.state = 'Idle'; a.activity = 'Finished conversation'; a.cooldownUntil = this.simMinutes + 5
    }
    // The thought must match the break, not the conversation that
    // just ended: the release used to leave "Socializing at
    // Central Park." against state Idle and activity "Finished
    // conversation", the same stale thought complete() now resets.
    // The resume branch sets a fresh socializing thought when the
    // agent goes back out, so this only covers the Idle gap.
    a.thought = 'Finished conversation.'
    return true
  }
  /** Advance simulation by real seconds (already speed-scaled by caller).
   * Time scale: 1 real second at 1x = 1 sim minute. Previously the
   * accumulator added raw seconds, so one sim minute took 60 real
   * seconds, activities (15-120 sim minutes) took hours, and the UI
   * showed 24 idle agents with zero interactions/completions/events
   * for the first minutes. Movement speed is unchanged (tiles/sec). */
  step(simSeconds: number, accumulated: { v: number }) {
    if (this.paused) return
    accumulated.v += simSeconds * 60
    // Move continuously
    for (const a of this.agents) {
      if (a.paused) continue
      if (a.path.length) {
        // Spend the whole step's movement budget, not just one tile:
        // the loop used to consume a single waypoint per step() call no
        // matter how far 3 * simSeconds reaches, so a 1-second step
        // (the way every test drives the engine, and what a slow frame
        // at 8x amounts to in the UI) moved an agent exactly 1 tile
        // instead of 3 — walks took 3x as long in sim-minutes as the
        // documented 3 tiles/sec, e.g. a 19-tile walk to the restaurant
        // took 19 sim-minutes and stretched a hunger-100 streak to
        // ~69 minutes. At 1x/60fps nothing changes (a frame's
        // budget is 0.05 tiles, under one waypoint); the budget only
        // matters when a call covers more than one tile.
        let remaining = 3 * simSeconds
        while (remaining > 0 && a.path.length) {
          const next = a.path[0]; const dx = next.x - a.pos.x, dy = next.y - a.pos.y; const dist = Math.hypot(dx, dy)
          if (dist <= remaining) { a.pos = { ...next }; a.path.shift(); remaining -= dist; if (!a.path.length) this.arrive(a) } else { a.pos = { x: a.pos.x + dx / dist * remaining, y: a.pos.y + dy / dist * remaining }; remaining = 0 }
        }
      }
    }
    // Decision tick: one sim minute per accumulated 60 sim-seconds
    while (accumulated.v >= 60) {
      accumulated.v -= 60; this.tick++; this.simMinutes++
      for (const a of this.agents) {
        // A paused agent's conversation can still end while it is frozen
        // (see releaseConversation): only the release runs for it — the
        // drains and decisions below still skip paused agents.
        // The agent's own timers freeze with it: activityUntil,
        // cooldownUntil and the goal clocks are absolute simMinutes
        // timestamps, so without shifting them a pause froze the body
        // but not the timeline — a Resting agent paused for 600
        // minutes resumed with its window long past and instantly
        // banked the +40 rest recovery (energy 20 -> 59 in 3 minutes,
        // "Rest at Residential District" recorded) without resting a
        // minute, a paused Working agent collected full shift credit
        // (+5 confidence) for a shift spent frozen, and the
        // loneliness/shopping/commuting bonuses accrued through the
        // whole freeze (10 bonus hours in the same probe), sending
        // the resumed agent straight out. Shifting each live timer by
        // the elapsed minute preserves the remaining time exactly, so
        // resume continues where pause left off. The conversation
        // timer and the no-repeat windows are deliberately not
        // shifted: they are shared city time — the partner kept
        // living while this agent stood frozen — so the release above
        // still ends a conversation when its timer expires, and a
        // pair kept apart for 30 city-minutes may talk again.
        if (a.paused) {
          if (a.activityUntil > 0) a.activityUntil++
          if (a.cooldownUntil > 0) a.cooldownUntil++
          for (const clock of [this.lastSocial, this.lastShop, this.lastCommute]) { const at = clock.get(a.id); if (at !== undefined) clock.set(a.id, at + 1) }
          this.releaseConversation(a); continue
        }
        // Hunger rises 0.2/min, not 0.25: the 0.25 rate (+360/day) never
        // balanced against meals — a 30-minute meal removes 50 but the
        // agent keeps getting hungrier for those 30 minutes (+7.5), so
        // each meal nets only -42.5, and at the observed ~6.8 meals/day
        // the city removed ~291/day against a +360/day drain. The
        // deficit could only be absorbed by the 100 cap, so agents lived
        // chronically hungry: average hunger ~83, 27% of agent-minutes
        // at hunger >= 80, 84% of sleeps ending at hunger >= 80 (8% at
        // exactly 100, vs the ~2% the 0.25 fix claimed), and mood below
        // 50 half the time because hunger >= 80 drains it. At 0.2/min
        // (+288/day) the same meal frequency removes ~291/day, so the
        // economy balances and hunger settles in the middle of the
        // range instead of pinned near the top.
        // Energy drains 0.25/min, not 0.4: the 0.4 rate (+576/day)
        // never balanced against the lump-sum recovery — a rest
        // returns +40, a sleep +80, a meal +10, and at the observed
        // frequencies (~4.6 rests, ~3.1 sleeps, ~5.4 meals a day) the
        // city recovered only ~486/day. The deficit could only be
        // absorbed by the 0 clamp, so agents lived exhausted: average
        // energy ~33, 18.5% of agent-minutes at exactly 0 (up to 115
        // continuous minutes), 92% of rests and ~29% of sleeps ending
        // at 0 energy, and 45% of the day spent resting or sleeping —
        // the same unbalanced-economy failure hunger had before its
        // fix. At 0.25/min (+360/day) the same frequencies balance:
        // average energy ~49, ~4.6% of time at 0, ~3% of sleeps
        // ending at 0, and agents work ~22% of the day instead of
        // ~17%. Rests are still picked when energy is low and the
        // recovery lands as a lump sum at completion, so about half
        // of rests still read 0 in their final minute — the +40
        // arrives with the completion, not during the rest.
        // The 0.25 is the mean, not a flat rate for everyone: it
        // scales with the agent's energyNeed personality trait around
        // the 60 baseline — a high-need agent (80) drains 0.27/min
        // and a low-need one (30) 0.22/min. energyNeed used to be
        // dead data: seeded per agent (30-80), typed in the Agent
        // personality, and required by addAgent, but nothing ever
        // read it, so two agents differing only in energyNeed had
        // identical energy trajectories (both 80 -> 77.5 over 10
        // minutes of Working, for energyNeed 30 and 90 alike). The
        // scale is centred on 60 and the seed table's mean energyNeed
        // is ~59, so the city-wide mean drain stays ~0.249/min and
        // the balance above is preserved; the ±0.02 spread is small
        // enough that no single agent's economy breaks, and a new
        // agent (energyNeed 60) drains at exactly the baseline.
        const energyDrain = 0.25 + (a.personality.energyNeed - 60) * 0.001
        a.energy = Math.max(0, a.energy - energyDrain); a.hunger = Math.min(100, a.hunger + 0.2)
        // Mood responds to how the agent feels: being very hungry or
        // exhausted drags it down, and being fed and rested lets it
        // recover. The recovery used to fire only below 40, so mood could
        // only fall in the 40-100 band and never climb back: over a long
        // run every agent ratcheted down to 40 and stayed there (24/24
        // agents at 11-40, median 39, after 10k minutes), the whole city
        // permanently glum and the inspector's Mood % flat at the same
        // value for days. Recovery now applies whenever the agent is fed
        // and rested, at any mood, so mood rises and falls with how the
        // agent is actually doing instead of converging on 40.
        // The rates are deliberately asymmetric, not the old symmetric
        // ±0.2: bad minutes (hunger >= 80 or energy <= 10) are only
        // ~22% of agent-minutes (28% before the walking fix, when
        // agents spent 3x as long in transit with hunger rising and
        // energy falling and no recovery), so a symmetric update nets
        // about +0.09/min and mood ratcheted the other way instead —
        // it sat at exactly 100 for 43-44% of agent-minutes and below
        // 50 for under 1%, all 24 agents ending a 30k-minute run at
        // 72-100 on every seed, the same pinned-at-the-cap failure
        // confidence had before its fix. A -0.2 dent against a +0.09
        // recovery keeps mood wandering mid-range: the dent is steep
        // enough that a long hungry or exhausted stretch pulls mood
        // down visibly, and the recovery is fast enough that a fed,
        // rested agent climbs back instead of sitting glum — measured
        // ~21-27% of agent-minutes at 100 across three seeds, below 50
        // for under 1%. Do not slow the recovery further: at +0.085
        // the most sociable agent (Mia, 85) tips into a low-mood trap
        // — below 50 for 94% of a 30k-minute run on seed 777, where
        // Socialize's `mood < 50` bonus keeps her socializing instead
        // of shopping, so she never shops at all — and a steeper
        // -0.25/+0.1 pair overshot the same way (mood below 50 for
        // ~65% of agent-minutes, which also inflated Socialize's
        // `mood < 50` bonus city-wide until Shop lost again).
        if (a.hunger >= 80 || a.energy <= 10) a.mood = Math.max(0, a.mood - 0.2)
        else a.mood = Math.min(100, a.mood + 0.09)
        // Confidence follows the same trigger as mood — being very hungry
        // or exhausted dents it, being fed and rested lets it recover —
        // but on its own scale, not mood's ±0.2. It used to share mood's
        // exact updates, so the two stats were the same number: once
        // either hit the 100 cap they locked together permanently, and
        // in a 30k-minute probe on four seeds mood and confidence were
        // exactly equal for 76-77% of agent-minutes, all 24 agents
        // ending the run with identical values on every seed. The
        // inspector showed two stats that were one number, and the +5
        // per completed Work was erased at the cap the moment it would
        // have opened a gap. The rates are set from the measured
        // balance, not copied from mood: bad minutes (hunger >= 80 or
        // energy <= 10) are ~27% of agent-minutes, Work adds ~+0.01/min
        // averaged out, so a -0.3 dent against a +0.1 recovery nets
        // about zero — confidence wanders with what the agent is doing
        // instead of ratcheting to the cap. Mood uses the same
        // asymmetric shape (a -0.2 dent, +0.11 recovery) for the same
        // reason; its symmetric ±0.2 predecessor sat at exactly 100
        // for ~44% of agent-minutes. Mood falls faster than it
        // recovers and confidence dents faster
        // than mood, so the two trajectories separate on every stretch
        // instead of tracking tick-for-tick.
        if (a.hunger >= 80 || a.energy <= 10) a.confidence = Math.max(0, a.confidence - 0.3)
        else a.confidence = Math.min(100, a.confidence + 0.1)
        // Release a conversation whose timer is gone or expired (see
        // releaseConversation): the desync guard, now shared with the
        // paused path at the top of this loop.
        this.releaseConversation(a)
        // Exhaustion interrupt: an agent that hits 0 energy mid-activity
        // stops instead of finishing the shift at zero. Without this,
        // pickGoal's utilities only decide at the START of an activity —
        // Work beats Rest down to ~energy 20 — so an agent that began a
        // 90-minute shift tired drained to 0 halfway through and then
        // worked a full hour at 0, walked home, and rested a full hour
        // at 0: a 138-minute streak at zero energy, identical on every
        // seed (Peter the Baker, deterministic work hours). Eating,
        // Resting and Sleeping are restorative and never interrupted;
        // Conversing is capped at 10 minutes by its own timer. Ending
        // the activity through complete() records the goal (no dropped
        // goals, same as the conversation release) and the 2-minute
        // cooldown sends the agent home to rest on the next pick.
        if (!a.path.length && a.energy <= 0 && this.simMinutes < a.activityUntil && ['Working', 'Shopping', 'Commuting', 'Socializing'].includes(a.state)) {
          this.complete(a)
        }
        if (!a.path.length && a.state !== 'Conversing' && this.simMinutes >= a.activityUntil && this.simMinutes >= a.cooldownUntil) {
          // An Idle agent can still hold a live activity target: the
          // conversation release leaves the agent Idle with its
          // Socializing _target and window intact, and a conversation
          // that starts 25-30 minutes into the 40-minute window ends
          // with the window expiring during the 5-minute post-chat
          // cooldown — the release saw the window still open, so it
          // did not complete the goal, and the window then passed
          // while the agent stood Idle. The old `state !== 'Idle'`
          // guard then sent it straight to pickGoal, so the outing
          // was never recorded: no GOAL event, no completed++, nothing
          // in recentActions, and the loneliness clock never reset —
          // the inflated Socialize bonus sent it straight back out.
          // Complete whenever a target is still live, whatever the
          // state; an Idle agent with no target (activityUntil 0)
          // still picks a fresh goal.
          if (a.activityUntil > 0 && (a.state !== 'Idle' || (a as any)._target)) this.complete(a); else this.pickGoal(a)
        } else if (!a.path.length && a.state === 'Idle' && this.simMinutes >= a.cooldownUntil) {
          // Resume an interrupted Socializing activity instead of
          // picking a new goal: a conversation only paused it, and the
          // agent used to abandon up to ~30 minutes of its scheduled
          // social time after every chat. Only while the window still
          // has time left and the agent is still standing at that
          // location's entrance — a completed or distant activity still
          // picks a fresh goal. The resume happens here, after the
          // cooldown, so the agent keeps its visible Idle break and
          // cannot be re-paired until the cooldown has passed.
          const t: any = (a as any)._target
          if (t?.state === 'Socializing' && a.activityUntil > this.simMinutes && Math.round(a.pos.x) === t.loc.entrance.x && Math.round(a.pos.y) === t.loc.entrance.y) {
            // The release cleared dest (an Idle agent is heading
            // nowhere), so a resumed outing restores it: every other
            // active state shows its location's entrance as the
            // destination, and a Socializing agent standing at the
            // park is at its destination, not destination-less.
            a.state = 'Socializing'; a.activity = t.activity; a.thought = activityThought(t.activity, t.loc.name); a.dest = { ...t.loc.entrance }
          } else this.pickGoal(a)
        }
        // Pairing is not only an arrival event (see tryPair): an agent
        // that ends up Socializing at an entrance without arriving —
        // resuming after a conversation, restored from a save, unpaused
        // by the user — retries here, once a sim minute, so co-located
        // agents talk instead of standing together in silence.
        // locationAt guards the position: a restored agent snapped to
        // a tile that is not an entrance has nowhere to pair from.
        if (!a.path.length && a.state === 'Socializing') {
          const at = locationAt(a.pos)
          if (at) this.tryPair(a, at)
        }
      }
    }
  }
  addAgent(input: { name: string; role: string; personality: Agent['personality']; locationId: string; energy: number; mood: number }) {
    const loc = this.locById(input.locationId)
    // Case is matched against the roles already in the city, not
    // just the seed table: canonicalRole case-matches seed roles
    // ('chef' stores 'Chef'), but an unknown role kept its typed
    // case, so a 'Wizard', a 'wizard' and a 'WIZARD' were three
    // entries for one occupation in the role filter — picking any
    // one showed only that agent — and each spelling hashed to a
    // different sprite palette, measured in an engine probe. The
    // spacing collapse already made 'Café  Owner' and 'Café Owner'
    // one filter entry for unknown roles; case was the same hole.
    // The first spelling in the city wins, like the seed table's
    // workplaces, so a genuinely new role keeps its typed spelling.
    const canonical = canonicalRole(input.role)
    const role = this.agents.find(a => caseKey(a.role) === caseKey(canonical))?.role ?? canonical
    // The name collapses internal spacing like the role does: the
    // form trims its ends and the duplicate check matches its case,
    // but a 'Mary  Jane' (double space, or a tab from pasted text)
    // was stored verbatim and passed that check beside an existing
    // 'Mary Jane' — two agents whose registry rows, city labels and
    // join events read identically, measured in a browser probe.
    const name = collapseWs(input.name)
    // The neutral Idle display is goal 'Settle in' with intention
    // 'Find a routine' — the pairing seedAgents, complete(),
    // resetAgent() and restore()'s display repair all write for a
    // targetless Idle agent. addAgent used to set intention to
    // 'Settle in', duplicating the goal, so the inspector showed
    // "Goal: Settle in · Intention: Settle in" for every newly added
    // agent until its first decision tick — indefinitely when the
    // user adds an agent while the sim is paused and inspects it.
    const a: Agent = { id: nid('agent'), name, role, color: pick(this.rng, COLORS), personality: input.personality, pos: { ...loc.entrance }, dest: null, path: [], state: 'Idle', activity: 'Arriving', goal: 'Settle in', intention: 'Find a routine', thought: 'New in Smallville.', energy: input.energy, hunger: 20, mood: input.mood, sociability: input.personality.sociability, confidence: 60, home: 'residential', workplace: WORKPLACE_BY_ROLE[role] ?? 'office', paused: false, activityUntil: 0, cooldownUntil: 0, relationships: {}, recentActions: [] }
    this.lastSocial.set(a.id, this.simMinutes)
    this.lastShop.set(a.id, this.simMinutes)
    this.lastCommute.set(a.id, this.simMinutes)
    this.agents.push(a); this.log('SYSTEM', a, loc, `${a.name} joined Smallville as ${a.role}.`); return a
  }
  setSociability(id: string, value: number) {
    const a = this.agents.find(x => x.id === id); if (!a) return
    // The inspector slider edits personality.sociability (the value
    // pickGoal reads), but the stats list shows the top-level sociability
    // field, which was only set at spawn — so moving the slider changed
    // behaviour while the displayed stat stayed frozen at the seed value,
    // and the panel showed two different "Sociability" numbers. Keep
    // both copies in sync; personality remains the authoritative one.
    const v = Math.max(0, Math.min(100, value))
    a.personality.sociability = v; a.sociability = v
  }
  resetAgent(id: string) {
    const a = this.agents.find(x => x.id === id); if (!a) return
    // Unwind any conversation: without this the agent's conv entry stayed
    // in the map, so arrive() would never pick it as a conversation partner
    // again (it requires !conv.has(o.id)), and its partner kept talking to
    // someone who had been reset away. Deleting both sides releases the
    // partner now instead of leaving it Conversing until its timer fires.
    const conv = this.conv.get(id)
    if (conv) {
      // Same no-repeat window as a natural release: without this the
      // ex-partners could re-pair at the same entrance as soon as the
      // partner's 5-minute cooldown passed, instead of waiting 30
      // minutes — so a reset pair re-formed almost immediately, while a
      // naturally finished pair could not.
      this.blockRePair(id, conv.other, this.simMinutes + 30)
      this.blockRePair(conv.other, id, this.simMinutes + 30)
      this.conv.delete(id)
      const other = this.agents.find(x => x.id === conv.other)
      if (other && this.conv.get(other.id)?.other === id) {
        this.conv.delete(other.id)
        // Same visible break as a natural conversation release: without
        // a cooldown the partner — still standing at the same entrance —
        // instantly re-picks Socialize there on the next tick, arrives
        // instantly and pairs with the next agent standing there, so a
        // reset chains straight into a new conversation with no Idle gap.
        // Same stale-destination rule as a natural release: the partner
        // goes Idle, so its dest is cleared too — otherwise the
        // inspector keeps showing it a destination while it stands still.
        // Same expired-window rule as a natural release too: a
        // conversation can outlive the partner's 40-minute Socializing
        // window, and releaseConversation banks that outing on the
        // spot — but the reset path only idled the partner, leaving
        // the expired target to complete after the 5-minute cooldown.
        // Live, the completion still landed 5 minutes late; a save
        // taken inside that cooldown lost it outright, because
        // restore() rightly treats an Idle agent holding an expired
        // Socializing target as a forged phantom (a natural release
        // never leaves that shape) and drops it — the partner's
        // Socialize completion, GOAL event and loneliness-clock reset
        // vanished across a save/load that preserved everything else
        // (live control banked "Socialize at Neural Cafe", the
        // round-tripped partner never did). Bank it here, the way
        // the natural release does, then apply the break above it.
        if (other.state === 'Conversing') {
          const t: any = (other as any)._target
          if (t?.state === 'Socializing' && other.activityUntil > 0 && other.activityUntil <= this.simMinutes) this.complete(other)
          other.state = 'Idle'; other.activity = 'Finished conversation'; other.cooldownUntil = this.simMinutes + 5; other.dest = null; other.thought = 'Finished conversation.'
        }
      }
    }
    // A reset restarts ALL of the agent's current state, not just the
    // three stats the line used to set: confidence is a live stat like
    // mood (it drifts with hunger and exhaustion and only rises +5 per
    // completed shift), so a reset that left it untouched put a "fresh"
    // agent back in the city with confidence 23 after a miserable
    // stretch — the inspector showed Energy 80 / Hunger 20 / Mood 70
    // next to Confidence 23. Likewise the displayed thought, intention
    // and recent actions are all read from the agent, so leaving them
    // kept showing "Shopping at Corner Shop." / "Shop" / a list of
    // pre-reset goals against state Idle, activity "Reset" and goal
    // "Settle in". Relationships are social history, like memories,
    // and are deliberately kept.
    a.state = 'Idle'; a.path = []; a.dest = null; a.energy = 80; a.hunger = 20; a.mood = 70; a.confidence = 70; a.activity = 'Reset'; a.goal = 'Settle in'; a.thought = 'Starting over in Smallville.'; a.intention = 'Find a routine'; a.recentActions = []
    // A reset must actually restart the agent: a paused agent that is
    // reset kept paused=true, so step() skipped it forever — frozen on
    // Idle/"Reset" with no goal, and nothing ever unpaused it. Likewise
    // a stale activityUntil/cooldownUntil from the pre-reset goal could
    // leave it standing Idle past the reset, and a stale _target could
    // be re-entered by the next arrival. Clear all four so the next
    // decision tick picks a fresh goal.
    a.paused = false; a.activityUntil = 0; a.cooldownUntil = 0; (a as any)._target = undefined
    // A reset restarts the agent's goal clocks too: lastSocial,
    // lastShop and lastCommute are per-agent state on the simMinutes
    // timeline, and the time-based bonuses they feed (up to +80 for
    // Socialize, +45 for Shop and +30 for Commute) are what pickGoal
    // reads. A reset agent kept clocks that could be days old — after
    // a 10k-minute run Noah's loneliness clock was 33 hours stale, so
    // his Socialize utility came back inflated by +33 and Peter's Shop
    // by the full +30 — and the "fresh" agent immediately re-picked
    // the outing it was reset from instead of behaving like the new
    // agent Reset claims to create. A new agent (addAgent) starts all
    // three clocks at the current time; a reset does the same.
    this.lastSocial.set(id, this.simMinutes)
    this.lastShop.set(id, this.simMinutes)
    this.lastCommute.set(id, this.simMinutes)
  }
  snapshot() {
    // conv is a live timer map, not serializable as-is: record the
    // unordered pairs mid-conversation (one entry per pair, not per
    // direction) with the minute their conversation ends, and the
    // per-pair lastTalk windows in array form. Both are on the
    // simMinutes timeline, so they stay valid across the round-trip.
    // The expiry matters: without it restore() could only treat the
    // load as the moment the pair split, so a conversation saved two
    // minutes in ended on the first tick after the load instead of
    // running its remaining eight — the one live timer a save/load
    // truncated, while activity windows, cooldowns, goal clocks,
    // no-repeat windows and the RNG sequence all survive exactly.
    const convPairs = [...this.conv].filter(([id, c]) => id < c.other).map(([id, c]) => [id, c.other, c.until])
    const lastTalk = [...this.lastTalk].map(([id, m]) => [id, [...m]])
    // The loneliness clock is per-agent state on the simMinutes timeline,
    // like lastTalk: without it a load reset every agent to "never
    // socialized", maxing the Socialize bonus for the whole city at once
    // and sending everyone to the park/cafe instead of work.
    const lastSocial = [...this.lastSocial]
    // Same clock as lastSocial, for shopping: without it a load reset
    // every agent to "never shopped", maxing the Shop bonus for the
    // whole city at once and sending everyone to the Corner Shop
    // instead of work.
    const lastShop = [...this.lastShop]
    // Same clock as lastShop, for commuting: without it a load reset
    // every agent to "never commuted", maxing the Commute bonus for
    // the whole city at once and sending everyone to the bus stop at
    // the next rush hour instead of work.
    const lastCommute = [...this.lastCommute]
    // The snapshot carries the whole live log, not a slice of it: it
    // used to keep only the newest 200 events plus the ones live
    // memories link to, while log()'s live cap is 500 plus referenced
    // — so Save/Load silently discarded about half the log (591 live
    // events became 298 after a round-trip at 6,000 sim-minutes on
    // seed 42, the 293 lost rows all GOAL/MOVEMENT, since only SOCIAL
    // rows are memory-referenced), Metrics "Events" dropped with it,
    // and console/Event Log searches lost the rows. Keeping every
    // event also keeps every memory's sourceEventId resolvable, the
    // dangling-link failure the referenced retention was added for;
    // restore() caps a forged save at the same 500-plus-referenced
    // bound, so the saved log stays bounded as the live one is.
    const events = this.events
    // The RNG's sequence position travels with the world, like the
    // clocks above: the seed alone only reproduces the world from its
    // start, so a load used to continue with whatever sequence the
    // receiving engine happened to be on — the same save loaded twice
    // (or loaded instead of played on) diverged, because pickGoal's
    // park/cafe split and addAgent's colour draw from this stream.
    return JSON.parse(JSON.stringify({ agents: this.agents, memories: this.memories, events, tick: this.tick, simMinutes: this.simMinutes, seed: this.seed, rngState: this.rng.state(), completed: this.completed, interactions: this.interactions, convPairs, lastTalk, lastSocial, lastShop, lastCommute }))
  }
  restore(s: any) {
    // A corrupt or hand-edited save must be rejected BEFORE it replaces
    // the live world: WorldSchema only checks that agents is an array of
    // anything, so an entry with a null personality (or a missing path,
    // stats, or workplace) passed validation, restore() accepted it, and
    // step() then threw on the first decision tick reading energyNeed of
    // null — inside Phaser's update loop, with no alert and no recovery,
    // while the pre-load world was already gone (doLoad's "corrupted"
    // alert never fired, because restore itself had not thrown). Validate
    // every entry up front and throw before mutating anything, so the
    // load is refused atomically and the current world keeps running.
    // Only the fields step() reads unconditionally are required: pos is
    // already repaired by the snap below, home and color are never read
    // by the engine, and a missing _target just means "pick a fresh goal".
    // A world with no agents is not a world: live operation always
    // holds at least one (24 seeded, addAgent only ever adds), so an
    // empty list can only come from a hand-edited save — and loading
    // it silently wiped the live city to zero agents, ticked on with
    // nothing in it, and told the user "World loaded." The 24 agents
    // and all their state were gone from the session; only a page
    // reload (losing everything since the last good save) brought
    // them back. Refuse it like a missing list, before anything is
    // mutated.
    if (!Array.isArray(s.agents) || s.agents.length === 0) throw new Error('Saved world has no agent list')
    // The counters are assigned unchecked further down, and the agent
    // validation above never looks at them — but WorldSchema's
    // z.number() accepts Infinity and -Infinity, so a hand-edited save
    // with simMinutes Infinity passed the schema gate and loaded: the
    // clock then read "NaN:NaN" forever (hour is NaN, so Sleep never
    // fires and no day/night cycle ever runs), simMinutes++ stayed
    // Infinity, and tick/completed/interactions stuck at Infinity too
    // — every counter display permanently broken. A negative
    // simMinutes is the same failure in the other direction: hour -12
    // makes Sleep score 90 around the clock and the clock reads
    // "-12:-20" for days. Live operation only ever produces finite
    // counts >= 0 (simMinutes starts at 480 and only climbs), so
    // reject anything else here, up front, before anything is mutated
    // — the same atomic refusal the agent checks give.
    for (const k of ['tick', 'simMinutes', 'completed', 'interactions'] as const) {
      // Counters are whole numbers in live operation — tick++ and
      // simMinutes++ advance them one at a time — so a fractional
      // value can only come from a hand-edited save, and it shows:
      // simMinutes 480.5 loaded fine and the clock read "08:0.5"
      // until the next whole minute ticked over. Refuse fractions
      // with the other malformed counters.
      if (!Number.isInteger(s[k]) || s[k] < 0) throw new Error('Saved world has malformed counters')
    }
    // tick and simMinutes are not independent counters: they start at
    // (0, 480) and step() increments both in the same decision tick,
    // so every genuine save satisfies simMinutes - tick === 480. The
    // checks above validated each in isolation, so a hand-edited tick
    // loaded incoherent with the clock: tick 999999 against
    // simMinutes 3480 showed "Tick: 1000119 · Time: 12:00", and
    // because relevantMemories scores recency as tick - memory.tick,
    // every pre-load memory's age ballooned to ~997,000 ticks, so
    // any memory formed after the load permanently outranked the
    // agent's whole pre-load history. A tick edited down to 0 failed
    // the other way: the memory filter below keeps only memories
    // with tick <= s.tick, so the load silently dropped every memory
    // the world had lived while still reporting success. simMinutes
    // is the timeline every timer, window and goal clock validates
    // against, so tick is re-derived from it rather than trusted; a
    // simMinutes below the 480 start can only come from a
    // hand-edited save (live operation starts there and only climbs)
    // and is refused like the other malformed counters. A real save
    // is never touched: it already satisfies the pairing.
    if (s.simMinutes < 480) throw new Error('Saved world has malformed counters')
    s.tick = s.simMinutes - 480
    if (typeof s.seed === 'number' && (!Number.isFinite(s.seed) || s.seed < 0)) throw new Error('Saved world has malformed counters')
    const seenIds = new Set<string>()
    const seenNames = new Set<string>()
    const seenRoles = new Map<string, string>()
    for (const a of s.agents) {
      // Identity strings must be usable, not just strings. Live ids
      // are generated (`agent-<i>-<name>` seeds, nid() for added
      // agents), so an id is never blank and never names an
      // Object.prototype member — but relationships are a plain
      // object keyed by agent id, and tryPair reads
      // `relationships[other.id] ?? 50` before adding 8. A
      // hand-edited id of 'constructor' or 'toString' reads back as
      // the inherited function, so the first conversation stored NaN
      // as the score (function + 8 is a string, Math.min(100, NaN)
      // is NaN) and it stayed NaN forever, showing "NaN/100" in the
      // inspector; '__proto__' was swallowed by the prototype
      // setter on assignment, leaving a one-sided 58/100 the mirror
      // repair below then deleted outright. A blank id breaks
      // selection instead: selectedAgent() treats '' as "no
      // selection" and shows the first agent, so the blank-id agent
      // could never be inspected. Blank names and roles are the
      // same class of malformed identity — the Add Agent form trims
      // and requires both, so live operation never writes one, yet
      // a blank name loaded as a blank registry row, city label and
      // event attribution. `a.id in {}` is true exactly for the
      // inherited member names that defeat the `?? 50` default.
      const bad = !a || typeof a !== 'object'
        || typeof a.id !== 'string' || a.id.trim() === '' || a.id in {}
        || typeof a.name !== 'string' || a.name.trim() === ''
        || typeof a.role !== 'string' || a.role.trim() === ''
        || !a.personality || typeof a.personality !== 'object'
        || !Number.isFinite(a.personality.sociability) || !Number.isFinite(a.personality.energyNeed)
        || !Number.isFinite(a.personality.curiosity) || !Number.isFinite(a.personality.routine)
        || !Number.isFinite(a.energy) || !Number.isFinite(a.hunger) || !Number.isFinite(a.mood) || !Number.isFinite(a.confidence)
        || typeof a.state !== 'string' || !AGENT_STATES.includes(a.state) || !Array.isArray(a.path)
        || !Number.isFinite(a.activityUntil) || !Number.isFinite(a.cooldownUntil)
        || typeof a.goal !== 'string' || typeof a.activity !== 'string' || typeof a.intention !== 'string' || typeof a.thought !== 'string'
        || !Array.isArray(a.recentActions) || !a.relationships || typeof a.relationships !== 'object'
        || typeof a.workplace !== 'string' || !LOCATIONS.some(l => l.id === a.workplace)
      if (bad) throw new Error('Saved world has a malformed agent entry')
      // Agent ids are the key for everything downstream — resetAgent,
      // setSociability, the inspector selection, the conversation
      // timers and the Phaser sprite map all find an agent by id — so
      // two entries sharing one id silently split the world in two:
      // actions address only the first twin (a reset left the second
      // twin Resting while the first went Idle), their conversation
      // timers overwrite each other in the conv map, and the second
      // twin never gets a sprite (the scene map already holds the id),
      // so it walks the city invisible while listed in the registry. A
      // save can only hold duplicates if it was hand-edited — snapshot
      // ids are unique by construction — so reject it like any other
      // malformed entry, before anything is mutated.
      if (seenIds.has(a.id)) throw new Error('Saved world has a duplicate agent id')
      seenIds.add(a.id)
      // The name and role get the same normalization addAgent gives
      // them: collapseWs collapses the name's spacing and
      // canonicalRole trims and case-matches the role, so live
      // operation only ever stores the single-spaced name and the
      // canonical role spelling. A hand-edited ' chef ' loaded
      // verbatim missed the Chef palette (a hashed fallback sprite
      // with no hat) and showed as a separate ' chef ' entry in the
      // role filter; a 'Mary  Jane' beside a 'Mary Jane' (or a tab,
      // or padding an invisible strip leaves behind) loaded as her
      // identical-looking twin, which the duplicate check below
      // could not see while the spacing survived. A real save is
      // never touched: its names and roles are already in this form.
      a.name = collapseWs(a.name)
      // A name/role of only invisible characters passes the trim
      // check above but is blank once stripped, like the blank the
      // form rejects; reject it instead of loading a blank agent.
      // A name of only joiners (kept inside real names, so not
      // stripped above) is blank the same way; a joiner-only role
      // already collapses to '' through canonicalRole below.
      if (a.name.replace(/[\u200c\u200d]/g, '').trim() === '') throw new Error('Saved world has a malformed agent entry')
      // Names are unique in live operation too: the seed table's 24
      // names are distinct and the Add Agent form rejects a name an
      // existing agent already has (compared trimmed and
      // case-insensitively) — but restore() never checked, so a
      // hand-edited save loaded two (or three, via 'Sam' / ' sam '
      // spellings the trim above collapses) agents answering to one
      // name. The name is the identity the user reads everywhere:
      // three identical registry rows and city labels, event and
      // memory attribution that cannot say which Sam acted, and —
      // when two of them talked — "Sam and Sam talked at Central
      // Park" in the event log with "Relationship with Sam
      // improved" recorded on Sam himself. Reject a duplicate name
      // like a duplicate id, before anything is mutated. A real
      // save is never touched: its names are already unique.
      const nameKey = caseKey(a.name)
      if (seenNames.has(nameKey)) throw new Error('Saved world has a duplicate agent name')
      seenNames.add(nameKey)
      a.role = canonicalRole(a.role)
      if (a.role === '') throw new Error('Saved world has a malformed agent entry')
      // Case variants of one unknown role merge to the first
      // spelling in the save, the way addAgent now reuses the
      // spelling already in the city: a save written before that
      // fix holds a 'Wizard' and a 'wizard' as two role-filter
      // entries for one occupation, each filtering to one agent.
      // The join-event check below compares case-insensitively, so
      // the merged agent's genuine join — naming its typed case —
      // survives and is re-derived with the merged spelling. A
      // real save is never touched: its roles already agree.
      const roleKey = caseKey(a.role)
      a.role = seenRoles.get(roleKey) ?? (seenRoles.set(roleKey, a.role), a.role)
      // The workplace gets the same agreement check the target's
      // location gets below, against the role instead of the saved
      // field: live operation only ever assigns a workplace from the
      // role (the seed table, or addAgent's WORKPLACE_BY_ROLE with
      // the office fallback for unknown roles), but restore() trusted
      // the saved workplace verbatim — and the Working-target check
      // compares the target against that same field, so a save
      // forging both (workplace 'park' plus a Working target at
      // Central Park on a Software Developer) carried the target
      // past the check and banked the shift there, the phantom
      // completion that check exists to prevent. A forged workplace
      // alone was permanent the same way: a Chef restored with
      // workplace 'office' worked at the Office Building for the
      // rest of the session, the wrong-workplace behaviour addAgent's
      // role lookup fixed for new agents. Normalize to the role's
      // workplace (Student keeps either of its two seed workplaces);
      // the target check below then drops a Working target that no
      // longer agrees, and the phantom-activity repair idles the
      // agent to pick a fresh goal. A real save is never touched:
      // its workplaces already come from the role.
      const roleWorkplaces = WORKPLACES_BY_ROLE[a.role] ?? ['office']
      if (!roleWorkplaces.includes(a.workplace)) a.workplace = roleWorkplaces[0]
      // A malformed destination or activity target is repairable, not
      // fatal: a bad dest is display-only (the engine only ever writes
      // it), and a bad _target just means the agent picks a fresh goal
      // on arrival instead of resuming — both are normalized here so a
      // hand-edited save with a stale pointer does not reject the whole
      // world the way a missing personality or path must.
      // A destination is a tile (a location entrance), so its
      // coordinates are integers in live operation — fractional
      // coordinates exist only in pos, mid-walk. A fractional dest
      // passed the old finite check and then crashed the stale-route
      // repair below, which indexes the grid with dest.y:
      // grid[5.5] is undefined, so grid[5.5][x] threw a TypeError
      // after this.agents had already been replaced, leaving a
      // half-loaded world behind a "was not loaded" alert. Drop a
      // non-integer dest like any other malformed one.
      if (a.dest !== null && (typeof a.dest !== 'object' || !Number.isInteger(a.dest.x) || !Number.isInteger(a.dest.y))) a.dest = null
      // Recent actions are display-only history, like memories and
      // events — and restore() drops malformed memory/event rows
      // instead of rejecting the world — but the agent check above
      // only verified recentActions is an array. A hand-edited save
      // with a non-string entry (an object, a number) passed that
      // check and reached the inspector, which renders each entry as
      // a React child: an object child throws "Objects are not valid
      // as a React child" and, with no error boundary, blanks the
      // whole app right after the load. Drop non-string entries the
      // way the history filters drop malformed rows; a real save only
      // ever holds strings (complete() unshifts `${goal} at ${loc}`),
      // capped at 5, so it is never touched.
      // The string entries were still trusted verbatim, though:
      // complete() is the only writer, and it writes a fixed
      // template — the goal it just completed at the location whose
      // entrance the agent stands on, so the goal happens at that
      // location for that agent (Working at its own workplace, Eat
      // at the restaurant/cafe, and so on — the same agreement
      // LOCATIONS_FOR_TARGET_STATE enforces on targets; a 45k-minute
      // probe over three seeds, chaos operations included, saw only
      // the 15 such entries and never complete()'s 'at town'
      // fallback, because a completing agent always stands on an
      // entrance). A hand-edited save therefore loaded forged
      // history the inspector's Recent Actions displayed as the
      // agent's own past — "Work at Central Park" and "Deleted the
      // city" on an office worker, "Eat at Office Building" —
      // crowding genuine entries out through the 5-cap and
      // persisting across every later save. Keep only entries
      // complete() could have written for this agent (its workplace
      // is already normalized above); a real save is never touched.
      const validActions = new Set(Object.entries(GOAL_FOR_TARGET_STATE).flatMap(([state, goal]) => (state === 'Working' ? [a.workplace] : LOCATIONS_FOR_TARGET_STATE[state]).map(id => `${goal} at ${LOCATIONS.find(l => l.id === id)!.name}`)))
      a.recentActions = a.recentActions.filter((x: unknown) => typeof x === 'string' && validActions.has(x)).slice(0, 5)
      // Finite is not the same as in range: the check above passes
      // energy 500 or sociability 500, and those values then poison
      // the restored world — the inspector showed "Energy: 350%"
      // after 600 sim-minutes (the 0.25/min drain takes days to walk
      // 500 back to 100), and a sociability-500 agent picked
      // Socialize at every decision for 3,000 minutes, never working
      // or eating, because its utility (500 * 0.8) outbid even a
      // critical-hunger meal (160). Every bounded stat and trait
      // lives in [0, 100] in live operation (step(), complete() and
      // setSociability all clamp to it), so clamp a restored agent
      // to the same range; the top-level sociability copy falls back
      // to the authoritative personality value when it is not a
      // finite number at all. Relationship scores are displayed as
      // v/100 and arrive() only clamps the top, so an out-of-range
      // score showed as "999/100" and a NaN score stayed NaN
      // forever (Math.min(100, NaN + 8) is NaN) — clamp finite
      // scores and drop non-finite ones.
      const clamp100 = (n: number) => Math.max(0, Math.min(100, n))
      a.energy = clamp100(a.energy); a.hunger = clamp100(a.hunger); a.mood = clamp100(a.mood); a.confidence = clamp100(a.confidence)
      a.personality.sociability = clamp100(a.personality.sociability); a.personality.energyNeed = clamp100(a.personality.energyNeed); a.personality.curiosity = clamp100(a.personality.curiosity); a.personality.routine = clamp100(a.personality.routine)
      // The top-level sociability is a display copy of the personality
      // value: pickGoal reads personality.sociability, the inspector
      // shows the top-level one, and setSociability keeps the two in
      // sync. The old fallback only synced when the copy was not a
      // finite number, so a hand-edited save with sociability 20
      // against personality 80 loaded with the two disagreeing — the
      // panel showed "Sociability: 20%" for an agent whose goals were
      // chosen as if it were 80. Personality is authoritative; the
      // copy always takes its value. A real save is never touched:
      // live operation keeps the two equal.
      a.sociability = a.personality.sociability
      // step() skips any agent whose paused flag is truthy, so a
      // hand-edited save with paused: "yes" froze the agent forever —
      // Idle, no goal, no drain, nothing ever unpausing it. Live
      // operation only ever writes a boolean, so coerce to one.
      a.paused = a.paused === true
      // Relationships are a plain object keyed by agent id in live
      // operation — tryPair writes a.relationships[other.id] — but an
      // array passes the typeof check above, and a hand-edited save
      // with relationships: [] loaded with the array in place. The
      // scores still worked live (a named property on an array reads
      // back fine), so conversations formed relationships and the
      // inspector showed them — but snapshot()'s JSON round-trip
      // drops named properties on arrays, so the next save wrote []
      // and every relationship formed since the load silently
      // vanished (90 live entries, 0 after a save/reload cycle in a
      // probe). An array's own entries are index-keyed and can never
      // name an agent, so replace it with the empty plain object
      // live operation starts from, the way the other repairable
      // fields above are normalized. A real save is never touched:
      // snapshot() only ever writes the plain object.
      if (Array.isArray(a.relationships)) a.relationships = {}
      for (const [id, v] of Object.entries(a.relationships)) {
        if (Number.isFinite(v)) a.relationships[id] = clamp100(v as number); else delete a.relationships[id]
      }
      const t = (a as any)._target
      if (t !== undefined && (!t || typeof t !== 'object' || !t.loc || typeof t.loc !== 'object' || !t.loc.entrance || !Number.isFinite(t.loc.entrance.x) || !Number.isFinite(t.loc.entrance.y) || typeof t.state !== 'string' || !AGENT_STATES.includes(t.state as AgentState) || typeof t.activity !== 'string' || !Number.isFinite(t.durationMin))) (a as any)._target = undefined
      // A saved activity target names its location by id, but the whole
      // location object rides along in the save — entrance included — so
      // a hand-edited entrance can point somewhere the activity never
      // happens: the path repair below then re-routed the agent to the
      // edited entrance and arrive() set it Working there, logging a
      // phantom "completed work" at Central Park for an office shift.
      // Live targets always reference a real location, so replace the
      // saved copy with the canonical one; a target naming no real
      // location is dropped like any other malformed target, and the
      // agent picks a fresh goal instead of arriving somewhere that
      // does not exist. The state gets the same check the agent's own
      // state gets: a _target with state 'Dancing' passed the old
      // string-only check and arrive() set the agent to it, leaving it
      // in a bogus state the exhaustion interrupt never covers until
      // the window passed.
      else if (t !== undefined) {
        const real = LOCATIONS.find(l => l.id === t.loc.id)
        if (!real) (a as any)._target = undefined
        else {
          (a as any)._target.loc = real;
          // The activity text gets the same canonicalization as the
          // location (see ACTIVITY_FOR_TARGET_STATE): arrive() and
          // the Socializing resume copy it onto the agent, so a
          // forged text would otherwise surface as the agent's
          // activity on arrival even if the display below is fixed.
          (a as any)._target.activity = t.state === 'Working' ? `Working at ${real.name}` : ACTIVITY_FOR_TARGET_STATE[t.state as string] ?? t.activity
        }
      }
      // The target must also agree with the agent carrying it (see
      // GOAL_FOR_TARGET_STATE): goal and target are set together in
      // setGoal, and arrive() sets the agent's state from the target,
      // so live operation only ever holds a target whose goal matches
      // and whose state is the agent's own state — or, for a Walking
      // agent, the activity it is walking to, and for a Conversing or
      // post-conversation Idle agent, the Socializing outing a
      // conversation interrupted. Anything else is a hand-edited
      // mismatch, and keeping it splits complete() in two: rewards
      // follow the state while the log, recentActions and goal
      // clocks follow the goal, so a Working agent with goal 'Eat'
      // banked a shift's confidence and logged "Eat at Office
      // Building". Drop the target like any other malformed one; the
      // phantom-activity and stale-walk repairs below then idle or
      // re-route the agent so it picks a fresh, consistent goal. A
      // real save is never touched: its targets always agree.
      const keptTarget: any = (a as any)._target
      if (keptTarget) {
        const goalForState = GOAL_FOR_TARGET_STATE[keptTarget.state as string]
        const stateAgrees = a.state === keptTarget.state || a.state === 'Walking' || (keptTarget.state === 'Socializing' && (a.state === 'Conversing' || a.state === 'Idle'))
        // The location must agree too (see LOCATIONS_FOR_TARGET_STATE):
        // goal and state can both match while the activity points at
        // a place it never happens — Working at the park for an
        // office worker, Eating at the office — and arrive() /
        // complete() would then run the activity there. Drop such a
        // target the same way; the phantom-activity and stale-walk
        // repairs below idle or re-route the agent so it picks a
        // fresh goal at a place the activity belongs. A real save is
        // never touched: pickGoal only ever builds targets at these
        // locations, and a Working target always names the agent's
        // workplace.
        const locAgrees = keptTarget.state === 'Working' ? keptTarget.loc.id === a.workplace : (LOCATIONS_FOR_TARGET_STATE[keptTarget.state as string] ?? []).includes(keptTarget.loc.id)
        if (!goalForState || a.goal !== goalForState || !stateAgrees || !locAgrees) (a as any)._target = undefined
      }
      // Timers are on the simMinutes timeline: live operation only ever
      // sets activityUntil up to 120 minutes out (a full night's sleep)
      // and cooldownUntil up to 5 minutes out (the post-conversation
      // break). A hand-edited save with activityUntil or cooldownUntil
      // a million minutes out passed the finite check above and then
      // stranded the agent — a Resting agent never finished its rest
      // (Resting has no exhaustion interrupt), an Eating agent never
      // finished its meal, and an Idle agent never picked a new goal —
      // while hunger still rose and energy still drained around it. The
      // same bound applies to a saved activity target's duration:
      // arrive() turns durationMin into activityUntil, so a
      // million-minute duration strands the agent exactly the same way.
      // Clamp all three to the restored timeline (240 / 30 minutes is
      // twice the live maximum, so no real save is ever touched): a bad
      // timer can delay an agent by minutes, never strand it for days.
      // A target holder gets the tighter per-state bound on top (see
      // DURATION_FOR_TARGET_STATE): the generic 240 still let a
      // 30-minute meal or a 15-minute commute run for four hours.
      if (a.activityUntil > s.simMinutes + 240) a.activityUntil = s.simMinutes + 240
      if (a.cooldownUntil > s.simMinutes + 30) a.cooldownUntil = s.simMinutes + 30
      const durTarget: any = (a as any)._target
      if (durTarget) {
        const dur = DURATION_FOR_TARGET_STATE[durTarget.state as string]
        if (dur) {
          durTarget.durationMin = dur
          if (a.activityUntil > s.simMinutes + dur) a.activityUntil = s.simMinutes + dur
        }
      }
      // An activity state with no live activity target is a phantom:
      // live operation only ever enters Working, Eating, Resting,
      // Sleeping, Socializing, Shopping or Commuting through
      // arrive(), which always sets _target with the state, and
      // complete() / resetAgent() clear state and target together — so
      // a saved agent in one of those states without a target can only
      // come from a hand-edited save (restore() drops a malformed
      // _target above). Without this the agent sat in the activity
      // until its window passed and then complete() logged a goal it
      // never performed — a restored "Working" agent standing at home
      // logged "Work at Residential District", and one standing at the
      // park logged "Work at Central Park" — inflating the completed
      // count with work that never happened. Drop the activity the way
      // the stale-walk repair drops a walk with no route, so the agent
      // picks a fresh goal on the next decision tick. A real save is
      // never touched: its activity states always carry a target.
      // The position gets the same repair: an activity-state agent
      // with a valid target that is standing somewhere else — a
      // hand-edited pos, or a save from before a map change — "worked"
      // its whole shift at the wrong place (a Working agent restored
      // at the park entrance logged "Work at Central Park"). Live
      // operation only ever sets an activity state on arrival, so the
      // agent is always standing exactly on its target's entrance;
      // put a stray one back there instead of letting it work where
      // it is not. A real save is never touched: its activity-state
      // agents already stand on their entrance.
      const ACTIVITY_STATES = ['Working', 'Eating', 'Resting', 'Sleeping', 'Socializing', 'Shopping', 'Commuting']
      const liveTarget: any = (a as any)._target
      // An activity state whose window has already passed is the same
      // phantom with a target attached: live operation only ever holds
      // an activity state with a future integer window — arrive() sets
      // activityUntil a whole number of minutes out, and the decision
      // tick completes the activity in the same tick the window is
      // reached, so no snapshot can catch one expired (0 violations in
      // a 3,000-minute probe across all 24 agents). The timer clamp
      // above bounds the window from above but not from below, so a
      // hand-edited save with a Working agent's activityUntil at or
      // before simMinutes loaded — and the first decision tick
      // completed the shift it never worked: +5 confidence banked and
      // "Work at Office Building" recorded within 3 minutes of the
      // load (completed 81 -> 82 in the probe; a Socializing agent
      // completed the same way). A Resting or Eating agent reaches
      // the same complete() call, banking its +40 energy or -50
      // hunger, and a fractional window (simMinutes + 0.5, which live
      // integer timelines never produce) completed on the next tick
      // too. Drop the activity — target included, so a Socializing
      // phantom cannot be completed through the Idle-resume path the
      // way a genuine post-conversation outing is — and let the agent
      // pick a fresh goal. A real save is never touched: its activity
      // windows are always future integers, and its one live expired
      // case (an Idle agent whose Socializing window passed during
      // the post-conversation cooldown) is not an activity state, so
      // it still completes below.
      const windowLive = Number.isInteger(a.activityUntil) && a.activityUntil > s.simMinutes
      if (ACTIVITY_STATES.includes(a.state) && (!liveTarget || !windowLive)) {
        a.state = 'Idle'; a.activity = 'Deciding what to do next'; a.dest = null; a.activityUntil = 0; a.cooldownUntil = 0; (a as any)._target = undefined
      } else if (ACTIVITY_STATES.includes(a.state) && liveTarget && (Math.round(a.pos?.x ?? NaN) !== liveTarget.loc.entrance.x || Math.round(a.pos?.y ?? NaN) !== liveTarget.loc.entrance.y)) {
        a.pos = { x: liveTarget.loc.entrance.x, y: liveTarget.loc.entrance.y }
      }
    }
    this.agents = s.agents
    // Relationship keys get the same check memory owners get below.
    // tryPair is the only writer of relationship scores and it always
    // writes both participants together — the same +8 from the same
    // 50 default — so a live entry always names another agent in the
    // list and is mirrored by an equal entry on that agent. The
    // per-agent repair above clamped the scores but never looked at
    // the keys, so a hand-edited save loaded with a relationship to
    // an agent who does not exist, a relationship with the agent
    // itself, and one-sided scores the partner's inspector
    // contradicted with "No relationships yet" — all permanent,
    // because nothing ever prunes the map, and a later conversation
    // only widens a one-sided gap (74 -> 82 against a fresh 58).
    // Drop entries live operation cannot produce; a real save is
    // never touched: its entries already mirror. This runs after
    // the agent loop because a key can name an agent later in the
    // list, which the per-agent pass has not seen yet.
    for (const a of this.agents) {
      for (const [id, v] of Object.entries(a.relationships)) {
        const other = this.agents.find(x => x.id === id)
        if (!other || other === a || other.relationships[a.id] !== v) delete a.relationships[id]
      }
    }
    // Memories and events are z.any() in WorldSchema, so a hand-edited
    // save can hold a null (or otherwise malformed) entry that passes
    // validation: the agent check above does not cover them. log()'s
    // 500-event pruning reads m.sourceEventId and ev.id on every
    // entry, so the first prune after the load threw a TypeError
    // inside step() — the same crash-on-corrupt-save failure the agent
    // validation fixed, just one field over — and the console filter
    // reads e.message.toLowerCase(), so a malformed event would throw
    // in render too. Drop malformed rows instead of rejecting the
    // world: a memory or event is history, not live state, and losing
    // one bad row beats losing the whole save. An event's category
    // must be one log() emits (EVENT_CATEGORIES): a forged category
    // loaded as a row the console filter could never select and the
    // Event Log showed under a category the city never produces.
    const okMemory = (m: any) => m && typeof m === 'object' && typeof m.id === 'string' && m.id.trim() !== '' && MEMORY_TYPES.includes(m.type) && typeof m.summary === 'string' && typeof m.ownerId === 'string' && typeof m.sourceEventId === 'string' && Number.isFinite(m.tick) && Number.isFinite(m.importance) && Number.isFinite(m.valence) && Array.isArray(m.agentIds)
    // An event row must be one log() could have written: a whole tick
    // on this timeline, an agent the world holds, and a location
    // that exists (every log() call passes both; see the message
    // templates below), and a SOCIAL event only ever happens where
    // Socialize does, the park or the cafe. The old shape check
    // looked at none of this, so a hand-edited save loaded events
    // stamped tick 999999, naming a ghost agentId with an object
    // for a locationId. The time and agentName fields are derived
    // in log() — time from the tick's clock, agentName from the
    // agent — so they are re-derived below instead of trusted: a
    // forged '99:99' clock and an 'Alice' attribution on Noah's
    // event both displayed verbatim in the Event Log and console.
    const nameById = new Map(this.agents.map(a => [a.id, a.name]))
    const timeForTick = (tick: number) => { const m = 480 + tick; return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` }
    // The message is the one displayed field the checks above still
    // trusted verbatim — time and agentName are re-derived below
    // because log() derives them, but each category's message is
    // just as fixed a template: MOVEMENT and GOAL name a goal that
    // happens at the event's location for that agent (the same
    // agreement LOCATIONS_FOR_TARGET_STATE enforces on targets,
    // with Working at the agent's own workplace), SOCIAL names the
    // other conversationalist, and SYSTEM names the role the agent
    // joined as. Every log() call also passes a real agent at a
    // real location — no caller ever logs the null 'System' agent
    // or a null location — so a hand-edited save loaded forged
    // history text the Event Log and console displayed as fact: a
    // "completed work" GOAL at Central Park for an office worker,
    // an "arrived at Office Building to eat" MOVEMENT, a null-agent
    // SYSTEM row announcing the city was deleted, and arbitrary
    // SOCIAL text. Drop rows whose message log() could not have
    // written, with the other forged rows; a SOCIAL row dropped
    // here orphans its memories, which the coherence filter below
    // drops with it. A real save is never touched: a 20k-minute
    // probe on three seeds (chaos operations included) held every
    // template, with no null-agent or null-location event.
    const agentById = new Map(this.agents.map(a => [a.id, a]))
    const goalsAtLocation = (locId: string, workplace: string) => Object.entries(GOAL_FOR_TARGET_STATE).filter(([state]) => state === 'Working' ? locId === workplace : LOCATIONS_FOR_TARGET_STATE[state].includes(locId)).map(([, goal]) => goal.toLowerCase())
    const messageOk = (e: any) => {
      // A pre-fix save's messages name the decomposed (or fullwidth /
      // ligature / curly-apostrophe / invisible-character /
      // hyphen-variant / curly-double-quote / double-spaced)
      // spelling while the restored name/role above are folded;
      // normalize the message once here, with the same collapseWs
      // the name gets, so every template check and name slice below
      // sees the same form instead of dropping genuine history as
      // forged.
      e.message = collapseWs(e.message)
      const a = agentById.get(e.agentId); const loc = LOCATIONS.find(l => l.id === e.locationId)
      if (!a || !loc) return false
      // Whitespace-collapsed and case-folded, not verbatim: a save
      // from before canonicalRole collapsed internal spacing holds
      // a join naming 'Bus  Driver' while the restored role reads
      // 'Bus Driver', and one from before case variants merged
      // holds a join naming 'wizard' while the restored role reads
      // 'Wizard' — dropping either genuine row as forged would
      // lose the join. The surviving row's message is re-derived
      // verbatim below.
      if (e.category === 'SYSTEM') return caseKey(collapseWs(e.message)) === caseKey(collapseWs(`${a.name} joined Smallville as ${a.role}.`))
      if (e.category === 'SOCIAL') {
        const pre = `${a.name} and `, suf = ` talked at ${loc.name} about their day.`
        if (!e.message.startsWith(pre) || !e.message.endsWith(suf)) return false
        const otherName = e.message.slice(pre.length, e.message.length - suf.length)
        return this.agents.some(o => o.id !== a.id && o.name === otherName)
      }
      const goals = goalsAtLocation(loc.id, a.workplace)
      return e.category === 'MOVEMENT' ? goals.some(g => e.message === `${a.name} arrived at ${loc.name} to ${g}.`) : goals.some(g => e.message === `${a.name} completed ${g}.`)
    }
    const okEvent = (e: any) => e && typeof e === 'object' && typeof e.id === 'string' && e.id.trim() !== '' && Number.isInteger(e.tick) && e.tick >= 0 && e.tick <= s.tick && EVENT_CATEGORIES.includes(e.category) && typeof e.message === 'string'
      && typeof e.agentId === 'string' && seenIds.has(e.agentId)
      && LOCATIONS.some(l => l.id === e.locationId)
      && (e.category !== 'SOCIAL' || e.locationId === 'park' || e.locationId === 'cafe')
      && messageOk(e)
    // Shape is not the whole live invariant for history either. Live
    // ids are unique (nid), memories are capped at 1000 with an owner
    // in the agent list and a tick no later than the engine's own,
    // and the event log stays bounded at the newest 500 plus the
    // events live memories reference (see log()). A hand-edited save
    // broke every part of that at once and loaded: 5,000 events
    // sharing one id were all "referenced" by 3,000 memories sharing
    // another, so log()'s pruning kept all 5,000 forever and the
    // Event Log view rendered 5,000 rows with duplicate React keys;
    // a memory stamped at tick 999999 outscored every real memory in
    // relevantMemories permanently (the recency term goes hugely
    // positive for a future tick); and memories owned by agents who
    // do not exist inflated the Memories metric with history nobody
    // lived. Normalize to the live bounds the way the agent repairs
    // above do — drop what live operation cannot produce, dedupe by
    // id keeping the newest copy, and re-apply the caps — so a bad
    // history row degrades to a lost row, never to a broken bound. A
    // real save is never touched: snapshot() already writes unique
    // ids, at most 1000 memories owned by its own agents at ticks up
    // to its own, and events inside the same retention rule.
    // The scoring fields get the same treatment: live operation only
    // writes importance 5 or 7 and valence 1, but relevantMemories
    // scores importance * 10 - age * 0.2, so a forged importance of
    // 1,000,000 topped relevance permanently (10,000,000 points decays
    // by 0.2 a tick — still first after 8,000 ticks) and a negative
    // one buried its memory forever. The scores were clamped to
    // [0, 10] / [-1, 1] so a forged score decays like a live one,
    // but the clamp still left scores tryPair cannot produce: an
    // episodic memory at importance 0 stayed buried under every
    // real memory, a relationship memory at importance 10 outranked
    // the episodic memory of a newer conversation, fractional
    // scores showed verbatim in the Memories view ("importance
    // 3.5"), and valence -1 sat on a memory whose summary says the
    // relationship improved. The scores are derived fields like the
    // tags and summary re-derived below — tryPair writes 7 for an
    // episodic memory, 5 for a relationship one, valence 1 for
    // both — so they are re-derived per type instead of clamped. A
    // real save is never touched: its scores already are those
    // values.
    const dedupeById = (rows: any[]) => { const seen = new Set<string>(); return rows.filter(r => !seen.has(r.id) && (seen.add(r.id), true)) }
    // History order is a live invariant too, and every consumer
    // assumes it: log() and addMemory() unshift, so both arrays are
    // newest-first (ticks non-increasing) in live operation — the
    // retention rules keep the first 500 events / 200 snapshot
    // events / 1000 memories by index, dedupeById above keeps the
    // first copy as the newest, and the console, Event Log,
    // Memories view and inspector all slice from the head. The
    // filters checked each row's tick but never the rows' order,
    // so a hand-edited save with its history reversed loaded
    // oldest-first: the console showed the city's oldest events as
    // its latest, Recent Memories listed an agent's earliest
    // conversations, and the index-based caps then dropped the
    // newest history instead of the oldest — a 600-event ascending
    // save kept ticks 0-499 and discarded 500-599, and the first
    // log() prune after the load did the same. Re-sort newest-first
    // (stable, so rows sharing a tick keep their saved order, the
    // only order live operation defines within a tick) before the
    // dedupes and caps run. A real save is never touched: its rows
    // are already newest-first, so the sort is the identity.
    const newestFirst = (rows: any[]) => rows.sort((x, y) => y.tick - x.tick)
    // Ids are not the only uniqueness live operation keeps. log() is
    // called once per happening — an agent arrives, completes a goal
    // or starts one conversation at most once per decision tick, and
    // tryPair writes each owner exactly one episodic and one
    // relationship memory per SOCIAL event — so no two live events
    // share category, agent, location, tick and message, and no two
    // live memories share owner, type and source event (a 20k-minute
    // probe on three seeds held both). dedupeById only collapsed
    // rows sharing an id, so a hand-edited save that re-issued the
    // same rows under fresh ids loaded them as duplicated history:
    // the Event Log and console showed the same conversation three
    // times, the inspector's Recent Memories listed one memory
    // three times, relevantMemories returned the copies in place of
    // real memories, and the Events/Memories metrics counted
    // history that happened once. Dedupe by content too; a real
    // save is never touched. For events the surviving copy must be
    // the one memories link to: memories name their source event by
    // id, so keeping a re-issued copy instead of the referenced
    // original would orphan every genuine memory of that
    // conversation and the coherence filter would drop them — the
    // same link log()'s retention rule spares referenced events
    // for. Prefer a referenced copy, else keep the first.
    const dedupeByContent = (rows: any[], key: (r: any) => string, prefer?: (r: any) => boolean) => { const kept = new Map<string, any>(); const out: any[] = []; for (const r of rows) { const k = key(r); const prev = kept.get(k); if (!prev) { kept.set(k, r); out.push(r) } else if (prefer && prefer(r) && !prefer(prev)) { out[out.indexOf(prev)] = r; kept.set(k, r) } } return out }
    // A SYSTEM event is stronger than content-unique: addAgent is its
    // only writer and an agent joins exactly once, so no agent ever
    // holds two SYSTEM rows, however their ticks and locations differ
    // (a content key collapses only copies sharing both). A
    // hand-edited save re-issuing one agent's join at 600 distinct
    // ticks loaded 295 of them — the retention cut kept the newest
    // 500 rows, most of them forged joins crowding genuine history
    // out — and the Event Log showed the agent joining hundreds of
    // times, persisting across every later save. Key SYSTEM rows by
    // agent alone in the dedupe below, keeping the newest copy like
    // every other deduped row; a save whose join was pruned or
    // cleared simply holds none. A real save is never touched: its
    // agents hold at most one each.
    const referencedEventIds = new Set((Array.isArray(s.memories) ? s.memories : []).map((m: any) => m?.sourceEventId))
    // The per-tick half of the same invariant is stronger than the
    // content key: an agent arrives, completes a goal or starts one
    // conversation at most once per tick (arrive() sets a window of
    // at least 15 minutes, complete() a cooldown, a conversation
    // runs 10 minutes before either participant can talk again), so
    // no agent holds two GOAL or two MOVEMENT rows at one tick
    // however their locations and messages differ, and no agent is
    // a participant in two SOCIAL rows at one tick. The content key
    // collapsed only copies sharing location and message, so a
    // hand-edited save issuing one agent all 9 goal/location pairs
    // as GOAL and MOVEMENT rows at each of 60 ticks loaded 249 GOAL
    // and 250 MOVEMENT rows for her — crowding every genuine GOAL
    // row out of the retention cut and inflating Completed to 249
    // against a saved 0 — and 23 SOCIAL rows naming her against
    // every other agent at one tick, each with its memory quartet,
    // loaded whole: 23 interactions, 92 memories and 23
    // relationships from a single minute, persisting across every
    // later save. Key GOAL and MOVEMENT rows by category, agent
    // and tick in the dedupe below, and drop a SOCIAL row whose
    // either participant already holds a conversation that tick —
    // before memories are filtered, so a dropped conversation's
    // quartet and history-less relationship entry go with it.
    // Memory-referenced SOCIAL rows claim their participants first,
    // the same preference the content dedupe gives them, so an
    // unreferenced re-issue cannot displace the conversation the
    // memories link to. A real save is never touched: its rows
    // already obey both rules, disjoint pairs included.
    // A memory's sourceEventId must name an event that survives the
    // filters above. Live operation maintains that link everywhere —
    // tryPair links each memory to the event log() just created, and
    // log(), clearEvents() and snapshot() all spare referenced events
    // so a memory outlives its source only by being pruned itself —
    // but the shape checks never looked at the link: a hand-edited
    // save (or one written before snapshot() kept referenced events)
    // loaded memories pointing at events that do not exist, and an
    // event dropped above for a forged category orphaned its
    // memories the same way. The dangling rows then persisted
    // forever, counted in the Memories metric as history whose
    // source event nobody can inspect. Drop them with the other
    // rows live operation cannot produce. A real save is never
    // touched: snapshot() writes every referenced event, well-formed.
    const dedupedEvents = dedupeByContent(dedupeById(newestFirst(Array.isArray(s.events) ? s.events.filter(okEvent) : [])), (ev: any) => ev.category === 'SYSTEM' ? `SYSTEM|${ev.agentId}` : ev.category === 'SOCIAL' ? `${ev.category}|${ev.agentId}|${ev.locationId}|${ev.tick}|${ev.message}` : `${ev.category}|${ev.agentId}|${ev.tick}`, (ev: any) => referencedEventIds.has(ev.id))
    const idByName = new Map(this.agents.map(a => [a.name, a.id]))
    const socialSeen = new Set<string>(); const keptSocial = new Set<string>()
    const socialRows = dedupedEvents.filter((ev: any) => ev.category === 'SOCIAL')
    for (const ev of [...socialRows.filter((ev: any) => referencedEventIds.has(ev.id)), ...socialRows.filter((ev: any) => !referencedEventIds.has(ev.id))]) {
      const locName = LOCATIONS.find(l => l.id === ev.locationId)!.name
      const otherName = ev.message.slice(`${nameById.get(ev.agentId)} and `.length, ev.message.length - ` talked at ${locName} about their day.`.length)
      const keys = [`${ev.agentId}|${ev.tick}`, `${idByName.get(otherName)}|${ev.tick}`]
      if (keys.some(k => socialSeen.has(k))) continue
      keys.forEach(k => socialSeen.add(k)); keptSocial.add(ev.id)
    }
    const afterSocial = dedupedEvents.filter((ev: any) => ev.category !== 'SOCIAL' || keptSocial.has(ev.id))
    // The categories one agent holds in one tick are fixed too, not
    // just the count per category: arrive() sets a window of at
    // least 15 minutes, complete() a cooldown, a conversation runs
    // 10 minutes, and a join is followed by a decision tick before
    // the agent can arrive, complete or talk — so live operation
    // only ever writes a single category for an agent in a tick,
    // or MOVEMENT+SOCIAL when an arrival pairs (a 20k-minute probe
    // on five seeds, adds, resets, pauses and clears included, held
    // exactly those sets; SOCIAL counting both participants). The
    // dedupes above keyed each category separately, so a
    // hand-edited save issuing one agent a GOAL and a MOVEMENT row
    // at each of 60 ticks loaded both rows every tick — 60 forged
    // completions inflating Completed against a saved 0 — and a
    // GOAL beside the conversation that same minute, or arrivals
    // and completions in the minute the agent joined, loaded the
    // same way. Drop the row whose loss costs least: a GOAL goes
    // against any same-tick MOVEMENT, SOCIAL or SYSTEM (the saved
    // completed count still stands if the GOAL was genuine), a
    // MOVEMENT goes against a join, and a join goes against a
    // conversation (a pruned or cleared join is a legitimate
    // shape, while dropping the SOCIAL row would orphan its
    // memory quartet). A real save is never touched: its rows
    // already hold only the live sets.
    const tickKey = (ev: any) => `${ev.agentId}|${ev.tick}`
    const movementKeys = new Set(afterSocial.filter((ev: any) => ev.category === 'MOVEMENT').map(tickKey))
    const systemKeys = new Set(afterSocial.filter((ev: any) => ev.category === 'SYSTEM').map(tickKey))
    const categoryEvents = afterSocial.filter((ev: any) => {
      const k = tickKey(ev)
      if (ev.category === 'GOAL') return !movementKeys.has(k) && !systemKeys.has(k) && !socialSeen.has(k)
      if (ev.category === 'SYSTEM') return !socialSeen.has(k)
      if (ev.category === 'MOVEMENT') return socialSeen.has(k) || !systemKeys.has(k)
      return true
    })
    // Completions are also spaced, not just unique per tick:
    // complete() sets a 2-minute cooldown and the shortest activity
    // (Commute) runs 15 minutes, so one agent's GOAL rows sit at
    // least 17 ticks apart — 16 when a Reset clears the cooldown
    // and the agent re-picks Commute at the bus stop on the next
    // decision tick. The exhaustion interrupt cannot beat that
    // either: it only cuts an activity pickGoal chose over Rest,
    // which bounds how empty the agent started it (probes on seven
    // seeds, 30k minutes each with random resets, pauses, adds and
    // clears, and on four seeds with every agent's sociability
    // slider at 100, all held a 17-tick minimum). The per-tick
    // dedupe above only collapsed GOAL rows sharing a tick, so a
    // hand-edited save issuing one agent a GOAL row at each of 60
    // consecutive ticks loaded 59 of them, inflating Completed
    // against a saved 0 and persisting across every later save.
    // Keep the earliest row of each 16-tick run, per agent, so a
    // flood collapses to the spacing live operation allows and
    // genuine rows before it anchor what survives. A real save is
    // never touched: its GOAL rows already sit further apart.
    const lastGoalTick = new Map<string, number>(); const keptGoals = new Set<string>()
    for (const ev of [...categoryEvents].reverse()) {
      if (ev.category !== 'GOAL') continue
      if (ev.tick - (lastGoalTick.get(ev.agentId) ?? -Infinity) < 16) continue
      lastGoalTick.set(ev.agentId, ev.tick); keptGoals.add(ev.id)
    }
    // Surviving history also has a sequence, not just well-formed
    // rows at live spacing. Retention keeps a newest-first suffix
    // plus the SOCIAL rows live memories reference, and
    // clearEvents() drops every unreferenced row, so between two
    // surviving unreferenced rows for one agent nothing
    // unreferenced can have been pruned or cleared away: a GOAL
    // row's next-older surviving row is the MOVEMENT arrival for
    // that goal at that location — or a SOCIAL row, since a
    // conversation release completes Socialize and a referenced
    // SOCIAL row can outlive a Clear that dropped the rows
    // between it and a later GOAL — a SOCIAL row's next-older
    // row for either participant is their Socialize arrival at
    // that location or an earlier conversation they resumed
    // from, and a SYSTEM join has no older row at all. Eating,
    // Resting and Sleeping are never exhaustion-interrupted, so
    // those GOAL rows also sit at least their full activity
    // after the arrival. The checks above looked at each row and
    // each tick in isolation, so a hand-edited save loaded a
    // GOAL row every 16 ticks with no arrivals at all, a meal
    // completed five minutes after arriving to eat it, and a
    // conversation for an agent whose previous row was a
    // completed shift — forged history inflating Completed and
    // Interactions and persisting across every later save. Walk
    // the rows oldest-first, tracking each agent's last surviving
    // row (both participants for a conversation), and drop a row
    // whose predecessor live operation cannot produce; a dropped
    // row does not become a predecessor, so a later row that
    // does follow its arrival still keeps. A first surviving row
    // is never dropped for its predecessor: its arrival may
    // legitimately be pruned or cleared. A real save is never
    // touched: five seeds at 30k minutes with resets, pauses,
    // adds and clears held the sequence live, in snapshots and
    // after restore, with event ids unchanged.
    const goalOf = (ev: any) => Object.values(GOAL_FOR_TARGET_STATE).map(g => g.toLowerCase()).find(g => ev.message.endsWith(` ${g}.`))
    const restorative: Record<string, number> = { eat: DURATION_FOR_TARGET_STATE.Eating, rest: DURATION_FOR_TARGET_STATE.Resting, sleep: DURATION_FOR_TARGET_STATE.Sleeping }
    const lastRow = new Map<string, any>(); const keptSequence = new Set<string>()
    // Within a tick an arrival precedes the conversation it pairs
    // into, whatever order the saved rows list them in: a reversed
    // history is repaired to newest-first above, which flips the
    // within-tick order of a genuine arrival pairing.
    const rank: Record<string, number> = { MOVEMENT: 0, SOCIAL: 1, GOAL: 2, SYSTEM: 3 }
    for (const ev of [...categoryEvents].sort((x: any, y: any) => x.tick - y.tick || rank[x.category] - rank[y.category])) {
      if (ev.category === 'GOAL' && !keptGoals.has(ev.id)) continue
      const participants = [ev.agentId]
      if (ev.category === 'SOCIAL') {
        const locName = LOCATIONS.find(l => l.id === ev.locationId)!.name
        const otherName = ev.message.slice(`${nameById.get(ev.agentId)} and `.length, ev.message.length - ` talked at ${locName} about their day.`.length)
        participants.push(idByName.get(otherName))
      }
      const prev = lastRow.get(ev.agentId)
      let keep = true
      if (ev.category === 'SYSTEM') keep = !prev
      else if (ev.category === 'GOAL' && prev && prev.category !== 'SOCIAL')
        keep = prev.category === 'MOVEMENT' && goalOf(prev) === goalOf(ev) && prev.locationId === ev.locationId
          && ev.tick - prev.tick >= (restorative[goalOf(ev)!] ?? 0)
      else if (ev.category === 'SOCIAL')
        keep = participants.every(id => { const p = lastRow.get(id); return !p || p.category === 'SOCIAL' || (p.category === 'MOVEMENT' && goalOf(p) === 'socialize' && p.locationId === ev.locationId) })
      if (!keep) continue
      keptSequence.add(ev.id)
      for (const id of participants) lastRow.set(id, ev)
    }
    const survivingEvents = categoryEvents.filter((ev: any) => keptSequence.has(ev.id))
      .map((ev: any) => { ev.time = timeForTick(ev.tick); ev.agentName = ev.agentId ? nameById.get(ev.agentId) : 'System'; if (ev.category === 'SYSTEM') ev.message = `${ev.agentName} joined Smallville as ${agentById.get(ev.agentId)!.role}.`; return ev })
    // Existence of the source event is not the whole link either.
    // tryPair is the only memory writer, and it writes each memory
    // in the same call that logs its SOCIAL event: the memory's
    // tick and location are that event's, its one participant is
    // the other conversationalist (a live agent, never the owner),
    // the event's agent is exactly one of the pair, and the
    // conversation increments both relationship scores in the same
    // call — scores nothing ever deletes, so a live memory's pair
    // always holds a relationship entry. The filters above checked
    // none of that, so a hand-edited save loaded a memory naming
    // its owner as its own participant, one naming a ghost, and
    // one naming a real agent who was never in the conversation —
    // the last hijacking relevance outright, since
    // relevantMemories adds +50 and relevanceWhy reports "Shares a
    // participant with this agent" for any participant id it is
    // handed. A memory sourced from a MOVEMENT event, stamped
    // five ticks before its source at a location the conversation
    // never visited, and a "Relationship with X improved" memory
    // whose relationship entries the same save deleted — the
    // inspector's Recent Memories contradicting its Relationships
    // panel — all loaded the same way. Drop rows that do not
    // cohere with their source event and the restored
    // relationships (already mirror-repaired above); the tags are
    // derived the same way ('social' + location, or
    // 'relationship'), so re-derive them instead of trusting a
    // saved copy. The summary is derived too — tryPair builds it
    // from the two names and the location, the episodic text
    // naming the event's agent first — but it was trusted
    // verbatim, so a coherent row could still carry forged text
    // ("Relationship with the Moon worsened after a betrayal")
    // that the Memories view and the inspector's Recent Memories
    // displayed as the agent's own history. Re-derive it with the
    // tags. A real save is never touched: a 20k-minute probe on
    // two seeds held every one of these invariants at the
    // 1000-memory cap.
    const eventById = new Map(survivingEvents.map((ev: any) => [ev.id, ev]))
    const coherentMemory = (m: any) => {
      const ev = eventById.get(m.sourceEventId)
      if (!ev || ev.category !== 'SOCIAL' || m.agentIds.length !== 1) return false
      const other = m.agentIds[0]
      if (typeof other !== 'string' || other === m.ownerId || !seenIds.has(other)) return false
      if (m.tick !== ev.tick || m.locationId !== ev.locationId) return false
      if ((ev.agentId === m.ownerId) === (ev.agentId === other)) return false
      // The event's message names its pair, and tryPair writes the
      // memories for exactly that pair — but the check above only
      // asks that the event's agent is one of the memory's pair,
      // not that the memory's pair is the event's. A hand-edited
      // save could re-point Alice's memory at Charlie, whom Alice
      // holds a genuine relationship with, while sourcing it from
      // the event "Alice and Bob talked at Central Park…": the row
      // passed, the summary re-derivation below rewrote it as
      // "Alice and Charlie talked at Central Park about their
      // day.", and the Memories view contradicted the Event Log's
      // record of the same conversation — Charlie also collected
      // the relevance participant bonus and relationship-floor
      // credit for a conversation she never had. Require the pair
      // the message names to be the memory's pair; messageOk has
      // already validated the template, so the named partner is
      // the text between the author's name and the location. A
      // real save is never touched: tryPair builds the message
      // and both participants' memories from the same two agents.
      const locName = LOCATIONS.find(l => l.id === ev.locationId)!.name
      const pre = `${nameById.get(ev.agentId)} and `, suf = ` talked at ${locName} about their day.`
      const namedOther = ev.message.slice(pre.length, ev.message.length - suf.length)
      if (namedOther !== nameById.get(ev.agentId === m.ownerId ? other : m.ownerId)) return false
      const owner = this.agents.find(a => a.id === m.ownerId)
      return !!owner && owner.relationships[other] !== undefined
    }
    this.memories = dedupeByContent(dedupeById(newestFirst((Array.isArray(s.memories) ? s.memories.filter(okMemory) : []).filter((m: any) => seenIds.has(m.ownerId) && Number.isInteger(m.tick) && m.tick >= 0 && m.tick <= s.tick && coherentMemory(m)))), (m: any) => `${m.ownerId}|${m.type}|${m.sourceEventId}`).slice(0, 1000).map((m: any) => { m.importance = m.type === 'relationship' ? 5 : 7; m.valence = 1; m.tags = m.type === 'relationship' ? ['relationship'] : ['social', m.locationId]; const locName = LOCATIONS.find(l => l.id === m.locationId)!.name; if (m.type === 'relationship') m.summary = `Relationship with ${nameById.get(m.agentIds[0])} improved after talking at ${locName}.`; else { const firstId = eventById.get(m.sourceEventId).agentId; m.summary = `${nameById.get(firstId)} and ${nameById.get(firstId === m.ownerId ? m.agentIds[0] : m.ownerId)} talked at ${locName} about their day.` } return m })
    const referencedEvents = new Set(this.memories.map(m => m.sourceEventId))
    this.events = survivingEvents.filter((ev: any, i: number) => i < 500 || referencedEvents.has(ev.id))
    // A conversation's history is one indivisible quartet: tryPair
    // writes exactly four memories per SOCIAL event (episodic and
    // relationship, for each participant) in the call that logs it.
    // The coherence filter above checks each surviving row against
    // its event, but never that the quartet is whole — so while the
    // history is complete (fewer than 1000 memories, so the cap
    // never pruned one and no memory of a real conversation can be
    // missing) a hand-edited save that deleted three of the four
    // loaded the survivor as a one-sided history: one participant
    // remembered the relationship improving while the other had no
    // memory of the talk at all, the one-sided shape tryPair's
    // mutual relationship memories exist to prevent. A SOCIAL event
    // stripped of all four memories loaded too, and the exact
    // interactions count below then counted a conversation nobody
    // remembers. Drop an incomplete conversation whole — its
    // surviving memories and its event — the way other history live
    // operation cannot produce is dropped; the counters and
    // relationship scores below then derive from whole quartets
    // only. At the 1000-memory cap pruning legitimately leaves
    // partial quartets and unreferenced SOCIAL events, so nothing
    // is dropped there. A real save is never touched: below the
    // cap its quartets are whole by construction (log(),
    // clearEvents() and snapshot() all spare referenced events),
    // and at the cap this block does not run.
    if (this.memories.length < 1000) {
      const quartetSize = new Map<string, number>()
      for (const m of this.memories) quartetSize.set(m.sourceEventId, (quartetSize.get(m.sourceEventId) ?? 0) + 1)
      this.memories = this.memories.filter(m => quartetSize.get(m.sourceEventId) === 4)
      this.events = this.events.filter(ev => ev.category !== 'SOCIAL' || quartetSize.get(ev.id) === 4)
    }
    this.tick = s.tick; this.simMinutes = s.simMinutes
    // The completed/interactions counters are bounded by the timeline
    // and the history that survives above, but they were assigned
    // verbatim. complete() runs at most once per agent per decision
    // tick — an exhaustion or conversation-release completion sets a
    // cooldown, so the decision branch cannot complete the same agent
    // again that tick, and the movement phase never completes — so a
    // world of n agents at tick t holds at most n * t completions.
    // tryPair pairs disjoint agents (both sides become Conversing
    // with conv entries, so neither can pair again that tick), so
    // interactions are at most floor(n / 2) * t. The other direction
    // is just as fixed: every completion logs exactly one GOAL event
    // and every interaction exactly one SOCIAL event, and the
    // surviving history is a subset of what was logged, so neither
    // counter can sit below its surviving event count. A hand-edited
    // save broke both directions at once and loaded: completed and
    // interactions of 999999 at tick 300 (bounds 7,200 and 3,600 for
    // 24 agents) showed in the Metrics panel as fact, and a save
    // zeroing both counters loaded with 97 GOAL events in its Event
    // Log against "Completed: 0" — counters contradicting the
    // history on the same screen, persisting across every later
    // save. Clamp both counters into their bounds the way the
    // timers and stat ranges above are clamped (the upper bound
    // never drops below the surviving history count, so the
    // counters always agree with the log). A real save is never
    // touched: a 20k-minute chaos probe on three seeds (adds,
    // resets, pauses and round-trips included) held every bound.
    const goalEvents = this.events.filter(ev => ev.category === 'GOAL').length
    const socialEvents = this.events.filter(ev => ev.category === 'SOCIAL').length
    this.completed = Math.min(Math.max(s.completed, goalEvents), Math.max(this.agents.length * s.tick, goalEvents))
    // Interactions are exact, not just bounded, while the memory
    // history is complete. tryPair is the only writer of both the
    // counter and the memories: each conversation increments
    // interactions once, logs exactly one SOCIAL event, and writes
    // four memories linking to it — and log(), clearEvents() and
    // snapshot() all spare referenced events, so while fewer than
    // 1000 memories survive (the cap never pruned one) every
    // conversation's SOCIAL event survives with them and the
    // surviving SOCIAL count IS the interaction count. The bounds
    // clamp alone still let a hand-edited save load interactions
    // 100 beside zero memories and zero SOCIAL events at tick 500
    // (well inside the 6,000 tick bound), showing "Interactions:
    // 100" in the Metrics panel for a city where nobody had ever
    // talked, persisting across every later save. Take the exact
    // count when the history is complete, the way the relationship
    // repair below takes the exact score; at the 1000-memory cap
    // pruned conversations are uncountable, so the bounds clamp
    // stands. Completed gets no exact value: GOAL events are
    // referenced by nothing, so clearEvents() and the retention
    // caps drop them from a genuine save. A real save is never
    // touched: its interactions already equal its SOCIAL count
    // while its history is complete (0 violations on three seeds
    // in a 30k-minute probe, clearEvents included).
    const historyComplete = this.memories.length < 1000
    this.interactions = historyComplete ? socialEvents : Math.min(Math.max(s.interactions, socialEvents), Math.max(Math.floor(this.agents.length / 2) * s.tick, socialEvents))
    // Relationship scores are bounded by the surviving history the
    // same way the counters are. tryPair is the only writer: each
    // conversation adds +8 from the 50 default, capped at 100, to
    // both participants together, and writes exactly one episodic
    // and one relationship memory per participant — so a pair's
    // score is min(100, 50 + 8 * C) for its conversation count C,
    // and the surviving memories of either type lower-bound C
    // (pruning at the 1000 cap only removes them). An entry alone
    // proves C >= 1 even when every memory of the pair was pruned,
    // so no live score sits below min(100, 50 + 8 * max(c, 1)), and
    // live scores are whole numbers. The repairs above checked the
    // entries' keys and mirror equality and clamped them to
    // [0, 100], but never compared a value against the history: a
    // hand-edited save loaded a pair at 0/0 beside two surviving
    // "Relationship with Leo improved" memories (the genuine score
    // was 66) — the inspector showed "Leo: 0/100" against Recent
    // Memories saying the relationship had improved twice, and the
    // pair's next conversation only reached 8 — and a mirrored
    // 58.5 persisted as "58.5/100". Raise each score to its
    // history floor and round it to the whole number live scores
    // are; the floor is pair-level (the larger surviving count of
    // the two directions), so both sides rise together and the
    // mirror the repair above restored still holds. A real save
    // is never touched: a 30k-minute probe on two seeds at the
    // 1000-memory cap held the floor for all 414/420 entries,
    // including 128/120 whose memories had all been pruned.
    // An entry with no surviving memories at all is the same class
    // while the history is complete: tryPair writes the entry and
    // the conversation's four memories in the same call, so below
    // the cap — where nothing was ever pruned — a live entry always
    // has memories behind it. The max(c, 1) floor treated the entry
    // alone as proof of one talk, so a hand-edited save loaded a
    // mirrored 58 between agents who had never talked, beside zero
    // memories and an interactions count of 0, and stripping a
    // pair's only conversation of its memories left the orphaned
    // 58 behind after the quartet repair dropped the conversation
    // whole. Drop a history-less entry while the history is
    // complete; at the cap pruning legitimately leaves entries
    // whose memories are gone (the floor above keeps those), and a
    // real save below the cap is never touched.
    // The floor and the rounding still left scores tryPair cannot
    // produce: min(100, 50 + 8 * C) only ever takes the values 58,
    // 66, 74, 82, 90, 98 and 100, but a mirrored 59 beside one
    // surviving conversation (floor 58) loaded as 59 — and 58.5
    // rounded to 59 — showing "59/100" in the inspector and
    // carrying the impossible value into every later conversation
    // (59 -> 67 -> 75). Snap each score to the lattice value its
    // conversation count implies. When the surviving history is
    // complete — fewer than 1000 memories, so the cap never pruned
    // one — the count is exact, not just a floor, and the score
    // takes min(100, 50 + 8 * max(c, 1)) outright: a forged 100
    // beside one surviving conversation in an 80-memory save
    // loaded as a maxed-out relationship the pair's single talk
    // never earned. At the cap the count above the floor is
    // unknowable, so the saved value's implied count is rounded
    // to the nearest whole conversation (100 keeps its capped
    // meaning, C >= 7) and raised to the floor. A real save is
    // never touched: genuine scores already sit on the lattice,
    // and an uncapped genuine save's scores already equal the
    // exact value (0 violations on three seeds in a probe).
    const pairMemories = new Map<string, number>()
    for (const m of this.memories) { const k = `${m.type}|${m.ownerId}|${m.agentIds[0]}`; pairMemories.set(k, (pairMemories.get(k) ?? 0) + 1) }
    for (const a of this.agents) {
      for (const otherId of Object.keys(a.relationships)) {
        const c = Math.max(...['episodic', 'relationship'].flatMap(t => [pairMemories.get(`${t}|${a.id}|${otherId}`) ?? 0, pairMemories.get(`${t}|${otherId}|${a.id}`) ?? 0]))
        if (historyComplete && c === 0) { delete a.relationships[otherId]; continue }
        const proven = Math.max(c, 1)
        if (historyComplete) { a.relationships[otherId] = Math.min(100, 50 + 8 * proven); continue }
        const v = a.relationships[otherId]
        const claimed = v >= 100 ? 7 : Math.round((v - 50) / 8)
        a.relationships[otherId] = Math.min(100, 50 + 8 * Math.max(claimed, proven))
      }
    }
    // A save can hold an agent position that is no longer walkable: a
    // hand-edited save, or a save from before a map change moved a
    // building onto that tile. setGoal silently drops the goal when A*
    // finds no path from an unwalkable start, so the agent stayed Idle
    // forever — no goal, no movement, no completions — while hunger
    // still rose and energy still drained (a restored agent on cafe
    // tile (3,3) was still Idle with zero completions after 120
    // sim-minutes). Snap such agents to the nearest walkable tile on
    // load, so a bad position can never brick an agent. Only the
    // position is repaired: a saved path still runs through walkable
    // waypoints, and an in-progress activity keeps its target and
    // window. A missing or non-finite position falls back to the
    // residential entrance.
    const homeEntrance = this.locById('residential').entrance
    for (const a of this.agents) {
      // Coerce with Number() before the keep-check, and write the
      // numbers back: Math.round alone coerces a string coordinate
      // ('6' -> 6), so a hand-edited save with pos { x: '6', y: 3 }
      // passed the walkable check with the string still in place —
      // and the movement loop's a.pos.x + dx / dist * remaining
      // concatenates strings ('6' + 0.05 = '60.05', then '60-0.05',
      // then NaN), walking the agent off the map within frames and
      // leaving it Walking forever at a NaN position. Anything that
      // does not coerce to a finite number snaps below like a
      // missing position.
      const px = Number(a.pos?.x), py = Number(a.pos?.y)
      const rx = Math.round(px), ry = Math.round(py)
      if (Number.isFinite(px) && Number.isFinite(py) && ry >= 0 && ry < GRID_H && rx >= 0 && rx < GRID_W && this.grid[ry][rx]) { a.pos = { x: px, y: py }; continue }
      const sx = Number.isFinite(rx) ? Math.max(0, Math.min(GRID_W - 1, rx)) : homeEntrance.x
      const sy = Number.isFinite(ry) ? Math.max(0, Math.min(GRID_H - 1, ry)) : homeEntrance.y
      const seen = new Set([`${sx},${sy}`]); const q: Array<[number, number]> = [[sx, sy]]
      let found: [number, number] | null = this.grid[sy][sx] ? [sx, sy] : null
      while (q.length && !found) {
        const [x, y] = q.shift()!
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as Array<[number, number]>) {
          if (nx < 0 || ny < 0 || nx >= GRID_W || ny >= GRID_H || seen.has(`${nx},${ny}`)) continue
          seen.add(`${nx},${ny}`)
          if (this.grid[ny][nx]) { found = [nx, ny]; break }
          q.push([nx, ny])
        }
      }
      const dest = found ? { x: found[0], y: found[1] } : homeEntrance
      a.pos = { x: dest.x, y: dest.y }
    }
    // A saved path can hold waypoints that are no longer walkable: a
    // hand-edited save, or a save from before a map change moved a
    // building onto a tile the route crossed. restore() used to trust
    // the path as long as it was an array, so a restored agent walked
    // straight through the building — or off the grid entirely (a
    // path to y=40 on a 16-tall map) — and ended up standing on a
    // tile no agent should ever occupy. The position snap above only
    // repairs where the agent stands, not where it is heading.
    // Re-route a walking agent from its (snapped) position to its
    // destination on the current grid when the saved route is stale;
    // if there is no valid destination or no route, drop the walk
    // and let the agent pick a fresh goal on the next decision tick
    // instead of following a route that no longer exists.
    // A route is also stale when it does not end where the agent is
    // going, even if every waypoint is walkable: a hand-edited save
    // can hold a valid route to the park entrance on an agent whose
    // destination and activity target say the office, and the
    // waypoint check above passed it — the agent then walked to the
    // park, arrive() fired with the office target, and it "worked"
    // at the park for 90 minutes, logging a phantom "completed
    // work" at Central Park. Live operation never produces that: a
    // path is built by A* to the destination entrance, so a live
    // route always ends at dest, and dest always agrees with the
    // activity target's entrance. A missing destination is the same
    // failure with no route to re-check against: a valid route on a
    // Walking agent with dest null was walked to the end and then
    // "arrived" at the office target while standing at the park.
    // The activity target's entrance is authoritative for the
    // arrival — arrive() reads it, not dest — so a route that ends
    // at dest but not at the target entrance is re-routed to the
    // target, and dest is updated to match; a route with no target
    // at all is only held to dest. A real save is never touched:
    // its routes end at dest, and dest agrees with the target.
    for (const a of this.agents) {
      if (!a.path.length) continue
      const dest = a.dest
      const destOk = !!dest && Number.isFinite(dest.x) && Number.isFinite(dest.y) && dest.y >= 0 && dest.y < GRID_H && dest.x >= 0 && dest.x < GRID_W && this.grid[dest.y][dest.x]
      const t = (a as any)._target
      const targetEntrance = t?.loc?.entrance
      const targetOk = !!targetEntrance && Number.isFinite(targetEntrance.x) && Number.isFinite(targetEntrance.y) && targetEntrance.y >= 0 && targetEntrance.y < GRID_H && targetEntrance.x >= 0 && targetEntrance.x < GRID_W && this.grid[targetEntrance.y][targetEntrance.x]
      const last = a.path[a.path.length - 1]
      const endsAtDest = destOk && !!last && last.x === dest!.x && last.y === dest!.y
      const endsAtTarget = !targetOk || (!!last && last.x === targetEntrance.x && last.y === targetEntrance.y)
      // A route is also stale when it does not start where the agent is
      // standing, even if every waypoint is walkable and it ends at the
      // right destination: live operation builds the route from the
      // agent's own tile, so path[0] is always the adjacent tile (or
      // the tile the agent already stands on). A hand-edited save can
      // hold a valid route to the right destination that starts across
      // town — and the movement loop then walks the agent in a straight
      // line to that first waypoint, through whatever is in between: an
      // agent restored at the cafe (6,3) with a route starting at the
      // restaurant (18,5) crossed the office building and stood on tile
      // (15,4), which no agent should ever occupy. The position snap
      // above already fixed where the agent stands; re-route from there
      // like any other stale route. A real save is never touched: its
      // routes always start adjacent to the agent.
      const first = a.path[0]
      const startsAtAgent = !!first && Math.abs(first.x - Math.round(a.pos.x)) + Math.abs(first.y - Math.round(a.pos.y)) <= 1
      // A route is also stale when consecutive waypoints are not
      // orthogonally adjacent, even if every waypoint is walkable and
      // the route starts and ends in the right places: live operation
      // builds routes with A*, so consecutive waypoints always differ
      // by exactly one tile, and the movement loop walks the agent in
      // a straight line to the next waypoint — so a hand-edited save
      // holding a route that skips tiles sends the agent gliding
      // diagonally across the map, through whatever is in between: an
      // agent restored at the north road (10,2) with a two-waypoint
      // route to (17,5) stood on tile (16,4), an office building tile
      // no agent should ever occupy. The waypoint, start and end
      // checks above all passed that route. A real save is never
      // touched: its routes are A* chains, adjacent throughout.
      const gapped = a.path.some((p, i) => {
        if (i === 0) return false
        const prev = a.path[i - 1]
        if (!p || typeof p !== 'object' || !prev || typeof prev !== 'object') return false
        return Math.abs(p.x - prev.x) + Math.abs(p.y - prev.y) !== 1
      })
      // A route is also stale when it revisits a tile, even if every
      // waypoint is walkable, adjacent to its neighbours, and the
      // route starts and ends in the right places: live operation
      // builds routes with A*, so a route is a shortest path and
      // never visits a tile twice. The checks above all passed a
      // hand-edited route that paced between two tiles 1,500 times
      // before heading to the office — 3,015 waypoints against the
      // 15-tile A* route — so the restored agent walked back and
      // forth at its home tile for 300 sim-minutes, 101 of them at
      // zero energy: the exhaustion interrupt never fires while a
      // path is non-empty, so the loop stranded it Walking instead
      // of letting it arrive, work, or rest. A tile visited twice
      // makes the route stale, so it is re-routed below like any
      // other stale route. A real save is never touched: its routes
      // are A* chains, each tile visited at most once.
      const seenTiles = new Set<string>()
      const loops = a.path.some(p => {
        if (!p || typeof p !== 'object') return false
        const k = `${p.x},${p.y}`
        if (seenTiles.has(k)) return true
        seenTiles.add(k); return false
      })
      // Waypoints are tiles too, so they are integers in live
      // operation (A* chains) — a fractional y passed the old finite
      // check and crashed this very grid lookup (grid[3.5] is
      // undefined), the same half-loaded-world throw the dest repair
      // above closes. A non-integer waypoint makes the route stale,
      // so it is re-routed below like any other stale route.
      const stale = a.path.some(p => !p || typeof p !== 'object' || !Number.isInteger(p.x) || !Number.isInteger(p.y) || p.y < 0 || p.y >= GRID_H || p.x < 0 || p.x >= GRID_W || !this.grid[p.y][p.x])
        || !destOk || !endsAtDest || !endsAtTarget || !startsAtAgent || gapped || loops
      if (!stale) continue
      const goal = targetOk ? targetEntrance : destOk ? dest : null
      const fresh = goal ? astar(this.grid, { x: Math.round(a.pos.x), y: Math.round(a.pos.y) }, goal) : []
      if (fresh.length) { a.path = fresh; if (targetOk) a.dest = { ...targetEntrance }; continue }
      // No valid route: abandon the walk. Clear the destination and
      // the activity target so the agent does not "arrive" somewhere
      // it never walked to. A walking agent goes Idle to pick a fresh
      // goal; any other state keeps its activity in place (a saved
      // path on a non-walking agent is stray data, not a walk).
      a.path = []; a.dest = null
      if (a.state === 'Walking') { (a as any)._target = undefined; a.state = 'Idle'; a.activity = 'Deciding what to do next'; a.activityUntil = 0; a.cooldownUntil = 0 }
    }
    // A path on an agent that is not Walking is stray data, not a walk:
    // live operation only ever sets a path together with the Walking
    // state (setGoal), and arrive() / complete() / resetAgent() all
    // clear it — but a hand-edited save (or a save from an older build)
    // can hold a valid route on a Working, Eating or Idle agent, and
    // the stale-path repair above only drops the route when it is
    // stale or has no destination. A valid route survived it, so the
    // movement loop walked the agent across town while its state still
    // said "Working" — a Working agent at the office entrance (14,5)
    // walked to the park (10,8) in 5 sim-minutes and then "arrived"
    // and kept working there. Only Walking agents walk; drop the route
    // for every other state and let the agent keep its activity in
    // place. An Idle agent also drops the destination with it: Idle
    // agents never carry one (complete() and the conversation release
    // both clear it), so a restored Idle agent must not show one
    // until it picks its next goal.
    for (const a of this.agents) {
      if (a.state === 'Walking' || !a.path.length) continue
      a.path = []
      if (a.state === 'Idle') a.dest = null
    }
    // A saved walk with no route at all is the same stale walk: a
    // hand-edited save (or a save from an older build) can hold state
    // 'Walking' with an empty path, and live operation never produces
    // one — setGoal only sets Walking with a non-empty path, and the
    // movement loop calls arrive() the moment the path empties. The
    // loop above skips empty paths, so without this the agent stood
    // frozen "Walking" in place until activityUntil passed, and the
    // decision tick then completed a goal it never walked to or
    // arrived at — a phantom "Work at town" in recentActions and a
    // +1 in the completed count. Drop the walk the same way the
    // stale-path repair does, so the agent picks a fresh goal on the
    // next decision tick.
    for (const a of this.agents) {
      if (a.state !== 'Walking' || a.path.length) continue
      a.dest = null; (a as any)._target = undefined; a.state = 'Idle'; a.activity = 'Deciding what to do next'; a.activityUntil = 0; a.cooldownUntil = 0
    }
    // A destination on an agent with no route is the same stale data
    // the loops above repair for agents with one: they clear an Idle
    // agent's dest only when dropping a saved route, and re-point a
    // Walking agent's dest only when re-routing it — so an agent saved
    // with an empty path kept whatever dest the save held. Live
    // operation never produces that: complete(), the conversation
    // release and resetAgent() clear dest when they leave an agent
    // Idle, and an active agent's dest is always its own entrance
    // (setGoal sets it, arrive() keeps it, the Socializing resume
    // restores it). A hand-edited save (or one from an older build)
    // could therefore restore an Idle agent still showing
    // "Destination: (10, 8)" while standing still — forever, when the
    // save also held it paused, since a paused agent never picks the
    // goal that would overwrite it — and a Working agent at the
    // office still pointing at the park. An Idle agent's target gets
    // the same treatment: live operation leaves an Idle agent holding
    // a target only when a conversation release paused its Socializing
    // outing, at that location's entrance — so any other target on an
    // Idle agent (a Working target, or a Socializing one the agent is
    // not standing at) is stale, and when its window passed during
    // the cooldown the decision tick completed it where the agent
    // stood: a phantom "Work at Central Park" for a shift never
    // worked. Normalize both here; a real save is never touched: its
    // Idle agents carry no dest, its active agents already point at
    // their entrance, and its post-conversation Idle agents keep
    // their Socializing target at the entrance.
    for (const a of this.agents) {
      if (a.path.length) continue
      const t: any = (a as any)._target
      if (a.state === 'Idle') {
        a.dest = null
        // An Idle agent's Socializing target is genuine only inside
        // the post-conversation cooldown that created it: the
        // release sets cooldownUntil five minutes out and the
        // decision tick resolves the outing — resume or complete —
        // in the tick the cooldown is reached, so live operation
        // only ever holds the pair with cooldownUntil 1-5 minutes
        // ahead (4,655-4,735 Idle-with-target ticks per 30k-minute
        // probe on three seeds, every one inside that window), an
        // integer activityUntil, and a window that cannot have
        // passed before the cooldown started (a window already past
        // at release is completed by the release itself, target
        // cleared). The checks above only asked where the agent
        // stands, so a hand-edited save holding an Idle agent at
        // the park entrance with an expired Socializing window and
        // no cooldown loaded — and the first decision tick banked
        // the outing it never took: "Socialize at Central Park"
        // recorded and completed +1 within 3 minutes of the load,
        // the phantom completion the expired-window repair closed
        // for Socializing agents, reached through the Idle state
        // that repair must exempt for the genuine cooldown case. A
        // fractional window completed the same way, and a forged
        // 30-minute cooldown only delayed the phantom. Drop a
        // target outside the genuine shape like any other stale
        // one; a real save is never touched: its post-conversation
        // agents sit inside the cooldown by construction, paused
        // ones included (their timers shift together).
        const liveOuting = t?.state === 'Socializing' && Math.round(a.pos.x) === t.loc.entrance.x && Math.round(a.pos.y) === t.loc.entrance.y
          && Number.isInteger(a.activityUntil) && a.cooldownUntil > this.simMinutes && a.cooldownUntil <= this.simMinutes + 5 && a.activityUntil > a.cooldownUntil - 5
        if (t && !liveOuting) { (a as any)._target = undefined; a.activityUntil = 0; a.cooldownUntil = 0 }
      } else a.dest = t ? { ...t.loc.entrance } : null
    }
    // The repairs above can leave an agent describing an activity it
    // no longer holds: the phantom-activity repair, the stale-walk
    // repairs and the Idle target drop all idle the agent (or drop
    // its target) without touching goal, intention or thought, so a
    // restored agent stood Idle showing "Goal: Work" and "Working at
    // Office Building." — indefinitely when the save also held it
    // paused, since a paused agent never picks the goal that would
    // overwrite them. That is the stale display complete() and
    // resetAgent() already reset when they leave an agent Idle; the
    // restore repairs were the paths that forgot. Normalize the
    // display to the live invariants: an agent holding a target
    // carries its goal as its intention (setGoal sets both), and an
    // agent holding none carries the neutral goal complete() leaves
    // behind, with the activity/thought pairing the Idle states live
    // operation produces. A real save is never touched: its agents
    // already satisfy both.
    // A target holder's activity and thought are derived the same
    // way: live operation sets them together with the state and
    // target (setGoal for a walk, arrive() for an activity, the
    // conversation release for the post-chat break), so the saved
    // copies are never trusted — a hand-edited save restored a
    // Working agent showing "Activity: Eating pizza" and a Walking
    // agent "Flying over the city" for its whole walk, indefinitely
    // while paused. The target's own activity text is already
    // canonical by the repair above, so deriving from it here and
    // on arrival agree. A real save is never touched: its activity
    // and thought already match its state and target.
    for (const a of this.agents) {
      const t: any = (a as any)._target
      if (t) {
        a.intention = a.goal
        if (a.state === 'Walking') { a.activity = `Walking to ${t.loc.name}`; a.thought = `Heading to ${t.loc.name} to ${a.goal.toLowerCase()}.` }
        else if (a.state === 'Idle') { a.activity = 'Finished conversation'; a.thought = 'Finished conversation.' }
        else { a.activity = t.activity; a.thought = activityThought(t.activity, t.loc.name) }
        continue
      }
      a.goal = 'Settle in'; a.intention = 'Find a routine'
      if (a.state === 'Idle') {
        // 'Arriving' is addAgent's new-agent display, preserved like
        // resetAgent's 'Reset': the repair used to rewrite it to
        // 'Deciding what to do next', so saving and loading before a
        // new agent's first decision tick (or while the sim is
        // paused, when that tick never comes) silently replaced its
        // activity and thought — a genuine save was not restored
        // untouched, the invariant every repair above maintains.
        if (a.activity !== 'Finished conversation' && a.activity !== 'Reset' && a.activity !== 'Arriving') a.activity = 'Deciding what to do next'
        a.thought = a.activity === 'Finished conversation' ? 'Finished conversation.' : a.activity === 'Reset' ? 'Starting over in Smallville.' : a.activity === 'Arriving' ? 'New in Smallville.' : 'Deciding what to do next.'
      } else if (a.state === 'Walking') {
        // A Walking agent holding no target is restore-only: live
        // operation sets target and Walking together (setGoal), so
        // this is an agent whose target the repairs above dropped as
        // malformed while its route to dest survived. The target
        // branch derives its activity from the target; without one
        // the saved activity survived verbatim, so a hand-edited
        // "Flying over the city" showed for the whole walk — and
        // indefinitely while the agent was paused, since a paused
        // walk never arrives at the arrive() repair that would
        // overwrite it — against the neutral thought below. Derive
        // from the destination the agent is actually walking to,
        // the way setGoal derives from its target location; a dest
        // that is no location's entrance (also restore-only: live
        // dests are always entrances) gets the plain text. A real
        // save is never touched: its Walking agents hold targets.
        const loc = a.dest ? LOCATIONS.find(l => l.entrance.x === a.dest!.x && l.entrance.y === a.dest!.y) : undefined
        a.activity = loc ? `Walking to ${loc.name}` : 'Walking'
        a.thought = loc ? `Heading to ${loc.name}.` : 'Heading somewhere.'
      } else a.thought = 'Deciding what to do next.'
    }
    // The seed is part of the snapshot (and required by WorldSchema), so
    // loading a save must restore it: without this the engine kept its
    // constructor seed (20261028 by default), and a save made after the
    // load wrote that seed against a different world's state. The rng
    // stream resumes at the saved sequence position (rngState) for the
    // same reason: without it a load continued with the receiving
    // engine's sequence and the same save diverged from itself. A save
    // from before rngState existed keeps the live stream, as it always
    // did — re-creating it from the seed would replay from the start.
    if (typeof s.seed === 'number') this.seed = s.seed
    if (Number.isInteger(s.rngState) && s.rngState >= 0 && s.rngState <= 0xffffffff) this.rng.setState(s.rngState)
    // Clear live conversation timers before rebuilding them from the
    // snapshot below: a stale entry from the pre-load session would
    // outlive the load — its `until` is on the old timeline, so a
    // restored Conversing agent could stay Conversing, talking to
    // nobody, until that stale timer passed, and a restored
    // Socializing agent could never be picked as a partner again
    // (arrive() requires !conv.has(o.id)).
    this.conv.clear()
    // The saved clock rows get the same drop-don't-trust treatment as
    // the history rows above. The old loops destructured each row
    // unchecked, so a malformed row (a null where a pair belongs)
    // threw a TypeError here — after this.agents and the counters
    // had already been replaced, leaving a half-loaded world behind
    // the "was not loaded" alert, the failure the up-front agent
    // validation exists to prevent. And the timestamp checks only
    // bounded the clocks from above: WorldSchema's z.number()
    // accepts negatives, fractions and -Infinity, so a hand-edited
    // save with lastSocial -100000 loaded and handed the agent the
    // maximum +80 loneliness bonus at once (the bonus is
    // simMinutes - at, capped) — the city-wide rush the comments
    // below claim a load never triggers, reached from below instead
    // of above; -Infinity even broke the next save, since
    // snapshot()'s JSON round-trip turns it into null and the
    // schema then refuses the save. Ghost ids (agents who do not
    // exist) and self-pairs in the no-repeat windows were kept the
    // same way, re-saved forever. Live operation only ever writes
    // whole-minute timestamps on this timeline, keyed by live
    // agents, with no-repeat windows between two different live
    // agents — so keep only rows of that shape and drop the rest
    // like malformed history rows. A real save is never touched.
    const restoreClock = (rows: any, clock: Map<string, number>) => {
      clock.clear()
      if (Array.isArray(rows)) {
        for (const row of rows) {
          if (!Array.isArray(row)) continue
          const [id, at] = row
          if (typeof id === 'string' && seenIds.has(id) && Number.isInteger(at) && at >= 0 && at <= this.simMinutes) clock.set(id, at)
        }
      }
      // Agents with no surviving entry — a save from before the
      // field existed, or a dropped row — start at the load, not
      // at "never", so the load does not max everyone's bonus.
      for (const a of this.agents) if (!clock.has(a.id)) clock.set(a.id, this.simMinutes)
    }
    // Restore the no-repeat windows from the snapshot, keeping only
    // entries on the restored timeline (a real save can only hold
    // expiries up to 30 minutes past its simMinutes; anything else is
    // a stale or hand-edited entry and is dropped, not trusted).
    // Without this, loading a save silently erased every window:
    // pairs that finished talking before the save could re-form
    // immediately after the load.
    this.lastTalk.clear()
    if (Array.isArray(s.lastTalk)) {
      for (const row of s.lastTalk) {
        if (!Array.isArray(row)) continue
        const [id, entries] = row
        if (typeof id !== 'string' || !seenIds.has(id) || !Array.isArray(entries)) continue
        for (const entry of entries) {
          if (!Array.isArray(entry)) continue
          const [other, until] = entry
          if (typeof other === 'string' && other !== id && seenIds.has(other) && Number.isInteger(until) && until > this.simMinutes && until <= this.simMinutes + 30) this.blockRePair(id, other, until)
        }
      }
    }
    // Restore the loneliness, shopping and commuting clocks: only
    // timestamps on the restored timeline survive, so a load never
    // triggers a city-wide rush to socialize, shop or commute.
    restoreClock(s.lastSocial, this.lastSocial)
    restoreClock(s.lastShop, this.lastShop)
    restoreClock(s.lastCommute, this.lastCommute)
    // A convPairs row only describes a real conversation when both
    // agents are actually Conversing at one entrance: snapshot()
    // writes rows from the live conv map, whose members are always
    // Conversing together at an entrance, so a row naming agents in
    // any other state (or at different entrances) is forged or stale
    // — and the old loop trusted it anyway, blocking a pair that
    // never talked from pairing for 30 minutes after the load. An
    // agent also holds at most one conversation, so a row naming an
    // agent an earlier row already paired is dropped the same way.
    // Valid rows name the partners for the pairing repair below, and
    // a row whose expiry is a whole minute inside the conversation's
    // own 10-minute span resumes that conversation: the timer is
    // rebuilt in the pairing repair, and the natural release sets
    // the no-repeat window when it fires. A row with no usable
    // expiry — a save from before the expiry was recorded, or a
    // forged one outside the span — keeps the old behaviour: the
    // guard releases the pair on the next tick, so the load is the
    // moment they split and gets the same 30-minute no-repeat window
    // a natural release sets. Without that window the pair could
    // re-pick Socialize at the same entrance after the 5-minute
    // cooldown and pair again, looking like one endless conversation.
    const savedPair = new Map<string, string>()
    const savedUntil = new Map<string, number>()
    if (Array.isArray(s.convPairs)) {
      for (const row of s.convPairs) {
        if (!Array.isArray(row)) continue
        const [a, b, until] = row
        if (typeof a !== 'string' || typeof b !== 'string' || a === b) continue
        if (savedPair.has(a) || savedPair.has(b)) continue
        const aa = this.agents.find(x => x.id === a), bb = this.agents.find(x => x.id === b)
        if (!aa || !bb || aa.state !== 'Conversing' || bb.state !== 'Conversing') continue
        if (Math.round(aa.pos.x) !== Math.round(bb.pos.x) || Math.round(aa.pos.y) !== Math.round(bb.pos.y) || !locationAt(aa.pos)) continue
        savedPair.set(a, b); savedPair.set(b, a)
        if (Number.isInteger(until) && until > this.simMinutes && until <= this.simMinutes + 10) { savedUntil.set(a, until); savedUntil.set(b, until) }
        else { this.blockRePair(a, b, this.simMinutes + 30); this.blockRePair(b, a, this.simMinutes + 30) }
      }
    }
    // Conversing agents come in pairs: tryPair is the only writer of
    // the state and it always sets both participants together, at the
    // same entrance, each holding the Socializing target the
    // conversation interrupted — so a saved Conversing agent with no
    // partner beside it can only come from a hand-edited save. The
    // repairs above never looked at the state (the phantom-activity
    // repair covers the activity states, and Conversing is not one),
    // so a lone Conversing agent loaded as-is and the release guard
    // then treated a conversation that never happened as finished:
    // with its Socializing window already passed it banked the
    // completion on the first tick ("Socialize at Central Park"
    // recorded, completed +1) — the phantom completion the
    // expired-window repair closed for Socializing agents, reached
    // through the one state that repair must exempt because a real
    // conversation can outlive its window — and a paused one sat
    // displaying "Finished conversation" indefinitely. A genuine
    // conversation is two Conversing agents at one entrance, neither
    // holding a target that points elsewhere (a target the repairs
    // above already dropped as malformed does not disqualify the
    // pair: the two were still standing together talking, and the
    // guard's release handles a targetless partner without banking
    // anything); keep those Conversing — resuming the saved timer
    // when the save carries one, so the release completes a partner
    // whose window passed mid-chat exactly as live operation does,
    // and otherwise giving them the split window even when the save
    // carries no convPairs row for them, as a save from before that
    // field existed does not. Two conversations can
    // share one entrance — every Socializing agent stands on the
    // entrance tile itself, so a second pair forms beside the first
    // (seed 42 holds four Conversing agents at Central Park 760
    // minutes in) — and the old "group of exactly two" test treated
    // all four as lone: both real conversations dissolved at load,
    // the split window blocked only the original partners, and the
    // pairing retry then cross-paired the strangers within minutes,
    // manufacturing interactions, memories and relationship boosts
    // no conversation earned. Pair the compatible agents at each
    // entrance instead — honouring the saved convPairs partners
    // first, then pairing the rest in order for saves from before
    // that field — and only an agent left without a partner is
    // lone. A lone one was never in a conversation: with a live
    // Socializing outing at its entrance it is simply Socializing
    // alone, and without one it is the same phantom as an expired
    // activity, dropped to a fresh goal. A real save is never
    // touched: its Conversing agents are always genuine pairs.
    const conversingGroups = new Map<string, Agent[]>()
    for (const a of this.agents) {
      if (a.state !== 'Conversing') continue
      const k = `${Math.round(a.pos.x)},${Math.round(a.pos.y)}`
      const group = conversingGroups.get(k) ?? []
      group.push(a); conversingGroups.set(k, group)
    }
    // Pair compatible Conversing agents at each entrance (see above):
    // compatible means standing at the entrance with no target, or a
    // Socializing target at that entrance. Saved convPairs partners
    // pair first; the rest pair in list order.
    const partnerOf = new Map<string, string>()
    for (const group of conversingGroups.values()) {
      const at = locationAt(group[0].pos)
      if (!at) continue
      const compatible = group.filter(o => { const ot: any = (o as any)._target; return !ot || (ot.state === 'Socializing' && ot.loc.entrance.x === at.entrance.x && ot.loc.entrance.y === at.entrance.y) })
      const pairUp = (x: Agent, y: Agent) => { partnerOf.set(x.id, y.id); partnerOf.set(y.id, x.id) }
      for (const o of compatible) {
        if (partnerOf.has(o.id)) continue
        const saved = compatible.find(p => p.id === savedPair.get(o.id) && !partnerOf.has(p.id))
        if (saved) pairUp(o, saved)
      }
      const rest = compatible.filter(o => !partnerOf.has(o.id))
      for (let i = 0; i + 1 < rest.length; i += 2) pairUp(rest[i], rest[i + 1])
    }
    for (const a of this.agents) {
      if (a.state !== 'Conversing') continue
      const t: any = (a as any)._target
      const atEntrance = t?.state === 'Socializing' && Math.round(a.pos.x) === t.loc.entrance.x && Math.round(a.pos.y) === t.loc.entrance.y
      const partner = partnerOf.get(a.id)
      if (partner) {
        // Resume the saved conversation when this pairing is the one
        // the save recorded and it carried a usable expiry; any
        // other pairing (an old save, a forged expiry, partners the
        // repair had to re-match) splits at the load as before.
        const until = savedPair.get(a.id) === partner ? savedUntil.get(a.id) : undefined
        if (until !== undefined) this.conv.set(a.id, { other: partner, until })
        else this.blockRePair(a.id, partner, this.simMinutes + 30)
        continue
      }
      if (atEntrance && Number.isInteger(a.activityUntil) && a.activityUntil > this.simMinutes) { a.state = 'Socializing'; continue }
      a.state = 'Idle'; a.activity = 'Deciding what to do next'; a.goal = 'Settle in'; a.intention = 'Find a routine'; a.thought = 'Deciding what to do next.'; a.dest = null; a.activityUntil = 0; a.cooldownUntil = 0; (a as any)._target = undefined
    }
  }
}
export const engine = new SimEngine()
