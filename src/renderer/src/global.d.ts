export {}

import type { BehaviourSettings, CharacterAction } from '../../shared/behaviourSettings'
import type { CharacterHitRegion, DesktopLayout, DesktopPoint } from '../../shared/desktop'
import type { BrainSettings, MemoryRecord } from '../../main/cognitive/types'
import type { RuntimeSnapshot } from '../../main/cognitive/CognitiveRuntime'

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
      getBrainSnapshot: () => Promise<RuntimeSnapshot>
      sendBrainMessage: (text: string) => Promise<{ response: string; provider: string }>
      configureBrain: (settings: Partial<BrainSettings>) => Promise<void>
      createBrainMemory: (input: Pick<MemoryRecord, 'category' | 'content' | 'tags'>) => Promise<void>
      deleteBrainMemory: (id: string) => Promise<void>
      completeBrainGoal: (id: string, status: 'COMPLETED' | 'CANCELLED' | 'FAILED') => Promise<void>
      setBrainMock: (enabled: boolean) => Promise<void>
      cycleBrain: () => Promise<{ decision: string; reason: string }>
      closeBrainDashboard: () => Promise<void>
      closeQuickChat: () => Promise<void>
      reportBrainEvent: (type: 'USER_INTERACTION' | 'CHARACTER_CLICKED' | 'CHARACTER_DRAGGED') => Promise<void>
      onBehaviourSettingsChanged: (callback: (settings: BehaviourSettings) => void) => () => void
      onActionRequested: (callback: (action: CharacterAction) => void) => () => void
      onEmotionChanged: (callback: (emotion: 'HAPPY' | 'SAD' | 'CONFUSED' | 'ANNOYED') => void) => () => void
      onBrainResponse: (callback: (response: { text: string; decision: string; emotion: string }) => void) => () => void
      onPointerPosition: (callback: (point: DesktopPoint) => void) => () => void
    }
  }
}
