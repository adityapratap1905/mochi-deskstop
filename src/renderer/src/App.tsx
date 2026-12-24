import { useEffect, useMemo, useState } from 'react'
import { CharacterScene } from './character/CharacterScene'
import { mochiCharacter } from './character/characterConfig'
import { defaultBehaviourSettings, type BehaviourSettings } from '../../shared/behaviourSettings'
import { CharacterInteractionController } from './character/CharacterInteractionController'

export default function App() {
  const [settings, setSettings] = useState<BehaviourSettings>(defaultBehaviourSettings)
  const interaction = useMemo(() => new CharacterInteractionController(settings), [])
  useEffect(() => {
    void window.mochi.getBehaviourSettings().then((next) => {
      setSettings(next)
      interaction.setSettings(next)
    })
    const unsubscribeSettings = window.mochi.onBehaviourSettingsChanged((next) => {
      setSettings(next)
      interaction.setSettings(next)
    })
    const unsubscribeActions = window.mochi.onActionRequested((action) => interaction.onActionRequested(action))
    return () => {
      unsubscribeSettings()
      unsubscribeActions()
    }
  }, [interaction])
  return <CharacterScene config={mochiCharacter} interaction={interaction} />
}
