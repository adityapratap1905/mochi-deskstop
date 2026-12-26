export type VoiceSettings = {
  provider: 'system' | 'elevenlabs'
  enabled: boolean
  voiceId: string
  modelId: 'eleven_multilingual_v2' | 'eleven_flash_v2_5' | 'eleven_v4'
  stability: number
  similarityBoost: number
  style: number
  speed: number
  autoSpeak: boolean
}

export const defaultVoiceSettings: VoiceSettings = {
  provider: 'system',
  enabled: false,
  voiceId: '',
  modelId: 'eleven_multilingual_v2',
  stability: 0.5,
  similarityBoost: 0.75,
  style: 0,
  speed: 1,
  autoSpeak: false
}

export function normaliseVoiceSettings(value: unknown): VoiceSettings {
  const candidate = value && typeof value === 'object' ? value as Partial<VoiceSettings> : {}
  const bounded = (input: unknown, fallback: number, min: number, max: number) => typeof input === 'number' && Number.isFinite(input) ? Math.max(min, Math.min(max, input)) : fallback
  const modelId = candidate.modelId === 'eleven_flash_v2_5' || candidate.modelId === 'eleven_v4' ? candidate.modelId : 'eleven_multilingual_v2'
  return {
    provider: candidate.provider === 'elevenlabs' ? 'elevenlabs' : 'system',
    enabled: candidate.enabled === true,
    voiceId: typeof candidate.voiceId === 'string' ? candidate.voiceId.trim().slice(0, 128) : '',
    modelId,
    stability: bounded(candidate.stability, 0.5, 0, 1),
    similarityBoost: bounded(candidate.similarityBoost, 0.75, 0, 1),
    style: bounded(candidate.style, 0, 0, 1),
    speed: bounded(candidate.speed, 1, 0.7, 1.2),
    autoSpeak: candidate.autoSpeak === true
  }
}
