export const animationNames = ['idle', 'walk', 'wave', 'sitting', 'dance', 'jump', 'excited'] as const

export type AnimationName = typeof animationNames[number]
export type AnimationLoopMode = 'loop' | 'once'

export type AnimationDiagnostic = {
  name: AnimationName
  status: 'loading' | 'loaded' | 'missing' | 'error'
  duration?: number
  trackCount?: number
  missingBones?: string[]
  hipsPositionScale?: number
  message?: string
}

