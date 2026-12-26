import { useLoader } from '@react-three/fiber'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { VRMLoaderPlugin, type VRM } from '@pixiv/three-vrm'
import type { CharacterConfig } from './characterConfig'
import { VRMCharacter } from './VRMCharacter'
import type { CharacterInteractionController } from './CharacterInteractionController'

type Props = { config: CharacterConfig; interaction: CharacterInteractionController; getSpeechElement: () => HTMLDivElement | null; getChatElement: () => HTMLDivElement | null; includeChatHitRegion: boolean }

export function CharacterLoader({ config, interaction, getSpeechElement, getChatElement, includeChatHitRegion }: Props) {
  const gltf = useLoader(GLTFLoader, config.modelUrl, (loader) => {
    loader.register((parser) => new VRMLoaderPlugin(parser))
  }) as GLTF & { userData: { vrm?: VRM } }

  const vrm = gltf.userData.vrm
  if (!vrm) throw new Error(`The model "${config.id}" did not contain a supported VRM avatar.`)

  return <VRMCharacter vrm={vrm} config={config} interaction={interaction} getSpeechElement={getSpeechElement} getChatElement={getChatElement} includeChatHitRegion={includeChatHitRegion} />
}
