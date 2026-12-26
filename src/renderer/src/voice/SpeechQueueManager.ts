type VoiceAudioResponse = { audioBase64: string; contentType: string }

export function chooseWindowsVoice(voices: SpeechSynthesisVoice[], text: string): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null
  const devanagari = /[\u0900-\u097f]/.test(text)
  const preferred = devanagari ? ['hi-in', 'hi'] : ['en-in', 'en-gb', 'en-us', 'en']
  for (const language of preferred) {
    const match = voices.find((voice) => voice.lang.toLowerCase() === language || voice.lang.toLowerCase().startsWith(`${language}-`))
    if (match) return match
  }
  return voices.find((voice) => voice.default) ?? voices[0]
}

async function speakWithWindowsVoice(text: string): Promise<void> {
  if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') throw new Error('Windows built-in speech is unavailable in this Electron runtime.')
  const synthesis = window.speechSynthesis
  synthesis.cancel()
  let voices = synthesis.getVoices()
  if (voices.length === 0) {
    await new Promise<void>((resolve) => {
      const timeout = window.setTimeout(resolve, 1200)
      synthesis.addEventListener('voiceschanged', () => { window.clearTimeout(timeout); resolve() }, { once: true })
    })
    voices = synthesis.getVoices()
  }
  const utterance = new SpeechSynthesisUtterance(text)
  const voice = chooseWindowsVoice(voices, text)
  if (voice) { utterance.voice = voice; utterance.lang = voice.lang }
  else utterance.lang = /[\u0900-\u097f]/.test(text) ? 'hi-IN' : 'en-IN'
  utterance.rate = 1
  utterance.pitch = 1
  await new Promise<void>((resolve, reject) => {
    utterance.onend = () => resolve()
    utterance.onerror = (event) => reject(new Error(`Windows speech failed: ${event.error}`))
    synthesis.speak(utterance)
  })
}

export class SpeechQueueManager {
  private queue: string[] = []
  private active: HTMLAudioElement | null = null
  private busy = false

  enqueue(text: string): void {
    const clean = text.trim().slice(0, 3000)
    if (!clean) return
    this.queue.push(clean)
    void this.drain()
  }

  cancel(): void {
    this.queue = []
    this.active?.pause()
    this.active = null
    this.busy = false
  }

  private async drain(): Promise<void> {
    if (this.busy) return
    this.busy = true
    try {
      while (this.queue.length) {
        const text = this.queue.shift()!
        const settings = await window.mochi.getVoiceSettings()
        if (settings.provider === 'system') {
          await speakWithWindowsVoice(text)
          continue
        }
        const result: VoiceAudioResponse = await window.mochi.synthesizeSpeech(text)
        const raw = atob(result.audioBase64)
        const bytes = new Uint8Array(raw.length)
        for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index)
        const url = URL.createObjectURL(new Blob([bytes], { type: result.contentType }))
        const audio = new Audio(url)
        this.active = audio
        try { await audio.play(); await new Promise<void>((resolve, reject) => { audio.onended = () => resolve(); audio.onerror = () => reject(new Error('Audio playback failed.')) }) }
        finally { audio.pause(); URL.revokeObjectURL(url); if (this.active === audio) this.active = null }
      }
    } catch (error) {
      this.queue = []
      window.dispatchEvent(new CustomEvent('mochi-voice-error', { detail: error instanceof Error ? error.message : String(error) }))
    } finally { this.busy = false }
  }
}

export const speechQueue = new SpeechQueueManager()
