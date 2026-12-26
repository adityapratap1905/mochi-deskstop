import { z } from 'zod'

export const emotions = ['HAPPY', 'SAD', 'ANNOYED', 'CONFUSED', 'SURPRISED', 'CURIOUS', 'RELAXED', 'SLEEPY', 'EXCITED', 'NEUTRAL'] as const
export type Emotion = typeof emotions[number]
export const emotionSchema = z.enum(emotions)

export const cognitiveStateSchema = z.object({
  mood: z.number().min(0).max(100), energy: z.number().min(0).max(100), curiosity: z.number().min(0).max(100),
  socialDrive: z.number().min(0).max(100), playfulness: z.number().min(0).max(100), confidence: z.number().min(0).max(100),
  frustration: z.number().min(0).max(100), currentActivity: z.string().max(80), lastInteractionAt: z.number().nonnegative(),
  lastAutonomousInteractionAt: z.number().nonnegative(), updatedAt: z.number().nonnegative()
})
export type CognitiveState = z.infer<typeof cognitiveStateSchema>

export type CognitiveEmotion = { primary: Emotion; intensity: number; cause: string; confidence: number; startedAt: number; expiresAt: number }
export const goalTypes = ['RESPOND', 'SOCIAL_INTERACTION', 'PLAY', 'EXPLORE', 'REST', 'LEARN', 'WAIT'] as const
export const goalStatuses = ['PROPOSED', 'ACTIVE', 'WAITING_FOR_PERMISSION', 'COMPLETED', 'FAILED', 'CANCELLED', 'EXPIRED'] as const
export type GoalType = typeof goalTypes[number]
export type GoalStatus = typeof goalStatuses[number]
export type CognitiveGoal = {
  id: string; type: GoalType; description: string; reason: string; priority: number; status: GoalStatus
  createdAt: number; updatedAt: number; expiryAt: number; completionCriteria: string; permissionRequirements: string[]
}
export type MemoryCategory = 'EPISODIC' | 'SEMANTIC'
export type MemoryRecord = { id: string; category: MemoryCategory; content: string; tags: string[]; source: string; confidence: number; createdAt: number; expiresAt: number | null }

export const eventTypes = [
  'USER_MESSAGE_RECEIVED', 'USER_MESSAGE_SENT', 'USER_INTERACTION', 'CHARACTER_CLICKED', 'CHARACTER_DRAGGED',
  'CHARACTER_IDLE', 'CONVERSATION_STARTED', 'CONVERSATION_ENDED', 'AUTONOMOUS_CYCLE_DUE', 'GOAL_COMPLETED',
  'GOAL_FAILED', 'PERMISSION_GRANTED', 'PERMISSION_DENIED', 'DND_ENABLED', 'APPLICATION_STARTED', 'APPLICATION_SHUTDOWN'
] as const
export type CognitiveEventType = typeof eventTypes[number]
export type CognitiveEvent = { id: string; type: CognitiveEventType; at: number; payload: Record<string, unknown> }

export const decisions = ['RESPOND_TO_USER', 'CONTINUE_CONVERSATION', 'INITIATE_CONVERSATION', 'PLAY', 'REST', 'IDLE', 'WAVE', 'EXPLORE', 'WAIT', 'ASK_PERMISSION', 'NO_ACTION'] as const
export type DecisionType = typeof decisions[number]
export const decisionSchema = z.object({
  decision: z.enum(decisions), reason: z.string().min(1).max(400), emotion: z.object({ type: emotionSchema, intensity: z.number().min(0).max(1) }),
  responseText: z.string().max(1200).nullable(), goal: z.object({ type: z.enum(goalTypes), description: z.string().max(240) }).nullable(),
  proposedActions: z.array(z.object({ type: z.enum(['SPEAK', 'CHANGE_EMOTION', 'PLAY_ANIMATION', 'SET_ACTIVITY', 'WAIT', 'CREATE_GOAL', 'COMPLETE_GOAL', 'REQUEST_PERMISSION']), payload: z.record(z.string(), z.unknown()) })).max(4),
  confidence: z.number().min(0).max(1)
})
export type DecisionProposal = z.infer<typeof decisionSchema>

export type AIContext = { task: 'conversation' | 'cognitive' | 'complex'; text: string; memories: MemoryRecord[]; state: CognitiveState; signal?: AbortSignal }
export type ProviderResponse = { text: string; intent: string; emotion: Emotion; confidence: number; provider: 'local' | 'gemini' | 'mock' }
export interface AIProvider {
  readonly name: 'local' | 'gemini' | 'mock'
  isAvailable(signal?: AbortSignal): Promise<boolean>
  generate(context: AIContext): Promise<ProviderResponse>
}
export type BrainSettings = { autonomyLevel: 'HIGH' | 'MEDIUM' | 'LOW'; backgroundIntervalSeconds: number; minimumAutonomousCooldownMinutes: number; maxUnsolicitedPerDay: number; dnd: boolean; quietHoursStart: number; quietHoursEnd: number; maxActiveGoals: number; localModel: string; localEndpoint: string; geminiEnabled: boolean }
export const defaultBrainSettings: BrainSettings = { autonomyLevel: 'HIGH', backgroundIntervalSeconds: 60, minimumAutonomousCooldownMinutes: 10, maxUnsolicitedPerDay: 3, dnd: false, quietHoursStart: 22, quietHoursEnd: 8, maxActiveGoals: 8, localModel: 'qwen3.5:0.8b', localEndpoint: 'http://127.0.0.1:11434', geminiEnabled: true }
