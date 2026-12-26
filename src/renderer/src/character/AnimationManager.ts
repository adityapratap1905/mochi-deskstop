import type { VRM } from '@pixiv/three-vrm'
import { AnimationMixer, LoopOnce, LoopRepeat, type AnimationAction, type AnimationClip } from 'three'
import { animationAssetRegistry, resolveAnimationAssetPath } from './AnimationAssetRegistry'
import { MixamoLoader } from './MixamoLoader'
import type { AnimationDiagnostic, AnimationLoopMode, AnimationName } from './AnimationTypes'

export class AnimationManager {
  private readonly mixer: AnimationMixer
  private readonly loader: MixamoLoader
  private readonly clips = new Map<AnimationName, AnimationClip>()
  private readonly actions = new Map<AnimationName, AnimationAction>()
  private readonly pending = new Map<AnimationName, Promise<AnimationClip | null>>()
  private readonly loopModes = new Map<AnimationName, AnimationLoopMode>()
  private readonly diagnostics = new Map<AnimationName, AnimationDiagnostic>()
  private currentName: AnimationName | null = null
  private finishedListener: ((name: AnimationName) => void) | null = null

  constructor(private readonly vrm: VRM, loader = new MixamoLoader()) {
    this.mixer = new AnimationMixer(vrm.scene)
    this.loader = loader
    for (const name of Object.keys(animationAssetRegistry) as AnimationName[]) {
      this.loopModes.set(name, name === 'wave' || name === 'jump' ? 'once' : 'loop')
    }
    this.mixer.addEventListener('finished', (event) => {
      const completed = [...this.actions].find(([, action]) => action === event.action)?.[0]
      if (completed) this.finishedListener?.(completed)
    })
  }

  loadAnimation(name: AnimationName, path = animationAssetRegistry[name]): Promise<AnimationClip | null> {
    if (this.disposed) return Promise.resolve(null)
    const cached = this.clips.get(name)
    if (cached) return Promise.resolve(cached)
    const loading = this.pending.get(name)
    if (loading) return loading

    const url = resolveAnimationAssetPath(path)
    this.diagnostics.set(name, { name, status: 'loading' })
    const request = this.loader.load(url, this.vrm, undefined, { removeHipsTranslation: name === 'walk' }).then(({ clip, missingBones, hipsPositionScale }) => {
      if (this.disposed) return null
      clip.name = name
      this.clips.set(name, clip)
      this.diagnostics.set(name, { name, status: 'loaded', duration: clip.duration, trackCount: clip.tracks.length, missingBones, hipsPositionScale })
      return clip
    }).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error)
      this.diagnostics.set(name, { name, status: 'error', message })
      console.warn(`[Mochi animation] ${name} unavailable; procedural fallback will be used. ${message}`)
      return null
    }).finally(() => this.pending.delete(name))
    this.pending.set(name, request)
    return request
  }

  async loadConfiguredAnimations(): Promise<void> {
    await Promise.all((Object.keys(animationAssetRegistry) as AnimationName[]).map((name) => this.loadAnimation(name)))
  }

  playAnimation(name: AnimationName): boolean {
    const clip = this.clips.get(name)
    if (!clip || this.disposed) return false
    const next = this.actionFor(name, clip)
    const previous = this.currentName ? this.actions.get(this.currentName) : undefined
    if (previous === next && next.isRunning()) return true
    next.reset()
    next.enabled = true
    next.setEffectiveWeight(1)
    next.setEffectiveTimeScale(1)
    next.setLoop(this.loopModes.get(name) === 'once' ? LoopOnce : LoopRepeat, this.loopModes.get(name) === 'once' ? 1 : Infinity)
    next.clampWhenFinished = this.loopModes.get(name) === 'once'
    next.play()
    if (previous && previous !== next) previous.crossFadeTo(next, 0.35, false)
    this.currentName = name
    return true
  }

  stopAnimation(): void {
    if (this.currentName) this.actions.get(this.currentName)?.stop()
    this.currentName = null
  }

  crossFadeTo(name: AnimationName, duration: number): boolean {
    const clip = this.clips.get(name)
    if (!clip || this.disposed) return false
    const next = this.actionFor(name, clip)
    const previous = this.currentName ? this.actions.get(this.currentName) : undefined
    next.reset().setEffectiveWeight(1).setEffectiveTimeScale(1)
    next.setLoop(this.loopModes.get(name) === 'once' ? LoopOnce : LoopRepeat, this.loopModes.get(name) === 'once' ? 1 : Infinity)
    next.clampWhenFinished = this.loopModes.get(name) === 'once'
    next.play()
    if (previous && previous !== next) previous.crossFadeTo(next, Math.max(0, duration), false)
    this.currentName = name
    return true
  }

  setLoop(name: AnimationName, enabled: boolean): void {
    this.loopModes.set(name, enabled ? 'loop' : 'once')
    const action = this.actions.get(name)
    if (action) {
      action.setLoop(enabled ? LoopRepeat : LoopOnce, enabled ? Infinity : 1)
      action.clampWhenFinished = !enabled
    }
  }

  playOnce(name: AnimationName): boolean {
    this.setLoop(name, false)
    return this.playAnimation(name)
  }

  getCurrentAnimation(): AnimationName | null { return this.currentName }
  setPlaybackRate(name: AnimationName, rate: number): void {
    const action = this.actions.get(name)
    if (action && Number.isFinite(rate) && rate > 0) action.setEffectiveTimeScale(rate)
  }
  getLoadedCount(): number { return this.clips.size }
  getDiagnostics(): AnimationDiagnostic[] { return [...this.diagnostics.values()] }
  getClipDuration(name: AnimationName): number | undefined { return this.clips.get(name)?.duration }
  onFinished(callback: ((name: AnimationName) => void) | null): void { this.finishedListener = callback }
  update(delta: number): void { if (!this.disposed) this.mixer.update(delta) }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.finishedListener = null
    this.mixer.stopAllAction()
    for (const [name, action] of this.actions) {
      action.stop()
      const clip = this.clips.get(name)
      if (clip) this.mixer.uncacheClip(clip)
    }
    this.mixer.uncacheRoot(this.vrm.scene)
    this.actions.clear()
    this.clips.clear()
    this.pending.clear()
    this.currentName = null
  }

  private disposed = false

  private actionFor(name: AnimationName, clip: AnimationClip): AnimationAction {
    let action = this.actions.get(name)
    if (!action) {
      action = this.mixer.clipAction(clip)
      this.actions.set(name, action)
    }
    return action
  }
}

