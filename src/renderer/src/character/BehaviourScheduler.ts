import type { BehaviourSettings } from '../../../shared/behaviourSettings'
import { BehaviourStateMachine, type BehaviourState, type BehaviourSnapshot } from './BehaviourStateMachine'

const IDLE_ACTIVITIES: BehaviourState[] = [
  'WALKING', 'LOOKING_AROUND', 'WALKING', 'WAVING', 'WALKING', 'SITTING', 'CONFUSED', 'HAPPY'
]
const SLEEPY_AFTER_SECONDS = 240

export class BehaviourScheduler {
  private timeSinceInteraction = 0
  private timeUntilActivity = 20
  private activityIndex = 0
  private sleepPhase: 0 | 1 | 2 | 3 = 0

  reset(idleActivityFrequencySeconds: number): void {
    this.timeSinceInteraction = 0
    this.timeUntilActivity = idleActivityFrequencySeconds
    this.sleepPhase = 0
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
        const next = IDLE_ACTIVITIES[this.activityIndex % IDLE_ACTIVITIES.length]
        this.activityIndex += 1
        this.timeUntilActivity = settings.idleActivityFrequencySeconds
        machine.request(next)
      }
    }
  }
}
