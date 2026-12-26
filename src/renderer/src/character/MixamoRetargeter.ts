import type { VRM, VRMHumanBoneName } from '@pixiv/three-vrm'
import {
  AnimationClip,
  Quaternion,
  QuaternionKeyframeTrack,
  Vector3,
  VectorKeyframeTrack,
  type Group,
  type KeyframeTrack
} from 'three'

/** Mixamo names to VRM humanoid names, following the three-vrm humanoid animation example. */
export const mixamoBoneMap: Readonly<Record<string, VRMHumanBoneName>> = Object.freeze({
  mixamorigHips: 'hips', mixamorigSpine: 'spine', mixamorigSpine1: 'chest', mixamorigSpine2: 'upperChest',
  mixamorigNeck: 'neck', mixamorigHead: 'head',
  mixamorigLeftShoulder: 'leftShoulder', mixamorigLeftArm: 'leftUpperArm', mixamorigLeftForeArm: 'leftLowerArm', mixamorigLeftHand: 'leftHand',
  mixamorigLeftHandThumb1: 'leftThumbMetacarpal', mixamorigLeftHandThumb2: 'leftThumbProximal', mixamorigLeftHandThumb3: 'leftThumbDistal',
  mixamorigLeftHandIndex1: 'leftIndexProximal', mixamorigLeftHandIndex2: 'leftIndexIntermediate', mixamorigLeftHandIndex3: 'leftIndexDistal',
  mixamorigLeftHandMiddle1: 'leftMiddleProximal', mixamorigLeftHandMiddle2: 'leftMiddleIntermediate', mixamorigLeftHandMiddle3: 'leftMiddleDistal',
  mixamorigLeftHandRing1: 'leftRingProximal', mixamorigLeftHandRing2: 'leftRingIntermediate', mixamorigLeftHandRing3: 'leftRingDistal',
  mixamorigLeftHandPinky1: 'leftLittleProximal', mixamorigLeftHandPinky2: 'leftLittleIntermediate', mixamorigLeftHandPinky3: 'leftLittleDistal',
  mixamorigRightShoulder: 'rightShoulder', mixamorigRightArm: 'rightUpperArm', mixamorigRightForeArm: 'rightLowerArm', mixamorigRightHand: 'rightHand',
  mixamorigRightHandPinky1: 'rightLittleProximal', mixamorigRightHandPinky2: 'rightLittleIntermediate', mixamorigRightHandPinky3: 'rightLittleDistal',
  mixamorigRightHandRing1: 'rightRingProximal', mixamorigRightHandRing2: 'rightRingIntermediate', mixamorigRightHandRing3: 'rightRingDistal',
  mixamorigRightHandMiddle1: 'rightMiddleProximal', mixamorigRightHandMiddle2: 'rightMiddleIntermediate', mixamorigRightHandMiddle3: 'rightMiddleDistal',
  mixamorigRightHandIndex1: 'rightIndexProximal', mixamorigRightHandIndex2: 'rightIndexIntermediate', mixamorigRightHandIndex3: 'rightIndexDistal',
  mixamorigRightHandThumb1: 'rightThumbMetacarpal', mixamorigRightHandThumb2: 'rightThumbProximal', mixamorigRightHandThumb3: 'rightThumbDistal',
  mixamorigLeftUpLeg: 'leftUpperLeg', mixamorigLeftLeg: 'leftLowerLeg', mixamorigLeftFoot: 'leftFoot', mixamorigLeftToeBase: 'leftToes',
  mixamorigRightUpLeg: 'rightUpperLeg', mixamorigRightLeg: 'rightLowerLeg', mixamorigRightFoot: 'rightFoot', mixamorigRightToeBase: 'rightToes'
})

export type RetargetResult = { clip: AnimationClip; missingBones: string[]; hipsPositionScale: number }
export type RetargetOptions = { removeHipsTranslation?: boolean }

export function retargetMixamoClip(asset: Group, vrm: VRM, clipName?: string, options: RetargetOptions = {}): RetargetResult {
  const sourceClip = clipName
    ? AnimationClip.findByName(asset.animations, clipName)
    : AnimationClip.findByName(asset.animations, 'mixamo.com') ?? asset.animations[0]
  if (!sourceClip) throw new Error('FBX contains no animation clips.')

  const sourceHips = asset.getObjectByName('mixamorigHips')
  const targetHips = vrm.humanoid?.getNormalizedBoneNode('hips')
  if (!sourceHips || !targetHips) throw new Error('Mixamo hips or target VRM hips mapping is missing.')

  asset.updateMatrixWorld(true)
  vrm.scene.updateMatrixWorld(true)
  const targetHipsWorld = targetHips.getWorldPosition(new Vector3())
  const targetRootWorld = vrm.scene.getWorldPosition(new Vector3())
  // FBX position tracks remain in the source rig's local units. Match those units
  // with the Mixamo hips local rest height, as in the three-vrm example; using
  // world-space height here can under-scale centimeters before applying the keys.
  const sourceHipsHeight = Math.abs(sourceHips.position.y)
  const normalizedRestPose = vrm.humanoid?.normalizedRestPose
  const targetRestHipsHeight = normalizedRestPose?.hips?.position?.[1]
  const targetHipsHeight = typeof targetRestHipsHeight === 'number' && Number.isFinite(targetRestHipsHeight) && Math.abs(targetRestHipsHeight) > 1e-6
    ? Math.abs(targetRestHipsHeight)
    : Math.abs(targetHipsWorld.y - targetRootWorld.y)
  const hipsScale = sourceHipsHeight > 1e-6 ? targetHipsHeight / sourceHipsHeight : 1
  if (!Number.isFinite(hipsScale) || hipsScale <= 0) throw new Error('Could not calculate a valid Mixamo-to-VRM hips scale.')

  const tracks: KeyframeTrack[] = []
  const missingBones = new Set<string>()
  const sourceRestInverse = new Quaternion()
  const parentRestWorld = new Quaternion()
  const rotation = new Quaternion()

  for (const sourceTrack of sourceClip.tracks) {
    const [mixamoName, property] = sourceTrack.name.split('.')
    const vrmBone = mixamoBoneMap[mixamoName]
    if (!vrmBone) continue
    const targetNode = vrm.humanoid?.getNormalizedBoneNode(vrmBone)
    const sourceNode = asset.getObjectByName(mixamoName)
    if (!targetNode || !sourceNode) {
      missingBones.add(`${mixamoName} -> ${vrmBone}`)
      continue
    }

    if (sourceTrack instanceof QuaternionKeyframeTrack && property === 'quaternion') {
      sourceNode.getWorldQuaternion(sourceRestInverse).invert()
      sourceNode.parent?.getWorldQuaternion(parentRestWorld)
      const values = Array.from(sourceTrack.values)
      for (let i = 0; i < values.length; i += 4) {
        rotation.fromArray(values, i).premultiply(parentRestWorld).multiply(sourceRestInverse)
        if (vrm.meta?.metaVersion === '0') rotation.set(-rotation.x, rotation.y, -rotation.z, rotation.w)
        rotation.toArray(values, i)
      }
      tracks.push(new QuaternionKeyframeTrack(`${targetNode.name}.quaternion`, sourceTrack.times, values))
    } else if (sourceTrack instanceof VectorKeyframeTrack && property === 'position') {
      // Desktop walking already moves the character root horizontally. A second
      // hips translation in the authored clip produces visible drifting/bobbing.
      if (vrmBone === 'hips' && options.removeHipsTranslation) continue
      // Mixamo translation is authored on hips. Preserve other mapped position tracks without height scaling.
      const values = Array.from(sourceTrack.values, (value, index) => {
        const sign = vrm.meta?.metaVersion === '0' && index % 3 !== 1 ? -1 : 1
        return value * sign * (vrmBone === 'hips' ? hipsScale : 1)
      })
      tracks.push(new VectorKeyframeTrack(`${targetNode.name}.position`, sourceTrack.times, values))
    }
  }

  if (tracks.length === 0) throw new Error(`Animation "${sourceClip.name}" has no tracks mapped to this VRM.`)
  const clip = new AnimationClip(sourceClip.name || 'mixamo', sourceClip.duration, tracks)
  return { clip, missingBones: [...missingBones], hipsPositionScale: hipsScale }
}

