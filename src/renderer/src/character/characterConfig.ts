import type { BehaviourState } from './BehaviourStateMachine'
import mochiModelUrl from '../../../../assets/characters/mochi/mochi_s1.vrm?url'

export type CharacterConfig = {
  id: string
  modelUrl: string
  referenceHeight: number
  scale: number
  camera: {
    maxZoom: number
    safePadding: number
    distance: number
  }
  expressions: Partial<Record<BehaviourState | 'BLINK' | 'ANGRY' | 'SURPRISED' | 'RELAXED', string>>
  restPose: { leftUpperArmZ: number; rightUpperArmZ: number }
}

// Keep model path, framing, and expression aliases together so another VRM can
// be substituted without changing the scene or animation code.
export const mochiCharacter: CharacterConfig = {
  id: 'mochi',
  modelUrl: mochiModelUrl,
  referenceHeight: 1.65,
  scale: 1.55,
  camera: { maxZoom: 155, safePadding: 28, distance: 4.5 },
  restPose: { leftUpperArmZ: -0.95, rightUpperArmZ: 0.95 },
  expressions: {
    IDLE: 'neutral',
    HAPPY: 'happy', SAD: 'sad', ANGRY: 'angry', SURPRISED: 'surprised',
    RELAXED: 'relaxed', BLINK: 'blink'
  }
}
