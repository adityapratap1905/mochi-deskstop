import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import initSqlJs, { type Database } from 'sql.js'
import { cognitiveStateSchema, type CognitiveGoal, type CognitiveState, type MemoryRecord, type BrainSettings } from './types'

const require = createRequire(__filename)
const initialState: CognitiveState = { mood: 60, energy: 75, curiosity: 55, socialDrive: 45, playfulness: 55, confidence: 60, frustration: 0, currentActivity: 'IDLE', lastInteractionAt: Date.now(), lastAutonomousInteractionAt: 0, updatedAt: Date.now() }

export class CognitiveStore {
  private db!: Database
  private ready: Promise<void>
  private closed = false

  constructor(private readonly filePath: string) { this.ready = this.open() }

  private async open(): Promise<void> {
    const SQL = await initSqlJs({ locateFile: (file) => join(dirname(require.resolve('sql.js')), file) })
    mkdirSync(dirname(this.filePath), { recursive: true })
    let bytes: Uint8Array | undefined
    try { bytes = new Uint8Array(readFileSync(this.filePath)) } catch { /* First launch. */ }
    this.db = bytes ? new SQL.Database(bytes) : new SQL.Database()
    this.db.run(`CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS goals (id TEXT PRIMARY KEY, value TEXT NOT NULL, status TEXT NOT NULL, updated_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS memories (id TEXT PRIMARY KEY, category TEXT NOT NULL, content TEXT NOT NULL, tags TEXT NOT NULL, source TEXT NOT NULL, confidence REAL NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER);
      CREATE TABLE IF NOT EXISTS experiences (id TEXT PRIMARY KEY, value TEXT NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS decisions (id TEXT PRIMARY KEY, value TEXT NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS permissions (id TEXT PRIMARY KEY, value TEXT NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS migrations (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL);
      INSERT OR IGNORE INTO migrations(version, applied_at) VALUES (1, ${Date.now()});`)
    this.flush()
  }

  private async use<T>(operation: () => T): Promise<T> { await this.ready; if (this.closed) throw new Error('Cognitive store is closed'); return operation() }
  private flush(): void { writeFileSync(this.filePath, Buffer.from(this.db.export())) }
  private getValue<T>(key: string, fallback: T): T {
    const result = this.db.exec('SELECT value FROM kv WHERE key = ?', [key])
    if (!result[0]?.values[0]) return fallback
    try { return JSON.parse(String(result[0].values[0][0])) as T } catch { return fallback }
  }
  private setValue(key: string, value: unknown): void { this.db.run('INSERT INTO kv(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [key, JSON.stringify(value)]) }

  async getState(): Promise<CognitiveState> { return this.use(() => { const parsed = cognitiveStateSchema.safeParse(this.getValue('state', initialState)); return parsed.success ? parsed.data : initialState }) }
  async setState(state: CognitiveState): Promise<void> { await this.use(() => { const parsed = cognitiveStateSchema.parse(state); this.setValue('state', parsed); this.flush() }) }
  async getSettings(): Promise<BrainSettings> { return this.use(() => this.getValue('settings', undefined as unknown as BrainSettings)) }
  async setSettings(settings: BrainSettings): Promise<void> { await this.use(() => { this.setValue('settings', settings); this.flush() }) }

  async saveGoal(goal: CognitiveGoal): Promise<void> { await this.use(() => { this.db.run('INSERT INTO goals(id,value,status,updated_at) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value,status=excluded.status,updated_at=excluded.updated_at', [goal.id, JSON.stringify(goal), goal.status, goal.updatedAt]); this.flush() }) }
  async listGoals(limit = 100): Promise<CognitiveGoal[]> { return this.use(() => this.rows<CognitiveGoal>('SELECT value FROM goals ORDER BY updated_at DESC LIMIT ?', [limit])) }
  async deleteGoal(id: string): Promise<void> { await this.use(() => { this.db.run('DELETE FROM goals WHERE id=?', [id]); this.flush() }) }

  async saveMemory(memory: MemoryRecord): Promise<void> { await this.use(() => { this.db.run('INSERT OR IGNORE INTO memories(id,category,content,tags,source,confidence,created_at,expires_at) VALUES (?,?,?,?,?,?,?,?)', [memory.id,memory.category,memory.content,JSON.stringify(memory.tags),memory.source,memory.confidence,memory.createdAt,memory.expiresAt]); this.flush() }) }
  async listMemories(limit = 200): Promise<MemoryRecord[]> { return this.use(() => this.rows<MemoryRecord>('SELECT id,category,content,tags,source,confidence,created_at,expires_at FROM memories WHERE expires_at IS NULL OR expires_at>? ORDER BY created_at DESC LIMIT ?', [Date.now(), limit], (row) => ({ id: String(row.id), category: row.category as MemoryRecord['category'], content: String(row.content), tags: JSON.parse(String(row.tags)) as string[], source: String(row.source), confidence: Number(row.confidence), createdAt: Number(row.created_at), expiresAt: row.expires_at === null ? null : Number(row.expires_at) }))) }
  async deleteMemory(id: string): Promise<void> { await this.use(() => { this.db.run('DELETE FROM memories WHERE id=?', [id]); this.flush() }) }
  async saveRecord(table: 'experiences' | 'decisions' | 'permissions', id: string, value: unknown, createdAt = Date.now()): Promise<void> { await this.use(() => { this.db.run(`INSERT INTO ${table}(id,value,created_at) VALUES(?,?,?)`, [id,JSON.stringify(value),createdAt]); this.flush() }) }
  async updateRecord(table: 'experiences' | 'decisions' | 'permissions', id: string, value: unknown, updatedAt = Date.now()): Promise<void> { await this.use(() => { this.db.run(`UPDATE ${table} SET value=?,created_at=? WHERE id=?`, [JSON.stringify(value), updatedAt, id]); this.flush() }) }
  async listRecords<T>(table: 'experiences' | 'decisions' | 'permissions', limit = 200): Promise<T[]> { return this.use(() => this.rows<T>(`SELECT value FROM ${table} ORDER BY created_at DESC LIMIT ?`, [limit])) }
  async count(table: 'memories' | 'goals' | 'experiences' | 'decisions' | 'permissions'): Promise<number> { return this.use(() => { const result = this.db.exec(`SELECT COUNT(*) FROM ${table}`); return Number(result[0]?.values[0]?.[0] ?? 0) }) }
  async countUnsolicitedSince(start: number): Promise<number> { return this.use(() => { const result = this.db.exec("SELECT COUNT(*) FROM decisions WHERE created_at >= ? AND json_extract(value, '$.decision') = 'INITIATE_CONVERSATION'", [start]); return Number(result[0]?.values[0]?.[0] ?? 0) }) }

  private rows<T>(sql: string, args: (string | number | null)[], map?: (row: Record<string, unknown>) => T): T[] {
    const statement = this.db.prepare(sql)
    try { statement.bind(args); const result: T[] = []; while (statement.step()) { const row = statement.getAsObject() as Record<string, unknown>; result.push(map ? map(row) : JSON.parse(String(row.value)) as T) }; return result } finally { statement.free() }
  }
  async resetState(): Promise<void> { await this.setState({ ...initialState, updatedAt: Date.now(), lastInteractionAt: Date.now() }) }
  async close(): Promise<void> { await this.ready; if (this.closed) return; this.flush(); this.db.close(); this.closed = true }
}
