import type { BehaviourSettings, CharacterAction } from '../../../shared/behaviourSettings'
import { BehaviourStateMachine, type BehaviourSnapshot, type BehaviourState } from './BehaviourStateMachine'
import { BehaviourScheduler } from './BehaviourScheduler'

export class CharacterInteractionController {
  readonly stateMachine = new BehaviourStateMachine()
  readonly scheduler = new BehaviourScheduler()
  private settings: BehaviourSettings

  constructor(settings: BehaviourSettings, private readonly onBrainEvent?: (event: 'USER_INTERACTION' | 'CHARACTER_CLICKED' | 'CHARACTER_DRAGGED') => void) {
    this.settings = settings
    this.scheduler.reset(settings.idleActivityFrequencySeconds)
  }

  setSettings(settings: BehaviourSettings): void {
    const activityFrequencyChanged = settings.idleActivityFrequencySeconds !== this.settings.idleActivityFrequencySeconds
    const autonomyChanged = settings.autonomousEnabled !== this.settings.autonomousEnabled
    const dndChanged = settings.doNotDisturb !== this.settings.doNotDisturb
    this.settings = settings
    if (activityFrequencyChanged || autonomyChanged || dndChanged) {
      this.scheduler.reset(settings.idleActivityFrequencySeconds)
      if ((!settings.autonomousEnabled || settings.doNotDisturb) && this.stateMachine.state !== 'IDLE') {
        this.stateMachine.request('IDLE', 0.55, true)
      }
    }
  }

  onUserInteraction(): void {
    this.onBrainEvent?.('USER_INTERACTION')
    this.scheduler.reset(this.settings.idleActivityFrequencySeconds)
    if (this.stateMachine.state !== 'IDLE') this.stateMachine.request('IDLE', 0.4, true)
  }

  onCharacterClicked(): void {
    this.onBrainEvent?.('CHARACTER_CLICKED')
    this.onUserInteraction()
    this.stateMachine.request('HAPPY', 0.4, true)
  }

  onCharacterDragged(): void { this.onBrainEvent?.('CHARACTER_DRAGGED') }

  onIdleTimeout(): void {
    if (this.settings.autonomousEnabled && !this.settings.doNotDisturb) {
      this.stateMachine.request('SLEEPY')
    }
  }

  onEmotionChanged(emotion: 'HAPPY' | 'SAD' | 'CONFUSED' | 'ANNOYED'): void {
    this.onUserInteraction()
    this.stateMachine.request(emotion, 0.55, true)
  }

  onActionRequested(action: CharacterAction | 'SLEEPING'): void {
    this.onUserInteraction()
    this.stateMachine.request(action, 0.6, true)
  }

  onWalkCompleted(): void {
    if (this.stateMachine.state === 'WALKING') this.stateMachine.request('IDLE', 0.45, true)
  }

  update(delta: number): BehaviourSnapshot {
    const snapshot = this.stateMachine.update(delta)
    this.scheduler.update(delta, this.stateMachine, this.settings, snapshot)
    return snapshot
  }

  get animationIntensity(): number {
    return this.settings.animationIntensity
  }
}
