import type { CharacterState } from './CharacterAnimationController'
import mochiModelUrl from '../../../../assets/characters/mochi/mochi_s1.vrm?url'

export type CharacterConfig = {
  id: string
  modelUrl: string
  targetHeight: number
  expressions: Partial<Record<CharacterState, string>>
  restPose: { leftUpperArmZ: number; rightUpperArmZ: number }
}

// Keep model path, framing, and expression aliases together so another VRM can
// be substituted without changing the scene or animation code.
export const mochiCharacter: CharacterConfig = {
  id: 'mochi',
  modelUrl: mochiModelUrl,
  targetHeight: 1.65,
  restPose: { leftUpperArmZ: -0.95, rightUpperArmZ: 0.95 },
  expressions: {
    IDLE: 'neutral',
    BLINK: 'blink',
    HAPPY: 'happy',
    SAD: 'sad',
    CONFUSED: 'surprised',
    SLEEPY: 'relaxed'
  }
}
