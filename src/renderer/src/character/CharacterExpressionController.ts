import type { VRM } from '@pixiv/three-vrm'
import type { CharacterConfig } from './characterConfig'
import type { CharacterState } from './CharacterAnimationController'

const EXPRESSION_BLEND_SPEED = 7
const BLINK_DURATION = 0.16

export class CharacterExpressionController {
  private state: CharacterState = 'IDLE'
  private readonly weights = new Map<string, number>()
  private blinkTime = 0
  private nextBlinkAt = 3.4

  constructor(
    private readonly vrm: VRM,
    private readonly config: CharacterConfig
  ) {
    for (const expression of vrm.expressionManager?.expressions ?? []) {
      this.weights.set(expression.expressionName, 0)
    }
  }

  setState(state: CharacterState): void {
    if (state === 'BLINK') {
      this.blinkTime = BLINK_DURATION
      return
    }
    this.state = state
  }

  update(delta: number): void {
    const manager = this.vrm.expressionManager
    if (!manager) return

    this.nextBlinkAt -= delta
    if (this.nextBlinkAt <= 0) {
      this.blinkTime = BLINK_DURATION
      this.nextBlinkAt = 2.7 + Math.random() * 2.4
    }
    this.blinkTime = Math.max(0, this.blinkTime - delta)

    const targetState = this.state === 'BLINK' ? 'IDLE' : this.state
    const expressionName = this.config.expressions[targetState]
    const blinkName = this.config.expressions.BLINK
    const blend = 1 - Math.exp(-EXPRESSION_BLEND_SPEED * delta)

    for (const [name, current] of this.weights) {
      if (!manager.getExpression(name)) continue
      const target = name === expressionName ? (targetState === 'IDLE' ? 0.35 : 0.65) : 0
      const next = current + (target - current) * blend
      this.weights.set(name, next)
      manager.setValue(name, next)
    }

    if (blinkName && manager.getExpression(blinkName)) {
      const blinkProgress = this.blinkTime / BLINK_DURATION
      const pulse = blinkProgress > 0 ? Math.sin(Math.PI * blinkProgress) : 0
      manager.setValue(blinkName, Math.max(manager.getValue(blinkName) ?? 0, pulse))
    }
  }
}
