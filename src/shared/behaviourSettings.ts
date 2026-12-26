export type BehaviourSettings = {
  autonomousEnabled: boolean
  animationIntensity: 0.5 | 1 | 1.5
  idleActivityFrequencySeconds: 10 | 20 | 45
  doNotDisturb: boolean
}

export type CharacterAction = 'LOOKING_AROUND' | 'WAVING' | 'WALKING' | 'SITTING' | 'HAPPY' | 'JUMPING' | 'GREETING' | 'EXCITED'

export const defaultBehaviourSettings: BehaviourSettings = {
  autonomousEnabled: true,
  animationIntensity: 1,
  idleActivityFrequencySeconds: 20,
  doNotDisturb: false
}

export function normaliseBehaviourSettings(value: unknown): BehaviourSettings {
  const candidate = value && typeof value === 'object' ? value as Partial<BehaviourSettings> : {}
  const intensity = candidate.animationIntensity
  const frequency = candidate.idleActivityFrequencySeconds
  return {
    autonomousEnabled: typeof candidate.autonomousEnabled === 'boolean'
      ? candidate.autonomousEnabled
      : defaultBehaviourSettings.autonomousEnabled,
    animationIntensity: intensity === 0.5 || intensity === 1.5 ? intensity : 1,
    idleActivityFrequencySeconds: frequency === 10 || frequency === 45 ? frequency : 20,
    doNotDisturb: typeof candidate.doNotDisturb === 'boolean'
      ? candidate.doNotDisturb
      : defaultBehaviourSettings.doNotDisturb
  }
}
