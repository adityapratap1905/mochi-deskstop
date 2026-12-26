import type { BehaviourState } from './BehaviourStateMachine'
import type { AnimationName } from './AnimationTypes'

export const behaviourAnimationMap: Readonly<Partial<Record<BehaviourState, AnimationName>>> = Object.freeze({
  IDLE: 'idle', WALKING: 'walk', WAVING: 'wave', GREETING: 'wave',
  SITTING: 'sitting', HAPPY: 'dance', JUMPING: 'jump', EXCITED: 'excited'
})

export function animationForBehaviour(state: BehaviourState): AnimationName {
  return behaviourAnimationMap[state] ?? 'idle'
}

export function isOneShotAnimation(name: AnimationName): boolean {
  return name === 'wave' || name === 'jump' || name === 'excited'
}

