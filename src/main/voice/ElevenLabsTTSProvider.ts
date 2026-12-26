import type { VoiceSettings } from '../../shared/voiceSettings'

export type ElevenLabsVoice = { voiceId: string; name: string; category: string; access: 'Default' | 'Personal' }

export function formatElevenLabsError(status: number, detail: string): Error {
  const normal = detail.toLowerCase()
  if (status === 401) return new Error('ElevenLabs rejected the API key. Check ELEVENLABS_API_KEY in Mochi’s user-data .env file, then fully restart Mochi.')
  if ((status === 402 || status === 403) && /free users|library voices|voice library|upgrade|subscription|paid_plan_required/.test(normal)) return new Error('ElevenLabs rejected this Voice Library voice for the current API plan. In the dashboard, select one marked Default or Personal from the available voice list, or use a plan that includes this library voice.')
  if (status === 403) return new Error('ElevenLabs denied this voice for the current account. Pick a voice listed under My Voices in the dashboard, or check voice access in your ElevenLabs account.')
  if (status === 404) return new Error('ElevenLabs could not find this voice ID. Refresh My Voices and select a voice available to this account.')
  if (status === 429) return new Error('ElevenLabs rate limit or character quota reached. Wait and retry, or check the account usage and plan.')
  if (status >= 500) return new Error(`ElevenLabs is temporarily unavailable (${status}). Try again shortly.`)
  return new Error(`ElevenLabs request failed (${status}): ${detail.slice(0, 240) || 'unknown error'}`)
}

export class ElevenLabsTTSProvider {
  constructor(private readonly getApiKey: () => string | undefined) {}

  async listMyVoices(): Promise<ElevenLabsVoice[]> {
    const apiKey = this.getApiKey()
    if (!apiKey) throw new Error('ELEVENLABS_API_KEY is not configured. Add it to Mochi’s user-data .env file and restart Mochi.')
    const headers = { 'xi-api-key': apiKey, accept: 'application/json' }
    const [defaultResponse, personalResponse] = await Promise.all([
      fetch('https://api.elevenlabs.io/v2/voices?voice_type=default&page_size=100&include_total_count=false', { signal: AbortSignal.timeout(20_000), headers }),
      fetch('https://api.elevenlabs.io/v2/voices?voice_type=non-community&page_size=100&include_total_count=false', { signal: AbortSignal.timeout(20_000), headers })
    ])
    for (const response of [defaultResponse, personalResponse]) if (!response.ok) throw formatElevenLabsError(response.status, (await response.text()).slice(0, 500))
    const [defaults, personal] = await Promise.all([defaultResponse.json(), personalResponse.json()]) as Array<{ voices?: Array<{ voice_id?: string; name?: string; category?: string }> }>
    const mapVoices = (data: { voices?: Array<{ voice_id?: string; name?: string; category?: string }> }, access: ElevenLabsVoice['access']) => (data.voices ?? []).flatMap((voice) => {
      if (!voice.voice_id || !voice.name) return []
      return [{ voiceId: voice.voice_id, name: voice.name.slice(0, 100), category: (voice.category ?? 'voice').slice(0, 40), access }]
    })
    return [...mapVoices(defaults, 'Default'), ...mapVoices(personal, 'Personal')]
  }

  async synthesize(text: string, settings: VoiceSettings): Promise<{ audioBase64: string; contentType: string }> {
    const clean = text.trim().slice(0, 3000)
    if (!clean) throw new Error('There is no text to speak.')
    if (!settings.enabled) throw new Error('ElevenLabs voice is disabled in Mochi settings.')
    if (!/^[\w-]{8,128}$/.test(settings.voiceId)) throw new Error('Enter a valid ElevenLabs voice ID in the cognitive dashboard.')
    const apiKey = this.getApiKey()
    if (!apiKey) throw new Error('ELEVENLABS_API_KEY is not configured in Mochi’s main-process environment.')
    const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(settings.voiceId)}/stream?output_format=mp3_44100_128`, {
      method: 'POST',
      signal: AbortSignal.timeout(45_000),
      headers: { 'xi-api-key': apiKey, 'content-type': 'application/json', accept: 'audio/mpeg' },
      body: JSON.stringify({
        text: clean,
        model_id: settings.modelId,
        voice_settings: { stability: settings.stability, similarity_boost: settings.similarityBoost, style: settings.style, speed: settings.speed, use_speaker_boost: true }
      })
    })
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 500)
      throw formatElevenLabsError(response.status, detail || response.statusText)
    }
    const contentType = response.headers.get('content-type') ?? ''
    if (!contentType.startsWith('audio/')) throw new Error('ElevenLabs returned a non-audio response.')
    const bytes = Buffer.from(await response.arrayBuffer())
    if (bytes.length === 0 || bytes.length > 12 * 1024 * 1024) throw new Error('ElevenLabs audio response was empty or exceeded 12 MB.')
    return { audioBase64: bytes.toString('base64'), contentType }
  }
}
