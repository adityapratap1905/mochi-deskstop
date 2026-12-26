import { useEffect, useRef, useState, type FormEvent } from 'react'
import './quick-chat.css'

export function QuickChat() {
  const [message, setMessage] = useState('')
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => { input.current?.focus() }, [])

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
      <input ref={input} value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Type a message…" maxLength={2000} aria-label="Message Mochi" />
      <button type="submit" disabled={busy || !message.trim()}>{busy ? 'Thinking…' : 'Send'}</button>
    </form>
    <footer>Ctrl + Shift + M to open anytime</footer>
  </main>
}
