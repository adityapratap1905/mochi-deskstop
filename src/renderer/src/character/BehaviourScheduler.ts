import type { BehaviourSettings } from '../../../shared/behaviourSettings'
import { BehaviourStateMachine, type BehaviourState, type BehaviourSnapshot } from './BehaviourStateMachine'

const IDLE_ACTIVITIES: BehaviourState[] = [
  'WALKING', 'LOOKING_AROUND', 'WAVING', 'SITTING', 'CONFUSED', 'HAPPY', 'EXCITED', 'GREETING'
]
const SLEEPY_AFTER_SECONDS = 240

export class BehaviourScheduler {
  private timeSinceInteraction = 0
  private timeUntilActivity = 20
  private previousActivity: BehaviourState | null = null
  private sleepPhase: 0 | 1 | 2 | 3 = 0

  reset(idleActivityFrequencySeconds: number): void {
    this.timeSinceInteraction = 0
    this.timeUntilActivity = this.nextActivityDelay(idleActivityFrequencySeconds)
    this.sleepPhase = 0
    this.previousActivity = null
  }

  update(delta: number, machine: BehaviourStateMachine, settings: BehaviourSettings, snapshot: BehaviourSnapshot): void {
    if (!settings.autonomousEnabled || settings.doNotDisturb) {
      if (machine.state !== 'IDLE') machine.request('IDLE', 0.55, true)
      return
    }

    this.timeSinceInteraction += delta
    if (this.sleepPhase === 0 && this.timeSinceInteraction >= SLEEPY_AFTER_SECONDS && snapshot.settled && snapshot.to === 'IDLE') {
      machine.request('SLEEPY')
      this.sleepPhase = 1
      return
    }
    if (this.sleepPhase === 1 && snapshot.settled && snapshot.to === 'IDLE') {
      machine.request('SLEEPING')
      this.sleepPhase = 2
      return
    }
    if (this.sleepPhase === 2 && snapshot.settled && snapshot.to === 'IDLE') {
      this.sleepPhase = 3
      return
    }

    if (this.sleepPhase !== 0) return
    if (snapshot.settled && snapshot.to === 'IDLE') {
      this.timeUntilActivity -= delta
      if (this.timeUntilActivity <= 0) {
        const candidates = IDLE_ACTIVITIES.filter((activity) => !(activity === 'WALKING' && this.previousActivity === 'WALKING'))
        const next = candidates[Math.floor(Math.random() * candidates.length)]
        this.previousActivity = next
        this.timeUntilActivity = this.nextActivityDelay(settings.idleActivityFrequencySeconds)
        machine.request(next)
      }
    }
  }

  private nextActivityDelay(seconds: number): number {
    return seconds * (0.85 + Math.random() * 0.55)
  }
}
