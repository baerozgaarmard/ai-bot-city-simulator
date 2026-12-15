import Dexie, { type Table } from 'dexie'
import { z } from 'zod'
export const WorldSchema = z.object({ agents: z.array(z.any()), memories: z.array(z.any()), events: z.array(z.any()), tick: z.number(), simMinutes: z.number(), seed: z.number(), completed: z.number(), interactions: z.number(),
  // Pairs mid-conversation when saved, with the minute the
  // conversation ends, and the per-pair no-repeat windows. The
  // expiry is needed so a load resumes the conversation instead of
  // ending it on the first tick; the windows stop a just-finished
  // pair re-forming. Optional so saves from before these fields
  // still load, and the two-element tuple keeps saves from before
  // the expiry was recorded loading too (their pairs split at load,
  // as they always did).
  convPairs: z.array(z.union([z.tuple([z.string(), z.string()]), z.tuple([z.string(), z.string(), z.number()])])).optional(),
  lastTalk: z.array(z.tuple([z.string(), z.array(z.tuple([z.string(), z.number()]))])).optional(),
  // When each agent last finished a Socializing activity (simMinutes).
  // Optional so saves from before this field still load.
  lastSocial: z.array(z.tuple([z.string(), z.number()])).optional(),
  // When each agent last finished a Shopping activity (simMinutes).
  // Optional so saves from before this field still load.
  lastShop: z.array(z.tuple([z.string(), z.number()])).optional(),
  // When each agent last finished a Commuting activity (simMinutes).
  // Optional so saves from before this field still load.
  lastCommute: z.array(z.tuple([z.string(), z.number()])).optional(),
  // The RNG's sequence position when saved, so a load continues the
  // saved world's random choices instead of the receiving engine's.
  // Optional so saves from before this field still load.
  rngState: z.number().optional(),
  // Ids of events the user had cleared from the log when saved. The
  // events themselves stay in the snapshot while a live memory links
  // to them, so without this the load showed them all again and
  // undid the clear. Optional so saves from before this field still
  // load (with nothing cleared, as they always did). Declared here
  // because zod strips unknown keys: undeclared, saveWorld would
  // drop the ids before they reached IndexedDB.
  clearedEventIds: z.array(z.string()).optional() })
export type WorldSnapshot = z.infer<typeof WorldSchema>
class CityDB extends Dexie { worlds!: Table<{ id: string; savedAt: number; data: unknown }, string>; constructor() { super('ai-bot-city'); this.version(1).stores({ worlds: 'id,savedAt' }) } }
export const db = new CityDB()
export async function saveWorld(data: unknown) { const parsed = WorldSchema.parse(data); await db.worlds.put({ id: 'latest', savedAt: Date.now(), data: parsed }); return true }
// No localStorage tick bookmark: nothing ever read 'ai-bot-city-tick',
// and setItem throws when storage is blocked — after the IndexedDB write
// already succeeded — so Save silently failed with no confirmation.
export async function loadWorld() { const row = await db.worlds.get('latest'); if (!row) return null; return WorldSchema.parse(row.data) }
