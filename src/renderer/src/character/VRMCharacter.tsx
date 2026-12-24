import { useEffect, useMemo } from 'react'
import { useFrame, useLoader } from '@react-three/fiber'
import { Box3, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { VRMUtils, type VRM } from '@pixiv/three-vrm'
import type { CharacterConfig } from './characterConfig'
import { CharacterAnimationController } from './CharacterAnimationController'

type Props = { vrm: VRM; config: CharacterConfig }

export function VRMCharacter({ vrm, config }: Props) {
  const controller = useMemo(() => new CharacterAnimationController(vrm, config), [vrm, config])

  useEffect(() => {
    controller.applyRestPose(config)
    const bounds = new Box3().setFromObject(vrm.scene)
    const size = bounds.getSize(new Vector3())
    const center = bounds.getCenter(new Vector3())
    const scale = size.y > 0 ? config.targetHeight / size.y : 1

    vrm.scene.scale.setScalar(scale)
    vrm.scene.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale)

    return () => {
      VRMUtils.deepDispose(vrm.scene)
      useLoader.clear(GLTFLoader, config.modelUrl)
    }
  }, [config, controller, vrm])

  useFrame((_, delta) => {
    const safeDelta = Math.min(delta, 1 / 15)
    controller.update(safeDelta)
    vrm.update(safeDelta)
  })

  return <primitive object={vrm.scene} />
}
