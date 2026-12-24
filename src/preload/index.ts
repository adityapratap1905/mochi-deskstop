import { contextBridge, ipcRenderer } from 'electron'
import type { BehaviourSettings, CharacterAction } from '../shared/behaviourSettings'
import type { CharacterHitRegion, DesktopLayout, DesktopPoint } from '../shared/desktop'

const mochiApi = {
  getVersion: (): Promise<string> => ipcRenderer.invoke('mochi:get-version'),
  hide: (): Promise<void> => ipcRenderer.invoke('mochi:hide'),
  show: (): Promise<void> => ipcRenderer.invoke('mochi:show'),
  getBehaviourSettings: (): Promise<BehaviourSettings> => ipcRenderer.invoke('mochi:get-behaviour-settings'),
  getDesktopLayout: (): Promise<DesktopLayout> => ipcRenderer.invoke('mochi:get-desktop-layout'),
  setCharacterPosition: (position: DesktopPoint): Promise<boolean> => ipcRenderer.invoke('mochi:set-character-position', position),
  setCharacterHitRegion: (region: CharacterHitRegion): Promise<boolean> => ipcRenderer.invoke('mochi:set-character-hit-region', region),
  onBehaviourSettingsChanged: (callback: (settings: BehaviourSettings) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, settings: BehaviourSettings) => callback(settings)
    ipcRenderer.on('mochi:behaviour-settings-changed', listener)
    return () => ipcRenderer.removeListener('mochi:behaviour-settings-changed', listener)
  },
  onActionRequested: (callback: (action: CharacterAction) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, action: CharacterAction) => callback(action)
    ipcRenderer.on('mochi:action-requested', listener)
    return () => ipcRenderer.removeListener('mochi:action-requested', listener)
  }
}

contextBridge.exposeInMainWorld('mochi', mochiApi)

export type MochiApi = typeof mochiApi
