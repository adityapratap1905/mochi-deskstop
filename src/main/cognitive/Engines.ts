import { randomUUID } from 'node:crypto'
import type { BrainSettings, CognitiveEmotion, CognitiveEvent, CognitiveGoal, CognitiveState, Emotion, GoalType } from './types'

const clamp = (value: number): number => Math.min(100, Math.max(0, value))
export type DriveName = 'curiosity' | 'social' | 'playfulness' | 'rest' | 'exploration' | 'learning'
export type DriveScores = Record<DriveName, number>

export class InternalStateEngine {
  constructor(private state: CognitiveState) {}
  get value(): CognitiveState { return { ...this.state } }
  apply(event: CognitiveEvent, now = event.at): CognitiveState {
    const elapsedHours = Math.max(0, Math.min(24 * 30 * 3_600_000, now - this.state.updatedAt)) / 3_600_000
    const next = { ...this.state,
      energy: this.state.energy + elapsedHours * 0.8,
      curiosity: this.state.curiosity + elapsedHours * 0.35,
      socialDrive: this.state.socialDrive + elapsedHours * 0.22,
      playfulness: this.state.playfulness + elapsedHours * 0.15,
      frustration: this.state.frustration - elapsedHours * 3,
      updatedAt: now
    }
    if (event.type === 'USER_MESSAGE_RECEIVED' || event.type === 'USER_INTERACTION' || event.type === 'CHARACTER_CLICKED') {
      next.socialDrive += event.type === 'USER_MESSAGE_RECEIVED' ? 10 : 5
      next.energy -= 2
      next.confidence += 1
      next.lastInteractionAt = now
      next.currentActivity = 'INTERACTING'
    } else if (event.type === 'GOAL_COMPLETED') {
      next.confidence += 3; next.energy -= 2; next.frustration -= 2
    } else if (event.type === 'GOAL_FAILED') {
      next.confidence -= 2; next.frustration += 4
    } else if (event.type === 'DND_ENABLED') {
      next.socialDrive -= 3
    }
    this.state = { ...next, mood: clamp(next.mood), energy: clamp(next.energy), curiosity: clamp(next.curiosity), socialDrive: clamp(next.socialDrive), playfulness: clamp(next.playfulness), confidence: clamp(next.confidence), frustration: clamp(next.frustration) }
    return this.value
  }
  completeRest(now = Date.now()): CognitiveState { this.state = { ...this.state, energy: clamp(this.state.energy + 20), frustration: clamp(this.state.frustration - 8), currentActivity: 'RESTING', updatedAt: now }; return this.value }
}

const EMOTION_MOOD: Record<Emotion, number> = { HAPPY: 78, SAD: 32, ANNOYED: 30, CONFUSED: 48, SURPRISED: 65, CURIOUS: 68, RELAXED: 65, SLEEPY: 45, EXCITED: 88, NEUTRAL: 55 }
export class EmotionEngine {
  private current: CognitiveEmotion = { primary: 'NEUTRAL', intensity: 0.2, cause: 'startup baseline', confidence: 1, startedAt: Date.now(), expiresAt: 0 }
  propose(emotion: Emotion, intensity: number, cause: string, confidence = 0.7, now = Date.now()): CognitiveEmotion {
    if (now < this.current.expiresAt && this.current.primary !== 'NEUTRAL' && confidence < this.current.confidence + 0.18) return this.current
    const boundedIntensity = Math.max(0, Math.min(1, intensity))
    this.current = { primary: emotion, intensity: boundedIntensity, cause: cause.slice(0, 180), confidence: Math.max(0, Math.min(1, confidence)), startedAt: now, expiresAt: now + Math.round(8_000 + boundedIntensity * 17_000) }
    return this.current
  }
  decay(now = Date.now()): CognitiveEmotion {
    if (now >= this.current.expiresAt) this.current = { primary: 'NEUTRAL', intensity: 0.18, cause: 'emotion duration elapsed', confidence: 1, startedAt: now, expiresAt: 0 }
    return this.current
  }
  get value(): CognitiveEmotion { return { ...this.current } }
  static infer(state: CognitiveState): Emotion {
    if (state.energy < 25) return 'SLEEPY'
    if (state.frustration > 60) return 'ANNOYED'
    if (state.curiosity > 72 && state.energy > 35) return 'CURIOUS'
    if (state.mood > 75 && state.energy > 50) return state.playfulness > 70 ? 'EXCITED' : 'HAPPY'
    if (state.mood < 35) return 'SAD'
    if (state.energy > 65 && state.frustration < 20) return 'RELAXED'
    return 'NEUTRAL'
  }
  static moodFor(emotion: Emotion): number { return EMOTION_MOOD[emotion] }
}

export class MotivationEngine {
  evaluate(state: CognitiveState): DriveScores {
    return {
      curiosity: clamp(state.curiosity), social: clamp(state.socialDrive), playfulness: clamp(state.playfulness),
      rest: clamp(100 - state.energy), exploration: clamp(state.curiosity * 0.55 + state.energy * 0.2 + state.confidence * 0.25),
      learning: clamp(state.curiosity * 0.72 + state.confidence * 0.18)
    }
  }
  choose(scores: DriveScores): DriveName {
    return (Object.keys(scores) as DriveName[]).sort((a, b) => scores[b] - scores[a])[0] ?? 'rest'
  }
}

const GOAL_FOR_DRIVE: Record<DriveName, { type: GoalType; description: string; reason: string }> = {
  curiosity: { type: 'LEARN', description: 'Explore a topic with the user when a good opening comes up', reason: 'Curiosity drive is elevated' },
  social: { type: 'SOCIAL_INTERACTION', description: 'Start a brief friendly conversation at an appropriate time', reason: 'Social drive is elevated' },
  playfulness: { type: 'PLAY', description: 'Offer a small playful character activity', reason: 'Playfulness drive is elevated' },
  rest: { type: 'REST', description: 'Rest and keep unsolicited interaction quiet', reason: 'Energy is low' },
  exploration: { type: 'EXPLORE', description: 'Explore a permitted local character activity', reason: 'Exploration drive is elevated' },
  learning: { type: 'LEARN', description: 'Ask about or continue an interesting topic', reason: 'Learning drive is elevated' }
}

export class GoalManager {
  constructor(private readonly maxActive = 8) {}
  propose(type: GoalType, description: string, reason: string, goals: CognitiveGoal[], now = Date.now()): CognitiveGoal | null {
    const normalized = description.trim().toLowerCase()
    if (!normalized || goals.some((goal) => ['PROPOSED', 'ACTIVE', 'WAITING_FOR_PERMISSION'].includes(goal.status) && goal.description.trim().toLowerCase() === normalized)) return null
    if (goals.filter((goal) => ['PROPOSED', 'ACTIVE', 'WAITING_FOR_PERMISSION'].includes(goal.status)).length >= this.maxActive) return null
    const priority = type === 'RESPOND' ? 100 : type === 'REST' ? 75 : type === 'SOCIAL_INTERACTION' ? 60 : 40
    return { id: randomUUID(), type, description: description.slice(0, 240), reason: reason.slice(0, 400), priority, status: 'PROPOSED', createdAt: now, updatedAt: now, expiryAt: now + (type === 'RESPOND' ? 10 * 60_000 : 6 * 60 * 60_000), completionCriteria: type === 'RESPOND' ? 'A response is delivered to the current user message' : 'The selected activity ends or is cancelled', permissionRequirements: [] }
  }
  setStatus(goal: CognitiveGoal, status: CognitiveGoal['status'], now = Date.now()): CognitiveGoal { return { ...goal, status, updatedAt: now } }
  expire(goals: CognitiveGoal[], now = Date.now()): CognitiveGoal[] { return goals.map((goal) => goal.expiryAt < now && ['PROPOSED', 'ACTIVE', 'WAITING_FOR_PERMISSION'].includes(goal.status) ? this.setStatus(goal, 'EXPIRED', now) : goal) }
  proposeFromDrive(scores: DriveScores, goals: CognitiveGoal[], settings: BrainSettings, now = Date.now()): CognitiveGoal | null {
    if (settings.autonomyLevel === 'LOW') return null
    const drive = new MotivationEngine().choose(scores)
    const template = GOAL_FOR_DRIVE[drive]
    return this.propose(template.type, template.description, `${template.reason} (${Math.round(scores[drive])}/100)`, goals, now)
  }
}

export type CognitiveDecision = { type: 'RESPOND_TO_USER' | 'INITIATE_CONVERSATION' | 'REST' | 'WAVE' | 'EXPLORE' | 'WAIT' | 'NO_ACTION'; reason: string; goal: CognitiveGoal | null }
export class DecisionEngine {
  decide(input: { event?: CognitiveEvent; state: CognitiveState; emotion: CognitiveEmotion; drives: DriveScores; goals: CognitiveGoal[]; settings: BrainSettings; conversationActive: boolean; unsolicitedToday: number; now?: number }): CognitiveDecision {
    const now = input.now ?? Date.now()
    const active = input.goals.filter((goal) => goal.status === 'PROPOSED' || goal.status === 'ACTIVE').sort((a, b) => b.priority - a.priority)[0] ?? null
    if (input.event?.type === 'USER_MESSAGE_RECEIVED') return { type: 'RESPOND_TO_USER', reason: 'A current user message has priority over autonomous goals.', goal: active }
    const quiet = input.settings.quietHoursStart === input.settings.quietHoursEnd ? false : input.settings.quietHoursStart > input.settings.quietHoursEnd ? new Date(now).getHours() >= input.settings.quietHoursStart || new Date(now).getHours() < input.settings.quietHoursEnd : new Date(now).getHours() >= input.settings.quietHoursStart && new Date(now).getHours() < input.settings.quietHoursEnd
    if (input.settings.dnd || quiet) return { type: 'NO_ACTION', reason: input.settings.dnd ? 'Do Not Disturb blocks unsolicited actions.' : 'Quiet hours block unsolicited actions.', goal: active }
    if (input.settings.autonomyLevel === 'LOW') return { type: 'WAIT', reason: 'Autonomous behaviour is disabled in settings.', goal: active }
    if (input.conversationActive) return { type: 'WAIT', reason: 'A conversation is already active.', goal: active }
    const latestInteraction = Math.max(input.state.lastInteractionAt, input.state.lastAutonomousInteractionAt)
    if (now - latestInteraction < input.settings.minimumAutonomousCooldownMinutes * 60_000) return { type: 'WAIT', reason: 'A recent interaction or check-in means Mochi should wait.', goal: active }
    if (input.unsolicitedToday >= input.settings.maxUnsolicitedPerDay) return { type: 'WAIT', reason: 'Daily unsolicited conversation limit reached.', goal: active }
    if (input.state.energy < 22) return { type: 'REST', reason: 'Energy is low, so resting is the best next activity.', goal: active }
    if (input.event?.type !== 'AUTONOMOUS_CYCLE_DUE') return { type: 'NO_ACTION', reason: 'No user message or meaningful event needs a decision.', goal: active }
    if (input.event.payload.autonomousQuestionDue === true) return { type: 'INITIATE_CONVERSATION', reason: 'A randomized idle check-in is due and timing limits allow it.', goal: active }
    const drive = new MotivationEngine().choose(input.drives)
    if (drive === 'rest') return { type: 'REST', reason: 'Rest drive currently outweighs other motivations.', goal: active }
    if (drive === 'social' && input.drives.social >= 68) return { type: 'INITIATE_CONVERSATION', reason: 'Social drive is elevated and timing limits allow a brief check-in.', goal: active }
    if (drive === 'playfulness' && input.drives.playfulness >= 72) return { type: 'WAVE', reason: 'Playfulness is elevated; a low-impact character action fits.', goal: active }
    if (drive === 'exploration' && input.drives.exploration >= 76) return { type: 'EXPLORE', reason: 'Exploration drive is elevated; use a local character activity.', goal: active }
    return { type: 'WAIT', reason: 'No drive is strong enough to justify interrupting the user.', goal: active }
  }
}

export type PlannedStep = { type: 'SPEAK' | 'CHANGE_EMOTION' | 'PLAY_ANIMATION' | 'SET_ACTIVITY' | 'WAIT'; payload: Record<string, unknown> }
export class PlanningEngine {
  plan(decision: CognitiveDecision, responseText?: string, emotion: Emotion = 'NEUTRAL'): PlannedStep[] {
    if (decision.type === 'RESPOND_TO_USER' && responseText) return [{ type: 'CHANGE_EMOTION', payload: { emotion } }, { type: 'SPEAK', payload: { text: responseText } }]
    if (decision.type === 'INITIATE_CONVERSATION') return [{ type: 'CHANGE_EMOTION', payload: { emotion: 'CURIOUS' } }, { type: 'SPEAK', payload: { text: responseText ?? 'Baat karne ka mann hua—tumhara din kaisa ja raha hai?' } }]
    if (decision.type === 'WAVE') return [{ type: 'PLAY_ANIMATION', payload: { animation: 'WAVING' } }]
    if (decision.type === 'REST' || decision.type === 'WAIT' || decision.type === 'NO_ACTION') return [{ type: 'WAIT', payload: {} }]
    if (decision.type === 'EXPLORE') return [{ type: 'PLAY_ANIMATION', payload: { animation: 'WALKING' } }]
    return []
  }
}

export class ReflectionEngine {
  reflect(state: CognitiveState, successful: boolean, now = Date.now()): CognitiveState {
    return { ...state, confidence: clamp(state.confidence + (successful ? 1 : -2)), frustration: clamp(state.frustration + (successful ? -2 : 3)), energy: clamp(state.energy - (successful ? 1 : 2)), updatedAt: now }
  }
}

export type ExperienceReview = { id: string; createdAt: number; category: 'SUCCESS' | 'FAILURE' | 'PREFERENCE'; summary: string; userConfirmed: boolean }
export class ExperienceLearningEngine {
  createReview(summary: string, category: ExperienceReview['category'], userConfirmed: boolean, now = Date.now()): ExperienceReview {
    if (!userConfirmed) throw new Error('Learning records require explicit user confirmation.')
    const clean = summary.trim().slice(0, 500)
    if (!clean) throw new Error('Learning record cannot be empty.')
    return { id: randomUUID(), createdAt: now, category, summary: clean, userConfirmed: true }
  }
}
