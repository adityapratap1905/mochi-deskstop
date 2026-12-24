export {}

import type { BehaviourSettings, CharacterAction } from '../../shared/behaviourSettings'
import type { CharacterHitRegion, DesktopLayout, DesktopPoint } from '../../shared/desktop'

declare global {
  interface Window {
    mochi: {
      getVersion: () => Promise<string>
      hide: () => Promise<void>
      show: () => Promise<void>
      getBehaviourSettings: () => Promise<BehaviourSettings>
      getDesktopLayout: () => Promise<DesktopLayout>
      setCharacterPosition: (position: DesktopPoint) => Promise<boolean>
      setCharacterHitRegion: (region: CharacterHitRegion) => Promise<boolean>
      onBehaviourSettingsChanged: (callback: (settings: BehaviourSettings) => void) => () => void
      onActionRequested: (callback: (action: CharacterAction) => void) => () => void
    }
  }
}
