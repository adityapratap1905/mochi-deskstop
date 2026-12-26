import { useCallback, useEffect, useState, type FormEvent } from 'react'
import type { BrainSettings, MemoryRecord } from '../../../main/cognitive/types'
import type { RuntimeSnapshot } from '../../../main/cognitive/CognitiveRuntime'
import './dashboard.css'

export function CognitiveDashboard() {
  const [data, setData] = useState<RuntimeSnapshot | null>(null)
  const [message, setMessage] = useState('')
  const [reply, setReply] = useState('')
  const [memory, setMemory] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const refresh = useCallback(async () => { try { setData(await window.mochi.getBrainSnapshot()); setError('') } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)) } }, [])
  useEffect(() => { void refresh(); const timer = window.setInterval(() => { void refresh() }, 5000); return () => window.clearInterval(timer) }, [refresh])
  const update = async (value: Partial<BrainSettings>) => { if (!data) return; await window.mochi.configureBrain(value); await refresh() }
  const submit = async (event: FormEvent) => { event.preventDefault(); if (!message.trim()) return; setBusy(true); try { const result = await window.mochi.sendBrainMessage(message); setReply(`${result.provider}: ${result.response}`); setMessage(''); await refresh() } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)) } finally { setBusy(false) } }
  const addMemory = async (event: FormEvent) => { event.preventDefault(); if (!memory.trim()) return; try { await window.mochi.createBrainMemory({ category: 'SEMANTIC', content: memory.trim(), tags: [] }); setMemory(''); await refresh() } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)) } }
  if (!data) return <main className="brain"><header><div><small>MOCHI / LOCAL-FIRST</small><h1>Cognitive dashboard</h1></div><button onClick={() => void window.mochi.closeBrainDashboard()}>Close</button></header><p>{error || 'Opening local brain store…'}</p></main>
  return <main className="brain">
    <header><div><small>MOCHI / LOCAL-FIRST</small><h1>Cognitive dashboard</h1></div><button onClick={() => void window.mochi.closeBrainDashboard()}>Close</button></header>
    {error && <div className="error">{error}</div>}
    <section className="cards">
      <article><small>INTERNAL STATE</small><h2>{data.emotion.primary}</h2><p>{data.state.currentActivity} · intensity {Math.round(data.emotion.intensity * 100)}%</p><div className="meters">{(['energy', 'curiosity', 'socialDrive', 'playfulness', 'confidence', 'frustration'] as const).map((key) => <label key={key}>{key}<span><i style={{ width: `${data.state[key]}%` }} /></span>{Math.round(data.state[key])}</label>)}</div></article>
      <article><small>PROVIDER STATUS</small><h2>{data.mockEnabled ? 'Mock test responder' : data.provider === 'none' ? 'Not connected' : data.provider}</h2><p>{data.providerReason}</p><p>Ollama model {data.settings.localModel}: {data.providerAvailable ? 'available' : 'not available'}</p><p>Gemini requests {data.metrics.geminiRequests} · failures {data.metrics.geminiFailures} · fallbacks {data.metrics.fallbackCount}</p><label className="toggle"><input type="checkbox" checked={data.settings.geminiEnabled} onChange={(event) => void update({ geminiEnabled: event.target.checked })} /> Allow optional Gemini routing (GEMINI_API_KEY stays in main process)</label><label className="toggle"><input type="checkbox" checked={data.settings.dnd} onChange={(event) => void update({ dnd: event.target.checked })} /> Do Not Disturb</label><label className="toggle"><input type="checkbox" checked={data.mockEnabled} onChange={(event) => void window.mochi.setBrainMock(event.target.checked).then(refresh)} /> Use mock test responder (no AI; testing only)</label></article>
    </section>
    <section className="columns">
      <article><div className="title-row"><div><small>GOALS</small><h2>{data.goals.length} tracked</h2></div><button onClick={() => void window.mochi.cycleBrain().then(refresh)}>Run one cycle</button></div><p className="muted">Last decision: {data.lastDecision} — {data.decisionReason}</p>{data.goals.length ? data.goals.map((goal) => <div className="row" key={goal.id}><div><b>{goal.type}</b><p>{goal.description}</p><small>{goal.status} · priority {goal.priority}</small></div><button onClick={() => void window.mochi.completeBrainGoal(goal.id, 'CANCELLED').then(refresh)}>Cancel</button></div>) : <p className="muted">No current goals. Cycles remain local and bounded by DND and cooldown settings.</p>}<label className="toggle"><input type="checkbox" checked={data.settings.autonomyLevel !== 'LOW'} onChange={(event) => void update({ autonomyLevel: event.target.checked ? 'HIGH' : 'LOW' })} /> Autonomous behaviour</label><label>Background interval: {data.settings.backgroundIntervalSeconds}s<input type="range" min="30" max="300" step="30" value={data.settings.backgroundIntervalSeconds} onChange={(event) => void update({ backgroundIntervalSeconds: Number(event.target.value) })} /></label><label>Unsolicited messages per day<input type="number" min="0" max="3" value={data.settings.maxUnsolicitedPerDay} onChange={(event) => void update({ maxUnsolicitedPerDay: Number(event.target.value) })} /></label></article>
      <article><small>MEMORY</small><h2>{data.memories.length} saved records</h2><form className="inline-form" onSubmit={addMemory}><input value={memory} onChange={(event) => setMemory(event.target.value)} placeholder="Add a memory Mochi may use" maxLength={1000} /><button>Add</button></form>{data.memories.map((item: MemoryRecord) => <div className="row" key={item.id}><div><p>{item.content}</p><small>{item.category} · {item.source}</small></div><button onClick={() => void window.mochi.deleteBrainMemory(item.id).then(refresh)}>Delete</button></div>)}<p className="muted">Memory stays in Mochi’s local SQLite store. Review and delete entries here.</p></article>
    </section>
    <section className="chat"><div><small>LOCAL-FIRST CHAT</small><h2>Try Mochi</h2></div><form onSubmit={submit}><input value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Say something to Mochi…" maxLength={2000} /><button disabled={busy}>{busy ? 'Thinking…' : 'Send'}</button></form>{reply && <p>{reply}</p>}</section>
  </main>
}
