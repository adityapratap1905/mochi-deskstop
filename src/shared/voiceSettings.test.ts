import { describe, expect, it } from 'vitest'
import { defaultVoiceSettings, normaliseVoiceSettings } from './voiceSettings'

describe('voice settings', () => {
  it('keeps voice disabled until explicitly enabled and bounds provider settings', () => {
    expect(normaliseVoiceSettings({})).toEqual(defaultVoiceSettings)
    expect(normaliseVoiceSettings({ enabled: true, voiceId: 'voice-test', stability: 4, speed: 0.1 }).stability).toBe(1)
    expect(normaliseVoiceSettings({ enabled: true, voiceId: 'voice-test', stability: 4, speed: 0.1 }).speed).toBe(0.7)
  })
})
