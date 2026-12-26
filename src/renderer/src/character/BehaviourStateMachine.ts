export const behaviourStates = [
  'IDLE', 'LOOKING_AROUND', 'HAPPY', 'SAD', 'CONFUSED', 'ANNOYED',
  'SLEEPY', 'SLEEPING', 'WAVING', 'WALKING', 'SITTING', 'JUMPING', 'GREETING', 'EXCITED'
] as const

export type BehaviourState = typeof behaviourStates[number]

export type BehaviourSnapshot = {
  from: BehaviourState
  to: BehaviourState
  blend: number
  stateElapsed: number
  settled: boolean
}

const STATE_DURATIONS: Partial<Record<BehaviourState, number>> = {
  LOOKING_AROUND: 4.8,
  HAPPY: 3.4,
  SAD: 4.4,
  CONFUSED: 3.2,
  ANNOYED: 3.2,
  SLEEPY: 6,
  SLEEPING: 18,
  WAVING: 2.8,
  SITTING: 8,
  JUMPING: 1.6,
  GREETING: 2.8,
  EXCITED: 3.8
}

export class BehaviourStateMachine {
  private from: BehaviourState = 'IDLE'
  private to: BehaviourState = 'IDLE'
  private transitionElapsed = 0
  private transitionDuration = 0
  private stateElapsed = 0

  get state(): BehaviourState {
    return this.to
  }

  get settled(): boolean {
    return this.from === this.to
  }

  request(next: BehaviourState, duration = 0.55, interrupt = false): boolean {
    if (next === this.to) return false
    if (!this.settled && !interrupt) return false

    this.from = this.to
    this.to = next
    this.transitionElapsed = 0
    this.transitionDuration = Math.max(0.05, duration)
    this.stateElapsed = 0
    return true
  }

  update(delta: number): BehaviourSnapshot {
    this.stateElapsed += delta

    if (!this.settled) {
      this.transitionElapsed += delta
      if (this.transitionElapsed >= this.transitionDuration) this.from = this.to
    }

    const stateDuration = STATE_DURATIONS[this.to]
    if (stateDuration !== undefined && this.stateElapsed >= stateDuration && this.settled) {
      this.request('IDLE')
    }

    const linear = this.settled ? 1 : Math.min(1, this.transitionElapsed / this.transitionDuration)
    const blend = linear * linear * (3 - 2 * linear)
    return {
      from: this.from,
      to: this.to,
      blend,
      stateElapsed: this.stateElapsed,
      settled: this.settled
    }
  }
}
