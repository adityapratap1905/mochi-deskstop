import type { VRM } from '@pixiv/three-vrm'
import { Quaternion, Vector3 } from 'three'
import type { CharacterConfig } from './characterConfig'
import { CharacterExpressionController } from './CharacterExpressionController'
import type { BehaviourSnapshot, BehaviourState } from './BehaviourStateMachine'

export type CharacterState = BehaviourState | 'BLINK'

export class CharacterAnimationController {
  readonly expressions: CharacterExpressionController
  private elapsed = 0
  private readonly leftArm
  private readonly rightArm
  private readonly leftArmRest
  private readonly rightArmRest
  private readonly bones = new Map<string, { node: NonNullable<ReturnType<NonNullable<VRM['humanoid']>['getNormalizedBoneNode']>>; rest: Quaternion }>()
  private readonly rootRestPosition = new Vector3()
  private readonly rootRestRotation = new Quaternion()
  private intensity = 1

  constructor(private readonly vrm: VRM, config: CharacterConfig) {
    this.expressions = new CharacterExpressionController(vrm, config)
    this.leftArm = vrm.humanoid?.getNormalizedBoneNode('leftUpperArm')
    this.rightArm = vrm.humanoid?.getNormalizedBoneNode('rightUpperArm')
    this.leftArmRest = this.leftArm?.quaternion.clone()
    this.rightArmRest = this.rightArm?.quaternion.clone()
    for (const name of ['hips', 'chest', 'head', 'leftUpperArm', 'leftLowerArm', 'rightUpperArm', 'rightLowerArm', 'rightHand', 'leftUpperLeg', 'rightUpperLeg', 'leftLowerLeg', 'rightLowerLeg']) {
      const node = vrm.humanoid?.getNormalizedBoneNode(name as never)
      if (node) this.bones.set(name, { node, rest: node.quaternion.clone() })
    }
  }

  applyRestPose(config: CharacterConfig): void {
    const zAxis = new Vector3(0, 0, 1)
    if (this.leftArm && this.leftArmRest) {
      this.leftArm.quaternion.copy(this.leftArmRest)
      this.leftArm.quaternion.multiply(new Quaternion().setFromAxisAngle(zAxis, config.restPose.leftUpperArmZ))
    }
    if (this.rightArm && this.rightArmRest) {
      this.rightArm.quaternion.copy(this.rightArmRest)
      this.rightArm.quaternion.multiply(new Quaternion().setFromAxisAngle(zAxis, config.restPose.rightUpperArmZ))
    }
    for (const name of ['leftUpperArm', 'rightUpperArm', 'rightLowerArm', 'rightHand']) {
      const item = this.bones.get(name)
      if (item) item.rest.copy(item.node.quaternion)
    }
  }

  captureRootRestTransform(): void {
    this.rootRestPosition.copy(this.vrm.scene.position)
    this.rootRestRotation.copy(this.vrm.scene.quaternion)
  }

  applyScreenOffset(x: number, y: number, facingYaw = 0): void {
    this.vrm.scene.position.x = this.rootRestPosition.x + x
    this.vrm.scene.position.y = this.rootRestPosition.y + y
    this.vrm.scene.quaternion.copy(this.rootRestRotation).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), facingYaw))
  }

  setState(state: CharacterState): void {
    this.expressions.setState(state)
  }

  restoreProceduralRestPose(): void {
    for (const { node, rest } of this.bones.values()) node.quaternion.copy(rest)
    this.vrm.scene.quaternion.copy(this.rootRestRotation)
  }

  update(delta: number, snapshot: BehaviourSnapshot, intensity = 1, fullBodyAnimationActive = false): void {
    this.elapsed += delta
    this.intensity = intensity
    this.expressions.setBehaviour(snapshot)
    this.expressions.update(delta)

    // Facial expressions/blinks remain active while a full-body mixer owns the rig.
    if (fullBodyAnimationActive) return

    // Tiny whole-body sway plus a restrained chest breath, both around the
    // model's loaded pose so compatible replacement models keep their rig.
    const state = snapshot.to
    const blend = snapshot.blend
    const mix = (forState: (candidate: typeof state) => number) => {
      if (snapshot.from === snapshot.to) return forState(state)
      return forState(snapshot.from) + (forState(state) - forState(snapshot.from)) * blend
    }
    const pose = (name: string, axis: Vector3, amount: number) => {
      const item = this.bones.get(name)
      if (!item) return
      item.node.quaternion.copy(item.rest).multiply(new Quaternion().setFromAxisAngle(axis, amount * this.intensity))
    }
    const x = new Vector3(1, 0, 0), y = new Vector3(0, 1, 0), z = new Vector3(0, 0, 1)
    const walking = mix((candidate) => candidate === 'WALKING' ? 1 : 0)
    const walkPhase = snapshot.stateElapsed * 6.4
    const stride = Math.sin(walkPhase) * 0.42 * walking
    const kneeLeft = Math.max(0, -Math.sin(walkPhase)) * 0.58 * walking
    const kneeRight = Math.max(0, Math.sin(walkPhase)) * 0.58 * walking
    const breath = Math.sin(this.elapsed * 1.15) * 0.018
    const look = mix((candidate) => candidate === 'LOOKING_AROUND' ? Math.sin(snapshot.stateElapsed * 1.45) * 0.24 : 0)
    pose('chest', x, breath + 0.055 * walking)
    pose('hips', y, Math.sin(walkPhase) * 0.055 * walking)
    const head = this.bones.get('head')
    if (head) {
      const doze = mix((candidate) => candidate === 'SLEEPY' || candidate === 'SLEEPING' ? 0.22 : 0)
      const nod = mix((candidate) => candidate === 'SLEEPING' ? 0.28 : Math.sin(this.elapsed * 0.52) * 0.025)
      head.node.quaternion.copy(head.rest)
        .multiply(new Quaternion().setFromAxisAngle(y, (look + doze) * this.intensity))
        .multiply(new Quaternion().setFromAxisAngle(x, nod * this.intensity))
    }
    const wave = mix((candidate) => candidate === 'WAVING' ? Math.sin(snapshot.stateElapsed * 7) * 0.22 : 0)
    const waving = mix((candidate) => candidate === 'WAVING' ? 1 : 0)
    pose('rightHand', z, wave * 0.5)
    pose('leftUpperArm', z, Math.sin(walkPhase + Math.PI) * 0.16 * walking)
    pose('leftLowerArm', z, Math.sin(walkPhase) * 0.08 * walking)
    pose('rightUpperArm', z, -1.12 * waving + Math.sin(walkPhase) * 0.16 * walking)
    pose('rightLowerArm', z, -0.6 * waving + wave + Math.sin(walkPhase + Math.PI) * 0.08 * walking)
    const walk = stride
    const sit = mix((candidate) => candidate === 'SITTING' ? 1 : 0)
    pose('leftUpperLeg', x, walk - 0.85 * sit)
    pose('rightUpperLeg', x, -walk - 0.85 * sit)
    pose('leftLowerLeg', x, kneeLeft + 1.0 * sit)
    pose('rightLowerLeg', x, kneeRight + 1.0 * sit)
    const walkBob = (0.012 + Math.abs(Math.sin(walkPhase * 2)) * 0.018) * walking
    this.vrm.scene.position.copy(this.rootRestPosition)
    this.vrm.scene.position.y += Math.sin(this.elapsed * 1.15) * 0.009 * this.intensity + walkBob - 0.12 * sit
    this.vrm.scene.quaternion.copy(this.rootRestRotation)
      .multiply(new Quaternion().setFromAxisAngle(z, Math.sin(this.elapsed * 0.65) * 0.008 * this.intensity))
  }
}
