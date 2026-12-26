import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { VoiceSettings } from '../../../shared/voiceSettings'
import './quick-chat.css'

type SpeechResult = { isFinal: boolean; 0?: { transcript: string } }
type SpeechRecognitionLike = { lang: string; continuous: boolean; interimResults: boolean; onresult: ((event: { results: ArrayLike<SpeechResult> }) => void) | null; onerror: ((event: { error: string }) => void) | null; onend: (() => void) | null; start(): void; stop(): void }
type SpeechRecognitionWindow = Window & { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike }

export function QuickChat() {
  const [message, setMessage] = useState('')
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [voiceEnabled, setVoiceEnabled] = useState(false)
  const [listening, setListening] = useState(false)
  const recognition = useRef<SpeechRecognitionLike | null>(null)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => { input.current?.focus(); void window.mochi.getVoiceSettings().then((settings) => setVoiceEnabled(settings.enabled)) }, [])

  const startListening = () => {
    if (listening) { recognition.current?.stop(); return }
    const host = window as SpeechRecognitionWindow
    const Constructor = host.SpeechRecognition ?? host.webkitSpeechRecognition
    if (!Constructor) { setError('Voice input is unavailable in this Windows runtime.'); return }
    const next = new Constructor()
    next.lang = 'hi-IN'
    next.continuous = false
    next.interimResults = false
    next.onresult = (event) => {
      const text = Array.from(event.results).filter((item) => item.isFinal).map((item) => item[0]?.transcript ?? '').join(' ').trim()
      if (text) { setMessage(text); input.current?.focus() }
    }
    next.onerror = (event) => { setError(event.error === 'not-allowed' ? 'Allow microphone access to use voice input.' : `Voice input failed: ${event.error}`); setListening(false) }
    next.onend = () => setListening(false)
    recognition.current = next
    setListening(true)
    try { next.start() } catch (cause) { setListening(false); setError(cause instanceof Error ? cause.message : 'Could not start voice input.') }
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!message.trim() || busy) return
    setBusy(true)
    setError('')
    try {
      const result = await window.mochi.sendBrainMessage(message)
      setReply(result.response)
      setMessage('')
      input.current?.focus()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
    }
  }

  return <main className="quick-chat">
    <header><div><small>MOCHI</small><h1>Talk to me</h1></div><button className="close" type="button" aria-label="Close chat" onClick={() => void window.mochi.closeQuickChat()}>×</button></header>
    {reply && <p className="quick-reply">{reply}</p>}
    {error && <p className="quick-error">{error}</p>}
    <form onSubmit={(event) => void submit(event)}>
      <button type="button" title={listening ? 'Stop voice input' : 'Use voice input'} aria-label={listening ? 'Stop voice input' : 'Use voice input'} onClick={startListening}>{listening ? '●' : '🎙'}</button>
      <input ref={input} value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Type a message…" maxLength={2000} aria-label="Message Mochi" />
      <button type="button" title={voiceEnabled ? 'Turn ElevenLabs speech off' : 'Turn ElevenLabs speech on'} aria-label={voiceEnabled ? 'Turn ElevenLabs speech off' : 'Turn ElevenLabs speech on'} onClick={() => { const enabled = !voiceEnabled; setVoiceEnabled(enabled); void window.mochi.getVoiceSettings().then((settings) => window.mochi.setVoiceSettings({ ...settings as VoiceSettings, enabled })) }}>{voiceEnabled ? '🔊' : '🔈'}</button>
      <button type="submit" disabled={busy || !message.trim()}>{busy ? 'Thinking…' : 'Send'}</button>
    </form>
    <footer>Ctrl + Shift + M to open anytime</footer>
  </main>
}
