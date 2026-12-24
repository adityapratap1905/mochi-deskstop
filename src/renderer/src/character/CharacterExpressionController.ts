import type { VRM } from '@pixiv/three-vrm'
import type { CharacterConfig } from './characterConfig'
import type { BehaviourSnapshot, BehaviourState } from './BehaviourStateMachine'

const BLINK_DURATION = 0.16
const expressionFor: Partial<Record<BehaviourState, keyof CharacterConfig['expressions']>> = {
  HAPPY: 'HAPPY', SAD: 'SAD', CONFUSED: 'SURPRISED', ANNOYED: 'ANGRY',
  SLEEPY: 'RELAXED', SLEEPING: 'RELAXED'
}

export class CharacterExpressionController {
  private state: BehaviourState = 'IDLE'
  private readonly weights = new Map<string, number>()
  private blinkTime = 0
  private nextBlinkAt = 3.4

  constructor(private readonly vrm: VRM, private readonly config: CharacterConfig) {
    for (const expression of vrm.expressionManager?.expressions ?? []) this.weights.set(expression.expressionName, 0)
  }

  setState(state: BehaviourState | 'BLINK'): void {
    if (state === 'BLINK') this.blinkTime = BLINK_DURATION
    else this.state = state
  }

  setBehaviour(snapshot: BehaviourSnapshot): void {
    this.state = snapshot.to
  }

  update(delta: number): void {
    const manager = this.vrm.expressionManager
    if (!manager) return
    this.nextBlinkAt -= delta
    if (this.nextBlinkAt <= 0) {
      this.blinkTime = BLINK_DURATION
      this.nextBlinkAt = 3.1 + ((Math.floor(this.nextBlinkAt * -1000) % 17) / 17) * 2.2
    }
    this.blinkTime = Math.max(0, this.blinkTime - delta)
    const key = expressionFor[this.state] ?? (this.state === 'IDLE' ? 'IDLE' : undefined)
    const requested = key ? this.config.expressions[key] : undefined
    const expressionName = requested && manager.getExpression(requested) ? requested : undefined
    const neutralName = this.config.expressions.IDLE
    const blinkName = this.config.expressions.BLINK
    const blend = 1 - Math.exp(-7 * delta)
    for (const [name, current] of this.weights) {
      const target = name === expressionName ? 0.65 : name === neutralName && this.state === 'IDLE' ? 0.35 : 0
      const next = current + (target - current) * blend
      this.weights.set(name, next)
      manager.setValue(name, next)
    }
    if (blinkName && manager.getExpression(blinkName)) {
      const pulse = this.blinkTime > 0 ? Math.sin(Math.PI * this.blinkTime / BLINK_DURATION) : 0
      manager.setValue(blinkName, Math.max(manager.getValue(blinkName) ?? 0, pulse))
    }
  }
}
