import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CharacterScene } from './character/CharacterScene'
import { mochiCharacter } from './character/characterConfig'
import { defaultBehaviourSettings, type BehaviourSettings } from '../../shared/behaviourSettings'
import { CharacterInteractionController } from './character/CharacterInteractionController'
import { CognitiveDashboard } from './cognitive/CognitiveDashboard'
import { QuickChat } from './cognitive/QuickChat'

export default function App() {
  const view = new URLSearchParams(window.location.search).get('view')
  if (view === 'cognitive') return <CognitiveDashboard />
  if (view === 'chat') return <QuickChat />
  const [settings, setSettings] = useState<BehaviourSettings>(defaultBehaviourSettings)
  const [speech, setSpeech] = useState('')
  const speechTimer = useRef<number | null>(null)
  const interaction = useMemo(() => new CharacterInteractionController(settings, (event) => { void window.mochi.reportBrainEvent(event) }), [])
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
    const unsubscribeEmotion = window.mochi.onEmotionChanged((emotion) => interaction.onEmotionChanged(emotion))
    const unsubscribeResponse = window.mochi.onBrainResponse((response) => {
      setSpeech(response.text)
      if (response.decision === 'INITIATE_CONVERSATION' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel()
        const utterance = new SpeechSynthesisUtterance(response.text)
        utterance.lang = 'hi-IN'
        utterance.rate = 1.02
        window.speechSynthesis.speak(utterance)
      }
      if (speechTimer.current !== null) window.clearTimeout(speechTimer.current)
      speechTimer.current = window.setTimeout(() => setSpeech(''), 9000)
    })
    return () => {
      unsubscribeSettings()
      unsubscribeActions()
      unsubscribeEmotion()
      unsubscribeResponse()
      if (speechTimer.current !== null) window.clearTimeout(speechTimer.current)
    }
  }, [interaction])
  const sendCharacterMessage = useCallback(async (message: string) => {
    const result = await window.mochi.sendBrainMessage(message)
    setSpeech(result.response)
    if (speechTimer.current !== null) window.clearTimeout(speechTimer.current)
    speechTimer.current = window.setTimeout(() => setSpeech(''), 9000)
    return result.response
  }, [])
  return <CharacterScene config={mochiCharacter} interaction={interaction} speech={speech} onSendMessage={sendCharacterMessage} />
}
