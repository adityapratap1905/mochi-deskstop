import { useCallback, useEffect, useRef, useState, type FormEvent, type PointerEvent } from 'react'
import './character-chat.css'

type RecognitionResult = { isFinal: boolean; 0?: { transcript: string } }
type RecognitionEvent = Event & { results: ArrayLike<RecognitionResult> }
type RecognitionErrorEvent = Event & { error: string }
type Recognition = {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: RecognitionEvent) => void) | null
  onerror: ((event: RecognitionErrorEvent) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
}
type SpeechWindow = Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }

export function CharacterChatWidget({ setElement, onSend }: { setElement: (element: HTMLDivElement | null) => void; onSend: (message: string) => Promise<string> }) {
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [listening, setListening] = useState(false)
  const [voiceEnabled, setVoiceEnabled] = useState(true)
  const [error, setError] = useState('')
  const recognition = useRef<Recognition | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const chatDrag = useRef<{ pointerId: number; startX: number; startY: number; left: number; top: number; moved: boolean } | null>(null)
  const attachElement = useCallback((element: HTMLDivElement | null) => { root.current = element; setElement(element) }, [setElement])

  useEffect(() => {
    const element = root.current
    if (!element) return
    try {
      const saved = localStorage.getItem('mochi-character-chat-position')
      if (saved) {
        const position = JSON.parse(saved) as { x?: number; y?: number }
        if (Number.isFinite(position.x) && Number.isFinite(position.y)) {
          element.style.left = `${Math.max(0, Math.min(window.innerWidth - element.offsetWidth, position.x!))}px`
          element.style.top = `${Math.max(0, Math.min(window.innerHeight - element.offsetHeight, position.y!))}px`
          element.dataset.positioned = 'true'
        }
      }
    } catch {
      try { localStorage.removeItem('mochi-character-chat-position') } catch { /* Ignore unavailable local storage. */ }
    }
  }, [])

  useEffect(() => {
    let mounted = true
    void window.mochi.getVoiceSettings().then((settings) => { if (mounted) setVoiceEnabled(settings.enabled) })
    const onVoiceError = (event: Event) => setError((event as CustomEvent<string>).detail)
    window.addEventListener('mochi-voice-error', onVoiceError)
    return () => { mounted = false; window.removeEventListener('mochi-voice-error', onVoiceError) }
  }, [])

  const send = async (raw: string) => {
    const text = raw.trim()
    if (!text || busy) return
    setBusy(true)
    setError('')
    try {
      await onSend(text)
      setMessage('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
      input.current?.focus()
    }
  }

  const submit = (event: FormEvent) => { event.preventDefault(); void send(message) }
  const startChatDrag = (event: PointerEvent<HTMLButtonElement>) => {
    event.preventDefault()
    event.stopPropagation()
    const element = root.current
    if (!element) return
    const bounds = element.getBoundingClientRect()
    chatDrag.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, left: bounds.left, top: bounds.top, moved: false }
    void window.mochi.setMouseCapture(true)
    element.dataset.dragging = 'true'
    event.currentTarget.setPointerCapture(event.pointerId)
    void window.mochi.setCharacterHitRegion({ x: 0, y: 0, width: window.innerWidth, height: window.innerHeight })
  }
  const moveChatDrag = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = chatDrag.current
    const element = root.current
    if (!drag || drag.pointerId !== event.pointerId || !element) return
    const dx = event.clientX - drag.startX
    const dy = event.clientY - drag.startY
    if (Math.hypot(dx, dy) > 3) drag.moved = true
    element.style.left = `${Math.max(0, Math.min(window.innerWidth - element.offsetWidth, drag.left + dx))}px`
    element.style.top = `${Math.max(0, Math.min(window.innerHeight - element.offsetHeight, drag.top + dy))}px`
    element.dataset.positioned = 'true'
  }
  const endChatDrag = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = chatDrag.current
    const element = root.current
    if (!drag || drag.pointerId !== event.pointerId || !element) return
    chatDrag.current = null
    void window.mochi.setMouseCapture(false)
    element.dataset.dragging = 'false'
    const bounds = element.getBoundingClientRect()
    try { localStorage.setItem('mochi-character-chat-position', JSON.stringify({ x: bounds.left, y: bounds.top })) } catch { /* Position remains valid for this session. */ }
    void window.mochi.setCharacterHitRegion({ x: bounds.left, y: bounds.top, width: bounds.width, height: bounds.height })
    if (drag.moved) event.preventDefault()
  }
  const toggleListening = () => {
    if (listening) { recognition.current?.stop(); return }
    const host = window as SpeechWindow
    const SpeechRecognition = host.SpeechRecognition ?? host.webkitSpeechRecognition
    if (!SpeechRecognition) { setError('Voice input is unavailable in this Windows runtime.'); return }
    setError('')
    const next = new SpeechRecognition()
    next.lang = 'hi-IN'
    next.continuous = false
    next.interimResults = false
    next.onresult = (event) => {
      const transcript = Array.from(event.results).filter((result) => result.isFinal).map((result) => result[0]?.transcript ?? '').join(' ').trim()
      if (transcript) { setMessage(transcript); void send(transcript) }
    }
    next.onerror = (event) => { setError(event.error === 'not-allowed' ? 'Allow microphone access to use voice input.' : `Voice input failed: ${event.error}`); setListening(false) }
    next.onend = () => setListening(false)
    recognition.current = next
    setListening(true)
    try { next.start() } catch (cause) { setListening(false); setError(cause instanceof Error ? cause.message : 'Could not start voice input.') }
  }

  return <div ref={attachElement} className="character-chat-anchor" aria-label="Chat with Mochi">
    <form className="character-chat" onSubmit={submit}>
      <button className="chat-drag-handle" type="button" title="Drag chat box" aria-label="Drag chat box" onPointerDown={startChatDrag} onPointerMove={moveChatDrag} onPointerUp={endChatDrag} onPointerCancel={endChatDrag}>⋮</button>
      <button className={`mic-button${listening ? ' listening' : ''}`} type="button" title={listening ? 'Stop listening' : 'Speak to Mochi'} aria-label={listening ? 'Stop listening' : 'Speak to Mochi'} onClick={toggleListening}>{listening ? '●' : '🎙'}</button>
      <input ref={input} value={message} onChange={(event) => setMessage(event.target.value)} placeholder={listening ? 'Listening…' : 'Talk to Mochi…'} aria-label="Message Mochi" maxLength={2000} />
      <button className={`voice-button${voiceEnabled ? ' enabled' : ''}`} type="button" title={voiceEnabled ? 'Turn spoken replies off' : 'Turn spoken replies on'} aria-label={voiceEnabled ? 'Turn spoken replies off' : 'Turn spoken replies on'} onClick={() => { const next = !voiceEnabled; setVoiceEnabled(next); void window.mochi.getVoiceSettings().then((settings) => window.mochi.setVoiceSettings({ ...settings, enabled: next })) }}>{voiceEnabled ? '🔊' : '🔈'}</button>
      <button className="send-button" type="submit" disabled={busy || !message.trim()}>{busy ? '…' : '➤'}</button>
    </form>
    {error && <div className="character-chat-error" role="status">{error}</div>}
  </div>
}
