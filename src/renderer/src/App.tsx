import { useEffect, useState } from 'react'
import { CharacterScene } from './character/CharacterScene'
import { mochiCharacter } from './character/characterConfig'

type Tab = 'companion' | 'settings'

export default function App() {
  const [tab, setTab] = useState<Tab>('companion')
  const [version, setVersion] = useState('…')
  const [quietMode, setQuietMode] = useState(false)

  useEffect(() => {
    window.mochi.getVersion().then(setVersion).catch(() => setVersion('dev'))
  }, [])

  return (
    <main className="desktop-shell">
      <section className="companion-card">
        <header className="topbar">
          <div className="brand">
            <span className="brand-dot" />
            <span>mochi</span>
            <span className="version">v{version}</span>
          </div>
          <div className="window-actions no-drag">
            <button title="Settings" onClick={() => setTab(tab === 'settings' ? 'companion' : 'settings')}>⚙</button>
            <button title="Hide Mochi" onClick={() => window.mochi.hide()}>—</button>
          </div>
        </header>

        {tab === 'companion' ? (
          <>
            <div className="character-stage">
              <div className="sparkle sparkle-one">✦</div>
              <div className="sparkle sparkle-two">✧</div>
              <CharacterScene config={mochiCharacter} />
              <div className="speech-bubble">
                <span className="bubble-label">MOCHI</span>
                Hiii! Main yahin hoon. Aaj kaise ho?
              </div>
            </div>
            <footer className="bottom-bar">
              <span className="status"><i /> Prototype is running</span>
              <button className="pill-button" onClick={() => setTab('settings')}>Customize</button>
            </footer>
          </>
        ) : (
          <div className="settings-panel">
            <p className="eyebrow">PREFERENCES</p>
            <h1>Little settings</h1>
            <p className="muted">Mochi's controls will grow as we build each phase.</p>
            <label className="setting-row">
              <span><strong>Quiet mode</strong><small>Keep Mochi silent</small></span>
              <input type="checkbox" checked={quietMode} onChange={e => setQuietMode(e.target.checked)} />
            </label>
            <button className="pill-button" onClick={() => setTab('companion')}>Back to Mochi</button>
          </div>
        )}
      </section>
    </main>
  )
}
