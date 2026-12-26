import { Component, Suspense, useCallback, useRef, type ErrorInfo, type ReactNode } from 'react'
import { Canvas } from '@react-three/fiber'
import type { CharacterConfig } from './characterConfig'
import { CharacterLoader } from './CharacterLoader'
import type { CharacterInteractionController } from './CharacterInteractionController'
import { CharacterChatWidget } from '../cognitive/CharacterChatWidget'

class CharacterLoadBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  componentDidCatch(error: Error, _info: ErrorInfo): void {
    console.error('Mochi VRM failed to load:', error)
  }

  render() {
    if (this.state.failed) {
      return null
    }
    return this.props.children
  }
}

export function CharacterScene({ config, interaction, speech = '', chatEnabled = true, onSendMessage }: { config: CharacterConfig; interaction: CharacterInteractionController; speech?: string; chatEnabled?: boolean; onSendMessage: (message: string) => Promise<string> }) {
  const speechElement = useRef<HTMLDivElement>(null)
  const chatElement = useRef<HTMLDivElement>(null)
  const setChatElement = useCallback((element: HTMLDivElement | null) => { chatElement.current = element }, [])
  return (
    <div className="character-scene" aria-label="Mochi 3D character">
      {speech && <div ref={speechElement} className="character-speech" role="status" aria-live="polite">{speech}</div>}
      {chatEnabled && <CharacterChatWidget setElement={setChatElement} onSend={onSendMessage} />}
      <Canvas
        className="character-canvas"
        orthographic
        gl={{ alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: true }}
        camera={{ position: [0, 0, config.camera.distance], zoom: config.camera.maxZoom, near: 0.1, far: 30 }}
        dpr={[1, 1.5]}
        onCreated={({ gl, scene }) => {
          scene.background = null
          gl.setClearColor(0x000000, 0)
        }}
      >
        <ambientLight intensity={1.15} />
        <directionalLight position={[2.5, 4, 3]} intensity={2.2} />
        <directionalLight position={[-3, 2, -2]} intensity={0.65} color="#c9b8ff" />
        <CharacterLoadBoundary>
          <Suspense fallback={null}>
            <CharacterLoader config={config} interaction={interaction} getSpeechElement={() => speechElement.current} getChatElement={() => chatElement.current} includeChatHitRegion={chatEnabled} />
          </Suspense>
        </CharacterLoadBoundary>
      </Canvas>
    </div>
  )
}
