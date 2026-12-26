import { describe, expect, it } from 'vitest'
import { chooseWindowsVoice } from './SpeechQueueManager'

function voice(name: string, lang: string, isDefault = false): SpeechSynthesisVoice {
  return { name, lang, default: isDefault, voiceURI: name, localService: true } as SpeechSynthesisVoice
}

describe('Windows speech voice selection', () => {
  it('prefers an Indian English voice for Hinglish written in Latin script', () => {
    const voices = [voice('English', 'en-US', true), voice('Indian English', 'en-IN')]
    expect(chooseWindowsVoice(voices, 'Haan, I can help with that.')).toBe(voices[1])
  })

  it('prefers Hindi for Devanagari and falls back to the system default', () => {
    const voices = [voice('English', 'en-US', true), voice('Hindi', 'hi-IN')]
    expect(chooseWindowsVoice(voices, 'नमस्ते')).toBe(voices[1])
    expect(chooseWindowsVoice([voices[0]], 'Hello')).toBe(voices[0])
    expect(chooseWindowsVoice([], 'Hello')).toBeNull()
  })
})
