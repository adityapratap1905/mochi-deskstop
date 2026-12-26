import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CognitiveStore } from './CognitiveStore'
import { DecisionEngine, EmotionEngine, ExperienceLearningEngine, InternalStateEngine, MotivationEngine } from './Engines'
import { PermissionManager } from './PermissionManager'
import { GeminiProvider, IntelligenceRouter } from './Providers'
import { defaultBrainSettings } from './types'

const dirs: string[] = []
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })

describe('cognitive core', () => {
  it('updates state deterministically and clamps drives', () => {
    const at = 1_800_000_000_000
    const initial = { mood: 60, energy: 50, curiosity: 55, socialDrive: 45, playfulness: 55, confidence: 60, frustration: 0, currentActivity: 'IDLE', lastInteractionAt: at - 1, lastAutonomousInteractionAt: 0, updatedAt: at - 3_600_000 }
    const state = new InternalStateEngine(initial).apply({ id: 'x', type: 'USER_INTERACTION', at, payload: {} })
    expect(state.energy).toBeCloseTo(48.8)
    expect(state.lastInteractionAt).toBe(at)
    expect(new MotivationEngine().evaluate(state).rest).toBeCloseTo(51.2)
  })
  it('lets user messages through while autonomy low blocks autonomous initiation', () => {
    const now = Date.now()
    const state = { mood: 60, energy: 70, curiosity: 90, socialDrive: 95, playfulness: 50, confidence: 70, frustration: 0, currentActivity: 'IDLE', lastInteractionAt: 0, lastAutonomousInteractionAt: 0, updatedAt: now }
    const engine = new DecisionEngine()
    const emotion = new EmotionEngine().value
    const drives = new MotivationEngine().evaluate(state)
    const blocked = engine.decide({ event: { id: 'c', type: 'AUTONOMOUS_CYCLE_DUE', at: now, payload: {} }, state, emotion, drives, goals: [], settings: { ...defaultBrainSettings, autonomyLevel: 'LOW', minimumAutonomousCooldownMinutes: 0, quietHoursStart: 8, quietHoursEnd: 8 }, conversationActive: false, unsolicitedToday: 0, now })
    expect(blocked.type).toBe('WAIT')
    const response = engine.decide({ event: { id: 'm', type: 'USER_MESSAGE_RECEIVED', at: now, payload: {} }, state, emotion, drives, goals: [], settings: { ...defaultBrainSettings, dnd: true }, conversationActive: false, unsolicitedToday: 0, now })
    expect(response.type).toBe('RESPOND_TO_USER')
  })
  it('requires explicit confirmation for durable learning records', () => {
    const engine = new ExperienceLearningEngine()
    expect(() => engine.createReview('prefers short replies', 'PREFERENCE', false)).toThrow(/confirmation/)
    expect(engine.createReview('prefers short replies', 'PREFERENCE', true).userConfirmed).toBe(true)
  })
  it('persists state and memory and keeps permission requests fail closed', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mochi-cognitive-')); dirs.push(dir)
    const store = new CognitiveStore(join(dir, 'brain.sqlite'))
    const permissions = new PermissionManager(store)
    const request = { kind: 'OPEN_URL' as const, target: 'https://example.com', args: { url: 'https://example.com' } }
    const pending = await permissions.request(request)
    expect(await permissions.isApproved(pending.id, request)).toBe(false)
    const approved = await permissions.resolve(pending.id, true)
    expect(await permissions.isApproved(approved.id, request)).toBe(true)
    expect(await permissions.isApproved(approved.id, { ...request, target: 'https://different.example' })).toBe(false)
    await store.saveMemory({ id: 'mem-1', category: 'SEMANTIC', content: 'likes tea', tags: [], source: 'user-confirmed', confidence: 1, createdAt: Date.now(), expiresAt: null })
    expect((await store.listMemories())[0]?.content).toBe('likes tea')
    await store.close()
  })
  it('routes every active inference task to Gemini and never falls back to Ollama', async () => {
    const router = new IntelligenceRouter(new GeminiProvider(undefined))
    expect(router.classify('hey Mochi', 'conversation').provider).toBe('GEMINI')
    expect(router.classify('autonomous planning', 'cognitive').provider).toBe('GEMINI')
    expect(router.metrics().fallbackCount).toBe(0)
    await expect(router.generate({ task: 'cognitive', text: 'plan', memories: [], state: { mood: 50, energy: 50, curiosity: 50, socialDrive: 50, playfulness: 50, confidence: 50, frustration: 0, currentActivity: 'IDLE', lastInteractionAt: 0, lastAutonomousInteractionAt: 0, updatedAt: 0 } })).rejects.toThrow(/Gemini API key is not configured/)
  })
})
