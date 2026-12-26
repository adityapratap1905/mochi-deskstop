import { randomUUID } from 'node:crypto'
import type { BrowserWindow } from 'electron'
import { CognitiveStore } from './CognitiveStore'
import { DecisionEngine, EmotionEngine, GoalManager, InternalStateEngine, MotivationEngine, PlanningEngine, ReflectionEngine } from './Engines'
import { GeminiProvider, IntelligenceRouter, LocalAIProvider, MockAIProvider } from './Providers'
import { BehaviourScheduler } from './BehaviourScheduler'
import { defaultBrainSettings, type BrainSettings, type CognitiveEvent, type CognitiveGoal, type MemoryRecord } from './types'

export type RuntimeSnapshot = {
  state: Awaited<ReturnType<CognitiveStore['getState']>>; emotion: ReturnType<EmotionEngine['decay']>; drives: ReturnType<MotivationEngine['evaluate']>
  goals: CognitiveGoal[]; memories: MemoryRecord[]; settings: BrainSettings; provider: string; providerReason: string
  providerAvailable: boolean; metrics: ReturnType<IntelligenceRouter['metrics']>; lastCycleAt: number; lastDecision: string; decisionReason: string; counts: Record<string, number>
  mockEnabled: boolean
}

export class CognitiveRuntime {
  private readonly emotion = new EmotionEngine()
  private readonly motivation = new MotivationEngine()
  private readonly goalManager: GoalManager
  private readonly decisionEngine = new DecisionEngine()
  private readonly planner = new PlanningEngine()
  private readonly reflection = new ReflectionEngine()
  private router!: Pick<IntelligenceRouter, 'classify' | 'generate' | 'metrics'>
  private provider = 'none'
  private providerReason = 'No task routed yet.'
  private lastCycleAt = 0
  private lastDecision = 'WAIT'
  private decisionReason = 'Runtime started; waiting for a meaningful event.'
  private lastUserMessageAt = 0
  private conversationActive = false
  private nextAutonomousQuestionAt = 0
  private readonly scheduler = new BehaviourScheduler(async () => this.handleEvent({ id: randomUUID(), type: 'AUTONOMOUS_CYCLE_DUE', at: Date.now(), payload: {} }))
  private abortController: AbortController | null = null
  private settings: BrainSettings = defaultBrainSettings
  private mockEnabled = false
  private window: BrowserWindow | null = null

  constructor(private readonly store: CognitiveStore, private readonly getGeminiKey: () => string | undefined, private readonly onCharacterAction: (action: string) => void) { this.goalManager = new GoalManager(defaultBrainSettings.maxActiveGoals); this.configureRouter() }
  private configureRouter(): void {
    if (this.mockEnabled) { const mock = new MockAIProvider(); this.router = { classify: () => ({ provider: 'LOCAL', reason: 'Mock provider enabled.' }), generate: async (context) => ({ result: await mock.generate(context), route: 'LOCAL', reason: 'Mock provider enabled.', latencyMs: 0 }), metrics: () => ({ geminiRequests: 0, geminiFailures: 0, fallbackCount: 0 }) }; return }
    const local = new LocalAIProvider(this.settings.localEndpoint, this.settings.localModel)
    const gemini = new GeminiProvider(this.getGeminiKey())
    this.router = new IntelligenceRouter(local, gemini, () => this.settings.geminiEnabled)
  }
  async start(window: BrowserWindow): Promise<void> {
    this.window = window
    const stored = await this.store.getSettings()
    if (stored) this.settings = { ...defaultBrainSettings, ...stored, localModel: stored.localModel === 'qwen3:1.7b' || stored.localModel === 'qwen3.5:2b' ? defaultBrainSettings.localModel : stored.localModel }
    if (stored?.minimumAutonomousCooldownMinutes === 45) this.settings.minimumAutonomousCooldownMinutes = defaultBrainSettings.minimumAutonomousCooldownMinutes
    this.nextAutonomousQuestionAt = Date.now() + this.randomQuestionDelay()
    this.configureRouter()
    await this.handleEvent({ id: randomUUID(), type: 'APPLICATION_STARTED', at: Date.now(), payload: {} })
    this.scheduler.start(this.settings.backgroundIntervalSeconds)
  }
  bindWindow(window: BrowserWindow): void { this.window = window }
  async stop(): Promise<void> { this.scheduler.stop(); this.abortController?.abort(); this.abortController = null; this.window = null; await this.store.close() }

  async handleEvent(event: CognitiveEvent): Promise<{ decision: string; reason: string; response?: string }> {
    if (event.type === 'APPLICATION_SHUTDOWN') { await this.stop(); return { decision: 'NO_ACTION', reason: 'Shutdown.' } }
    const stateEngine = new InternalStateEngine(await this.store.getState())
    await this.store.setState(stateEngine.apply(event))
    const state = await this.store.getState()
    if (event.type === 'USER_MESSAGE_RECEIVED' || event.type === 'USER_INTERACTION' || event.type === 'CHARACTER_CLICKED') this.nextAutonomousQuestionAt = event.at + this.randomQuestionDelay()
    if (event.type === 'AUTONOMOUS_CYCLE_DUE') event = { ...event, payload: { ...event.payload, autonomousQuestionDue: event.at >= this.nextAutonomousQuestionAt } }
    if (event.type === 'DND_ENABLED') { this.settings = { ...this.settings, dnd: true }; await this.store.setSettings(this.settings) }
    const now = event.at
    const emotion = this.emotion.decay(now)
    if (event.type === 'USER_MESSAGE_RECEIVED') {
      this.lastUserMessageAt = now; this.conversationActive = true
      const goal = this.goalManager.propose('RESPOND', 'Respond to the current user message', 'A user message arrived and has priority.', await this.store.listGoals(), now)
      if (goal) await this.store.saveGoal(this.goalManager.setStatus(goal, 'ACTIVE', now))
    }
    const goals = this.goalManager.expire(await this.store.listGoals(), now)
    const drives = this.motivation.evaluate(state)
    const decision = this.decisionEngine.decide({ event, state, emotion, drives, goals, settings: this.settings, conversationActive: event.type === 'AUTONOMOUS_CYCLE_DUE' && this.conversationActive && now - this.lastUserMessageAt < 90_000, unsolicitedToday: await this.dailyCount(now), now })
    let response: string | undefined
    if (decision.type === 'RESPOND_TO_USER' || decision.type === 'INITIATE_CONVERSATION') {
      const text = event.type === 'USER_MESSAGE_RECEIVED' ? String(event.payload.text ?? '') : 'Ask one short, friendly question to start a casual Hinglish conversation. Avoid a generic greeting.'
      this.abortController?.abort(); this.abortController = new AbortController()
      try {
        const routed = await this.router.generate({ task: 'conversation', text, memories: await this.store.listMemories(12), state, signal: this.abortController.signal })
        response = routed.result.text; this.provider = routed.result.provider; this.providerReason = routed.reason
        this.emotion.propose(routed.result.emotion, 0.42, `provider response: ${routed.result.intent}`, routed.result.confidence, now)
        if (['HAPPY', 'SAD', 'CONFUSED', 'ANNOYED'].includes(routed.result.emotion) && this.window && !this.window.isDestroyed()) this.window.webContents.send('mochi:emotion-changed', routed.result.emotion)
      } catch (error) { const detail = error instanceof Error ? error.message : 'Provider unavailable.'; response = decision.type === 'RESPOND_TO_USER' ? `Gemini se reply nahi aa paya: ${detail.slice(0, 180)}` : undefined; this.provider = 'offline'; this.providerReason = detail }
      if (decision.type === 'INITIATE_CONVERSATION' && response) await this.store.setState({ ...state, lastAutonomousInteractionAt: now })
      if (decision.type === 'INITIATE_CONVERSATION') this.nextAutonomousQuestionAt = now + this.randomQuestionDelay()
      if (response) this.emit('response', { text: response, decision: decision.type, emotion: this.emotion.value.primary })
    }
    const plan = this.planner.plan(decision, response, this.emotion.value.primary)
    for (const step of plan) if (step.type === 'PLAY_ANIMATION') this.onCharacterAction(String(step.payload.animation))
    if (decision.type === 'REST') { const rested = stateEngine.completeRest(now); await this.store.setState(rested) }
    this.lastCycleAt = now; this.lastDecision = decision.type; this.decisionReason = decision.reason
    await this.store.saveRecord('decisions', randomUUID(), { decision: decision.type, reason: decision.reason, plannedTypes: plan.map((step) => step.type), provider: this.provider, at: now })
    if (event.type === 'USER_MESSAGE_RECEIVED' && response) this.conversationActive = false
    this.emit('snapshot', await this.snapshot())
    return { decision: decision.type, reason: decision.reason, response }
  }

  async sendMessage(text: string): Promise<{ response: string; provider: string }> {
    const clean = text.trim().slice(0, 2000)
    if (!clean) throw new Error('Message is empty.')
    await this.store.saveRecord('experiences', randomUUID(), { type: 'USER_MESSAGE_RECEIVED', text: clean, at: Date.now() })
    const result = await this.handleEvent({ id: randomUUID(), type: 'USER_MESSAGE_RECEIVED', at: Date.now(), payload: { text: clean } })
    const reflected = this.reflection.reflect(await this.store.getState(), Boolean(result.response))
    await this.store.setState(reflected)
    return { response: result.response ?? 'Abhi jawab dene ke liye provider available nahi hai.', provider: this.provider }
  }

  async snapshot(): Promise<RuntimeSnapshot> {
    const state = await this.store.getState(); const goals = this.goalManager.expire(await this.store.listGoals()); const memories = await this.store.listMemories()
    const local = new LocalAIProvider(this.settings.localEndpoint, this.settings.localModel)
    return { state, emotion: this.emotion.decay(), drives: this.motivation.evaluate(state), goals, memories, settings: { ...this.settings }, provider: this.provider, providerReason: this.providerReason, providerAvailable: await local.isAvailable(), metrics: this.router.metrics(), lastCycleAt: this.lastCycleAt, lastDecision: this.lastDecision, decisionReason: this.decisionReason, counts: { goals: goals.length, memories: memories.length, experiences: await this.store.count('experiences'), decisions: await this.store.count('decisions') }, mockEnabled: this.mockEnabled }
  }
  async configure(settings: Partial<BrainSettings>): Promise<void> { this.settings = { ...this.settings, ...settings, backgroundIntervalSeconds: Math.max(30, Math.min(3600, Math.round(settings.backgroundIntervalSeconds ?? this.settings.backgroundIntervalSeconds))), maxUnsolicitedPerDay: Math.max(0, Math.min(3, Math.round(settings.maxUnsolicitedPerDay ?? this.settings.maxUnsolicitedPerDay))) }; await this.store.setSettings(this.settings); this.configureRouter(); this.scheduler.start(this.settings.backgroundIntervalSeconds); this.emit('snapshot', await this.snapshot()) }
  async createMemory(input: { category: 'EPISODIC' | 'SEMANTIC'; content: string; tags?: string[] }): Promise<void> { const content = input.content.trim().slice(0, 1000); if (!content || /password|api[_ -]?key|secret|token\s*[:=]/i.test(content)) throw new Error('Memory is empty or appears to contain a secret.'); const duplicate = (await this.store.listMemories()).some((item) => item.content.toLowerCase() === content.toLowerCase()); if (duplicate) return; await this.store.saveMemory({ id: randomUUID(), category: input.category, content, tags: (input.tags ?? []).slice(0, 8).map((tag) => tag.slice(0, 32)), source: 'user-confirmed', confidence: 1, createdAt: Date.now(), expiresAt: input.category === 'EPISODIC' ? Date.now() + 180 * 86_400_000 : null }) }
  async deleteMemory(id: string): Promise<void> { await this.store.deleteMemory(id) }
  async completeGoal(id: string, status: 'COMPLETED' | 'CANCELLED' | 'FAILED'): Promise<void> { const goal = (await this.store.listGoals()).find((item) => item.id === id); if (!goal) throw new Error('Goal not found.'); await this.store.saveGoal(this.goalManager.setStatus(goal, status)); if (status === 'CANCELLED') return; const engine = new InternalStateEngine(await this.store.getState()); const event: CognitiveEvent = { id: randomUUID(), type: status === 'COMPLETED' ? 'GOAL_COMPLETED' : 'GOAL_FAILED', at: Date.now(), payload: { goalId: id } }; await this.store.setState(engine.apply(event)) }
  async setMockEnabled(enabled: boolean): Promise<void> { this.mockEnabled = enabled; this.configureRouter(); this.emit('snapshot', await this.snapshot()) }
  private dailyCount(now: number): Promise<number> { const date = new Date(now); date.setHours(0, 0, 0, 0); return this.store.countUnsolicitedSince(date.getTime()) }
  private emit(channel: 'snapshot' | 'response', payload: unknown): void { if (this.window && !this.window.isDestroyed()) this.window.webContents.send(`mochi:brain:${channel}`, payload) }
  private randomQuestionDelay(): number { return (10 + Math.random() * 20) * 60_000 }
}
