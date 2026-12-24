import type { VRM } from '@pixiv/three-vrm'
import { Quaternion, Vector3 } from 'three'
import type { CharacterConfig } from './characterConfig'
import { CharacterExpressionController } from './CharacterExpressionController'

export type CharacterState = 'IDLE' | 'BLINK' | 'HAPPY' | 'SAD' | 'CONFUSED' | 'SLEEPY'

export class CharacterAnimationController {
  readonly expressions: CharacterExpressionController
  private elapsed = 0
  private readonly leftArm
  private readonly rightArm
  private readonly leftArmRest
  private readonly rightArmRest

  constructor(private readonly vrm: VRM, config: CharacterConfig) {
    this.expressions = new CharacterExpressionController(vrm, config)
    this.leftArm = vrm.humanoid?.getNormalizedBoneNode('leftUpperArm')
    this.rightArm = vrm.humanoid?.getNormalizedBoneNode('rightUpperArm')
    this.leftArmRest = this.leftArm?.quaternion.clone()
    this.rightArmRest = this.rightArm?.quaternion.clone()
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
  }

  setState(state: CharacterState): void {
    this.expressions.setState(state)
  }

  update(delta: number): void {
    this.elapsed += delta
    this.expressions.update(delta)

    // Tiny whole-body sway plus a restrained chest breath, both around the
    // model's loaded pose so compatible replacement models keep their rig.
    const sway = Math.sin(this.elapsed * 0.65)
    this.vrm.scene.position.y = Math.sin(this.elapsed * 1.15) * 0.012
    this.vrm.scene.rotation.z = sway * 0.008

    const chest = this.vrm.humanoid?.getNormalizedBoneNode('chest')
    if (chest) chest.rotation.x = Math.sin(this.elapsed * 1.15) * 0.012
  }
}
