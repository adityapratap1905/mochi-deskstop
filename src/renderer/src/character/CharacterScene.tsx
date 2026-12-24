import { Component, Suspense, useLayoutEffect, useState, type ErrorInfo, type ReactNode } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { useProgress } from '@react-three/drei'
import type { CharacterConfig } from './characterConfig'
import { CharacterLoader } from './CharacterLoader'

class CharacterLoadBoundary extends Component<{ children: ReactNode; onError: (error: Error) => void }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  componentDidCatch(error: Error, _info: ErrorInfo): void {
    console.error('Mochi VRM failed to load:', error)
    this.props.onError(error)
  }

  render() {
    if (this.state.failed) {
      return null
    }
    return this.props.children
  }
}

function LoadingCharacter() {
  return null
}

function ModelLoadStatus({ failed }: { failed: boolean }) {
  const { active, progress } = useProgress()
  if (failed) return <div className="model-message model-error">Mochi could not load this character.</div>
  if (!active) return null
  return <div className="model-message">Loading Mochi… {Math.round(progress)}%</div>
}

function CameraTarget({ height }: { height: number }) {
  const camera = useThree((state) => state.camera)
  useLayoutEffect(() => {
    camera.lookAt(0, height * 0.52, 0)
    camera.updateProjectionMatrix()
  }, [camera, height])
  return null
}

export function CharacterScene({ config }: { config: CharacterConfig }) {
  const [failed, setFailed] = useState(false)
  return (
    <div className="character-scene" aria-label="Mochi 3D character">
      <Canvas
        className="character-canvas"
        orthographic
        gl={{ alpha: true, antialias: true, premultipliedAlpha: true }}
        camera={{ position: [0, config.targetHeight * 0.52, 4.5], zoom: 155, near: 0.1, far: 30 }}
        dpr={[1, 1.5]}
        onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}
      >
        <ambientLight intensity={1.15} />
        <directionalLight position={[2.5, 4, 3]} intensity={2.2} />
        <directionalLight position={[-3, 2, -2]} intensity={0.65} color="#c9b8ff" />
        <CameraTarget height={config.targetHeight} />
        <CharacterLoadBoundary onError={() => setFailed(true)}>
          <Suspense fallback={<LoadingCharacter />}>
            <CharacterLoader config={config} />
          </Suspense>
        </CharacterLoadBoundary>
      </Canvas>
      <ModelLoadStatus failed={failed} />
    </div>
  )
}
