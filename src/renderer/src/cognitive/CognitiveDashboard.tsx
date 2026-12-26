import { useCallback, useEffect, useState, type FormEvent } from 'react'
import type { BrainSettings, MemoryRecord } from '../../../main/cognitive/types'
import type { RuntimeSnapshot } from '../../../main/cognitive/CognitiveRuntime'
import type { VoiceSettings } from '../../../shared/voiceSettings'
import { speechQueue } from '../voice/SpeechQueueManager'
import './dashboard.css'

export function CognitiveDashboard() {
  const [data, setData] = useState<RuntimeSnapshot | null>(null)
  const [message, setMessage] = useState('')
  const [reply, setReply] = useState('')
  const [memory, setMemory] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [voice, setVoice] = useState<(VoiceSettings & { apiKeyConfigured: boolean }) | null>(null)
  const [voices, setVoices] = useState<Array<{ voiceId: string; name: string; category: string; access: 'Default' | 'Personal' }>>([])
  const [voiceError, setVoiceError] = useState('')
  const [loadingVoices, setLoadingVoices] = useState(false)
  const refresh = useCallback(async () => { try { setData(await window.mochi.getBrainSnapshot()); setError('') } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)) } }, [])
  useEffect(() => { void refresh(); void window.mochi.getVoiceSettings().then(setVoice); const timer = window.setInterval(() => { void refresh() }, 5000); return () => window.clearInterval(timer) }, [refresh])
  const update = async (value: Partial<BrainSettings>) => { if (!data) return; await window.mochi.configureBrain(value); await refresh() }
  const submit = async (event: FormEvent) => { event.preventDefault(); if (!message.trim()) return; setBusy(true); try { const result = await window.mochi.sendBrainMessage(message); setReply(`${result.provider}: ${result.response}`); setMessage(''); await refresh() } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)) } finally { setBusy(false) } }
  const addMemory = async (event: FormEvent) => { event.preventDefault(); if (!memory.trim()) return; try { await window.mochi.createBrainMemory({ category: 'SEMANTIC', content: memory.trim(), tags: [] }); setMemory(''); await refresh() } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)) } }
  const updateVoice = async (patch: Partial<VoiceSettings>) => { if (!voice) return; const next = await window.mochi.setVoiceSettings({ ...voice, ...patch }); setVoice({ ...next, apiKeyConfigured: voice.apiKeyConfigured }) }
  const loadVoices = async () => { setLoadingVoices(true); setVoiceError(''); try { setVoices(await window.mochi.listElevenLabsVoices()) } catch (cause) { setVoiceError(cause instanceof Error ? cause.message : String(cause)) } finally { setLoadingVoices(false) } }
  if (!data) return <main className="brain"><header><div><small>MOCHI / GEMINI BRAIN</small><h1>Cognitive dashboard</h1></div><button onClick={() => void window.mochi.closeBrainDashboard()}>Close</button></header><p>{error || 'Opening cognitive store…'}</p></main>
  return <main className="brain">
    <header><div><small>MOCHI / GEMINI BRAIN</small><h1>Cognitive dashboard</h1></div><button onClick={() => void window.mochi.closeBrainDashboard()}>Close</button></header>
    {error && <div className="error">{error}</div>}
    <section className="cards">
      <article><small>INTERNAL STATE</small><h2>{data.emotion.primary}</h2><p>{data.state.currentActivity} · intensity {Math.round(data.emotion.intensity * 100)}%</p><div className="meters">{(['energy', 'curiosity', 'socialDrive', 'playfulness', 'confidence', 'frustration'] as const).map((key) => <label key={key}>{key}<span><i style={{ width: `${data.state[key]}%` }} /></span>{Math.round(data.state[key])}</label>)}</div></article>
      <article><small>AI PROVIDER</small><h2>Gemini</h2><p>Model: {data.providerModel}</p><p>API key: {data.providerAvailable ? 'configured in the main process' : 'not configured'}</p><p>Last request: {data.provider === 'none' ? 'none yet' : data.provider} · {data.providerReason}</p><p>Requests {data.metrics.geminiRequests} · failures {data.metrics.geminiFailures} · local fallbacks {data.metrics.fallbackCount}</p><p className="muted">Ollama is reserved for a future phase and is not called for inference.</p><label className="toggle"><input type="checkbox" checked={data.settings.dnd} onChange={(event) => void update({ dnd: event.target.checked })} /> Do Not Disturb</label></article>
    </section>
    <section className="columns">
      <article><div className="title-row"><div><small>GOALS</small><h2>{data.goals.length} tracked</h2></div><button onClick={() => void window.mochi.cycleBrain().then(refresh)}>Run one cycle</button></div><p className="muted">Last decision: {data.lastDecision} — {data.decisionReason}</p>{data.goals.length ? data.goals.map((goal) => <div className="row" key={goal.id}><div><b>{goal.type}</b><p>{goal.description}</p><small>{goal.status} · priority {goal.priority}</small></div><button onClick={() => void window.mochi.completeBrainGoal(goal.id, 'CANCELLED').then(refresh)}>Cancel</button></div>) : <p className="muted">No current goals. Cycles remain local and bounded by DND and cooldown settings.</p>}<label className="toggle"><input type="checkbox" checked={data.settings.autonomyLevel !== 'LOW'} onChange={(event) => void update({ autonomyLevel: event.target.checked ? 'HIGH' : 'LOW' })} /> Autonomous behaviour</label><label>Background interval: {data.settings.backgroundIntervalSeconds}s<input type="range" min="30" max="300" step="30" value={data.settings.backgroundIntervalSeconds} onChange={(event) => void update({ backgroundIntervalSeconds: Number(event.target.value) })} /></label><label>Unsolicited messages per day<input type="number" min="0" max="3" value={data.settings.maxUnsolicitedPerDay} onChange={(event) => void update({ maxUnsolicitedPerDay: Number(event.target.value) })} /></label></article>
      <article><small>MEMORY</small><h2>{data.memories.length} saved records</h2><form className="inline-form" onSubmit={addMemory}><input value={memory} onChange={(event) => setMemory(event.target.value)} placeholder="Add a memory Mochi may use" maxLength={1000} /><button>Add</button></form>{data.memories.map((item: MemoryRecord) => <div className="row" key={item.id}><div><p>{item.content}</p><small>{item.category} · {item.source}</small></div><button onClick={() => void window.mochi.deleteBrainMemory(item.id).then(refresh)}>Delete</button></div>)}<p className="muted">Memory stays in Mochi’s local SQLite store. Review and delete entries here.</p></article>
    </section>
    <section className="chat"><div><small>GEMINI CHAT</small><h2>Try Mochi</h2></div><form onSubmit={submit}><input value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Say something to Mochi…" maxLength={2000} /><button disabled={busy}>{busy ? 'Thinking…' : 'Send'}</button></form>{reply && <p>{reply}</p>}</section>
    <section className="chat">
      <div><small>VOICE</small><h2>Spoken replies</h2></div>
      {voice && <>
        <label>Voice provider<select value={voice.provider} onChange={(event) => void updateVoice({ provider: event.target.value as VoiceSettings['provider'] })}><option value="system">Windows built-in · free and local</option><option value="elevenlabs">ElevenLabs API</option></select></label>
        <label className="toggle"><input type="checkbox" checked={voice.enabled} onChange={(event) => void updateVoice({ enabled: event.target.checked })} /> Enable spoken replies</label>
        <label className="toggle"><input type="checkbox" checked={voice.autoSpeak} onChange={(event) => void updateVoice({ autoSpeak: event.target.checked })} /> Speak autonomous replies automatically</label>
        {voice.provider === 'system' ? <p className="muted">Uses a voice installed in Windows. Speech stays on this device; voice and language depend on Windows speech voices installed.</p> : <>
          <p>API key: {voice.apiKeyConfigured ? 'configured in Mochi' : 'ELEVENLABS_API_KEY is missing; restart Mochi after editing .env'}</p>
          <button type="button" disabled={!voice.apiKeyConfigured || loadingVoices} onClick={() => void loadVoices()}>{loadingVoices ? 'Loading voices…' : 'Refresh voices available to my account'}</button>
          {voices.length > 0 && <label>Available voice<select value={voice.voiceId} onChange={(event) => void updateVoice({ voiceId: event.target.value })}><option value="">Choose a voice available to this API plan</option>{voices.map((item) => <option key={item.voiceId} value={item.voiceId}>{item.name} · {item.access} · {item.category}</option>)}</select></label>}
          <label>Voice ID<input value={voice.voiceId} onChange={(event) => setVoice({ ...voice, voiceId: event.target.value })} onBlur={() => void updateVoice({ voiceId: voice.voiceId })} placeholder="Select an available voice above" maxLength={128} /></label>
          <label>Model<select value={voice.modelId} onChange={(event) => void updateVoice({ modelId: event.target.value as VoiceSettings['modelId'] })}><option value="eleven_multilingual_v2">Multilingual v2</option><option value="eleven_flash_v2_5">Flash v2.5</option><option value="eleven_v4">Eleven v4</option></select></label>
          {voiceError && <div className="error">{voiceError}</div>}
          <p className="muted">Voice Library copies may not be available on free API plans.</p>
        </>}
        <button type="button" disabled={!voice.enabled || (voice.provider === 'elevenlabs' && (!voice.voiceId || !voice.apiKeyConfigured))} onClick={() => speechQueue.enqueue('Hi, I am Mochi. This is a voice test.')}>Play voice test</button>
      </>}
    </section>
  </main>
}
