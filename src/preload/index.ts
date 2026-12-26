import { contextBridge, ipcRenderer } from 'electron'
import type { BehaviourSettings, CharacterAction } from '../shared/behaviourSettings'
import type { CharacterHitRegion, CharacterHitRegions, CharacterHitShape, DesktopLayout, DesktopPoint } from '../shared/desktop'
import type { BrainSettings, MemoryRecord } from '../main/cognitive/types'
import type { RuntimeSnapshot } from '../main/cognitive/CognitiveRuntime'
import type { VoiceSettings } from '../shared/voiceSettings'
import type { ElevenLabsVoice } from '../main/voice/ElevenLabsTTSProvider'

const mochiApi = {
  getVersion: (): Promise<string> => ipcRenderer.invoke('mochi:get-version'),
  hide: (): Promise<void> => ipcRenderer.invoke('mochi:hide'),
  show: (): Promise<void> => ipcRenderer.invoke('mochi:show'),
  getBehaviourSettings: (): Promise<BehaviourSettings> => ipcRenderer.invoke('mochi:get-behaviour-settings'),
  getVoiceSettings: (): Promise<VoiceSettings & { apiKeyConfigured: boolean }> => ipcRenderer.invoke('mochi:voice:get-settings'),
  setVoiceSettings: (settings: VoiceSettings): Promise<VoiceSettings> => ipcRenderer.invoke('mochi:voice:set-settings', settings),
  listElevenLabsVoices: (): Promise<ElevenLabsVoice[]> => ipcRenderer.invoke('mochi:voice:list'),
  synthesizeSpeech: (text: string): Promise<{ audioBase64: string; contentType: string }> => ipcRenderer.invoke('mochi:voice:synthesize', text),
  getDesktopLayout: (): Promise<DesktopLayout> => ipcRenderer.invoke('mochi:get-desktop-layout'),
  setCharacterPosition: (position: DesktopPoint): Promise<boolean> => ipcRenderer.invoke('mochi:set-character-position', position),
  setCharacterHitRegion: (region: CharacterHitRegion | CharacterHitRegions | CharacterHitShape): Promise<boolean> => ipcRenderer.invoke('mochi:set-character-hit-region', region),
  setMouseCapture: (captured: boolean): Promise<boolean> => ipcRenderer.invoke('mochi:set-mouse-capture', captured),
  getBrainSnapshot: (): Promise<RuntimeSnapshot> => ipcRenderer.invoke('mochi:brain:snapshot'),
  sendBrainMessage: (text: string): Promise<{ response: string; provider: string }> => ipcRenderer.invoke('mochi:brain:message', text),
  configureBrain: (settings: Partial<BrainSettings>): Promise<void> => ipcRenderer.invoke('mochi:brain:configure', settings),
  createBrainMemory: (input: Pick<MemoryRecord, 'category' | 'content' | 'tags'>): Promise<void> => ipcRenderer.invoke('mochi:brain:memory:create', input),
  deleteBrainMemory: (id: string): Promise<void> => ipcRenderer.invoke('mochi:brain:memory:delete', id),
  completeBrainGoal: (id: string, status: 'COMPLETED' | 'CANCELLED' | 'FAILED'): Promise<void> => ipcRenderer.invoke('mochi:brain:goal:complete', id, status),
  cycleBrain: (): Promise<{ decision: string; reason: string }> => ipcRenderer.invoke('mochi:brain:cycle'),
  closeBrainDashboard: (): Promise<void> => ipcRenderer.invoke('mochi:brain:close'),
  closeQuickChat: (): Promise<void> => ipcRenderer.invoke('mochi:chat:close'),
  reportBrainEvent: (type: 'USER_INTERACTION' | 'CHARACTER_CLICKED' | 'CHARACTER_DRAGGED'): Promise<void> => ipcRenderer.invoke('mochi:brain:event', type),
  onBehaviourSettingsChanged: (callback: (settings: BehaviourSettings) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, settings: BehaviourSettings) => callback(settings)
    ipcRenderer.on('mochi:behaviour-settings-changed', listener)
    return () => ipcRenderer.removeListener('mochi:behaviour-settings-changed', listener)
  },
  onActionRequested: (callback: (action: CharacterAction) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, action: CharacterAction) => callback(action)
    ipcRenderer.on('mochi:action-requested', listener)
    return () => ipcRenderer.removeListener('mochi:action-requested', listener)
  },
  onEmotionChanged: (callback: (emotion: 'HAPPY' | 'SAD' | 'CONFUSED' | 'ANNOYED') => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, emotion: 'HAPPY' | 'SAD' | 'CONFUSED' | 'ANNOYED') => callback(emotion)
    ipcRenderer.on('mochi:emotion-changed', listener)
    return () => ipcRenderer.removeListener('mochi:emotion-changed', listener)
  },
  onBrainResponse: (callback: (response: { text: string; decision: string; emotion: string }) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, response: { text: string; decision: string; emotion: string }) => callback(response)
    ipcRenderer.on('mochi:brain:response', listener)
    return () => ipcRenderer.removeListener('mochi:brain:response', listener)
  },
  onPointerPosition: (callback: (point: DesktopPoint) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, point: DesktopPoint) => callback(point)
    ipcRenderer.on('mochi:pointer-position', listener)
    return () => ipcRenderer.removeListener('mochi:pointer-position', listener)
  }
}

contextBridge.exposeInMainWorld('mochi', mochiApi)

export type MochiApi = typeof mochiApi
