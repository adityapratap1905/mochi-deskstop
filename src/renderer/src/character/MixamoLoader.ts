import type { VRM } from '@pixiv/three-vrm'
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js'
import type { AnimationClip, Group } from 'three'
import { retargetMixamoClip, type RetargetOptions, type RetargetResult } from './MixamoRetargeter'

export type MixamoAssetLoader = { loadAsync(url: string): Promise<Group> }

export class MixamoLoader {
  constructor(private readonly loader: MixamoAssetLoader = new FBXLoader()) {}

  async load(url: string, vrm: VRM, clipName?: string, options?: RetargetOptions): Promise<RetargetResult> {
    const asset = await this.loader.loadAsync(url)
    try {
      return retargetMixamoClip(asset, vrm, clipName, options)
    } finally {
      // The FBX skeleton is only an intermediate retarget source; release its geometry/materials.
      asset.traverse((object) => {
        const mesh = object as typeof object & { geometry?: { dispose(): void }; material?: { dispose(): void } | { dispose(): void }[] }
        mesh.geometry?.dispose()
        if (Array.isArray(mesh.material)) mesh.material.forEach((material) => material.dispose())
        else mesh.material?.dispose()
      })
    }
  }
}

export type { AnimationClip }

