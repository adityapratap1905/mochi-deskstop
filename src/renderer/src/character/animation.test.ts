import { describe, expect, it, vi } from 'vitest'
import { AnimationClip, Group, Object3D, QuaternionKeyframeTrack, VectorKeyframeTrack } from 'three'
import type { VRM } from '@pixiv/three-vrm'
import { animationAssetRegistry, resolveAnimationAssetPath } from './AnimationAssetRegistry'
import { animationForBehaviour, behaviourAnimationMap, isOneShotAnimation } from './AnimationStateMap'
import { AnimationManager } from './AnimationManager'
import { MixamoLoader } from './MixamoLoader'
import { retargetMixamoClip } from './MixamoRetargeter'
import { BehaviourStateMachine } from './BehaviourStateMachine'
import { CharacterInteractionController } from './CharacterInteractionController'
import { defaultBehaviourSettings } from '../../../shared/behaviourSettings'
import { approachAngle, calculateWalkPlaybackRate, calculateWalkSpeed } from './CharacterMovement'

function makeFbx(): Group {
  const fbx = new Group()
  const hips = new Object3D()
  hips.name = 'mixamorigHips'
  hips.position.y = 1
  fbx.add(hips)
  fbx.animations = [new AnimationClip('mixamo.com', 1, [
    new QuaternionKeyframeTrack('mixamorigHips.quaternion', [0, 1], [0, 0, 0, 1, 0, 0.2, 0, 0.98]),
    new VectorKeyframeTrack('mixamorigHips.position', [0, 1], [0, 1, 0, 0, 1.1, 0]),
    new QuaternionKeyframeTrack('mixamorigRightArm.quaternion', [0, 1], [0, 0, 0, 1, 0.2, 0, 0, 0.98])
  ])]
  return fbx
}

function makeVrm(): VRM {
  const scene = new Group()
  const hips = new Object3D()
  hips.name = 'normalizedHips'
  hips.position.y = 1
  scene.add(hips)
  return {
    scene,
    meta: { metaVersion: '1' },
    humanoid: {
      normalizedRestPose: { hips: { position: [0, 0.75, 0] } },
      getNormalizedBoneNode: (name: string) => name === 'hips' ? hips : undefined
    }
  } as unknown as VRM
}

describe('Mixamo animation pipeline', () => {
  it('matches desktop travel speed to visible stride length and walk-cycle duration', () => {
    expect(calculateWalkSpeed(160, 1)).toBeCloseTo(115.2)
    expect(calculateWalkSpeed(160, undefined)).toBeCloseTo(115.2)
    expect(calculateWalkSpeed(160, 0)).toBeCloseTo(115.2)
    expect(calculateWalkPlaybackRate(160, 1, 115.2)).toBeCloseTo(1)
    expect(calculateWalkPlaybackRate(400, 1, 220)).toBeCloseTo(0.7639, 3)
  })

  it('turns toward the shorter angular path and eases the turn', () => {
    const turned = approachAngle(0, Math.PI / 2, 0.1)
    expect(turned).toBeGreaterThan(0)
    expect(turned).toBeLessThan(Math.PI / 2)
    expect(approachAngle(Math.PI - 0.1, -Math.PI + 0.1, 1)).toBeGreaterThan(Math.PI - 0.1)
  })

  it('keeps walking until its desktop destination is reached', () => {
    const interaction = new CharacterInteractionController(defaultBehaviourSettings)
    interaction.onActionRequested('WALKING')
    interaction.update(8)
    expect(interaction.stateMachine.state).toBe('WALKING')
    interaction.onWalkCompleted()
    expect(interaction.stateMachine.state).toBe('IDLE')
  })

  it('registers all requested assets and only resolves known local paths', () => {
    expect(Object.keys(animationAssetRegistry)).toEqual(['idle', 'walk', 'wave', 'sitting', 'dance', 'jump', 'excited'])
    expect(resolveAnimationAssetPath('/mixamo/walk.fbx', 'file:///app/index.html')).toBe('file:///app/mixamo/walk.fbx')
    expect(() => resolveAnimationAssetPath('https://bad.example/idle.fbx')).toThrow()
    expect(() => resolveAnimationAssetPath('/mixamo/../secret.fbx')).toThrow()
    expect(() => resolveAnimationAssetPath('/mixamo/not-registered.fbx')).toThrow()
  })

  it('retargets mapped bones and reports target bones missing from the VRM', () => {
    const result = retargetMixamoClip(makeFbx(), makeVrm())
    expect(result.clip.tracks.map((track) => track.name)).toContain('normalizedHips.quaternion')
    expect(result.clip.tracks.map((track) => track.name)).toContain('normalizedHips.position')
    expect(result.missingBones).toContain('mixamorigRightArm -> rightUpperArm')
    expect(result.clip.duration).toBe(1)
  })

  it('uses VRM 1.0 humanoid mapping and source clip fallback validation', () => {
    const fbx = makeFbx()
    fbx.animations = [new AnimationClip('Take 001', 0.75, [
      new QuaternionKeyframeTrack('mixamorigHips.quaternion', [0, 0.75], [0, 0, 0, 1, 0, 0.1, 0, 0.99])
    ])]
    expect(retargetMixamoClip(fbx, makeVrm()).clip.name).toBe('Take 001')
    fbx.animations = []
    expect(() => retargetMixamoClip(fbx, makeVrm())).toThrow(/no animation clips/i)
  })

  it('scales FBX local-unit hips translations against the VRM normalized rest pose', () => {
    const fbx = makeFbx()
    fbx.scale.setScalar(0.01)
    fbx.getObjectByName('mixamorigHips')!.position.y = 100
    fbx.animations[0].tracks[1].values.set([0, 100, 0, 0, 100, 0])
    const result = retargetMixamoClip(fbx, makeVrm())
    const hipsPosition = result.clip.tracks.find((track) => track.name === 'normalizedHips.position')
    expect(hipsPosition?.values[1]).toBeCloseTo(0.75)
    expect(hipsPosition?.values[4]).toBeCloseTo(0.75)
  })

  it('maps behaviour states, and keeps wave and jump as one-shots', () => {
    expect(behaviourAnimationMap.WALKING).toBe('walk')
    expect(animationForBehaviour('HAPPY')).toBe('dance')
    expect(animationForBehaviour('JUMPING')).toBe('jump')
    expect(isOneShotAnimation('wave')).toBe(true)
    expect(isOneShotAnimation('jump')).toBe(true)
    expect(isOneShotAnimation('walk')).toBe(false)
  })

  it('deduplicates concurrent loading and caches clips', async () => {
    const assetLoader = { loadAsync: vi.fn(async () => makeFbx()) }
    const manager = new AnimationManager(makeVrm(), new MixamoLoader(assetLoader))
    const [first, second] = await Promise.all([manager.loadAnimation('idle'), manager.loadAnimation('idle')])
    expect(first).toBe(second)
    expect(assetLoader.loadAsync).toHaveBeenCalledTimes(1)
    expect(await manager.loadAnimation('idle')).toBe(first)
    expect(manager.getLoadedCount()).toBe(1)
    manager.dispose()
    expect(manager.getCurrentAnimation()).toBeNull()
  })

  it('cross-fades cached full-body actions and updates the current animation', async () => {
    const assetLoader = { loadAsync: vi.fn(async () => makeFbx()) }
    const manager = new AnimationManager(makeVrm(), new MixamoLoader(assetLoader))
    await Promise.all([manager.loadAnimation('idle'), manager.loadAnimation('walk'), manager.loadAnimation('wave')])
    expect(manager.crossFadeTo('idle', 0.25)).toBe(true)
    manager.update(0.1)
    expect(manager.crossFadeTo('walk', 0.35)).toBe(true)
    expect(manager.getCurrentAnimation()).toBe('walk')
    expect(manager.playOnce('wave')).toBe(true)
    expect(manager.getCurrentAnimation()).toBe('wave')
    manager.update(0.1)
    manager.dispose()
  })

  it('returns a missing-asset fallback instead of crashing behaviour playback', async () => {
    const manager = new AnimationManager(makeVrm(), new MixamoLoader({ loadAsync: async () => { throw new Error('404') } }))
    expect(await manager.loadAnimation('wave')).toBeNull()
    expect(manager.getDiagnostics()[0]).toMatchObject({ name: 'wave', status: 'error', message: '404' })
    expect(manager.playOnce('wave')).toBe(false)
    manager.dispose()
  })

  it('transitions a one-shot behaviour back to idle', () => {
    const machine = new BehaviourStateMachine()
    machine.request('JUMPING', 0.05)
    machine.update(0.1)
    expect(machine.state).toBe('JUMPING')
    // JUMPING has a 2.1 second authored state duration; include the initial 0.1s tick.
    machine.update(2.1)
    expect(machine.state).toBe('IDLE')
  })
})
